'use client';

import React, { useEffect, useState, useMemo } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Trophy,
  Upload,
  Plus,
  Trash2,
  Edit,
  Save,
  Loader2,
  ExternalLink,
  Users,
  Calendar,
  ListOrdered,
  GitBranch,
  X,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import {
  CompetitionTeam,
  CompetitionExternalMatch,
  UnifiedCompetitionMatch,
  TOURNAMENT_STAGE_PRESETS,
  LEAGUE_STAGE_PRESETS,
  normalizeCompetitionMode,
  normalizeStageLabel,
  getStageSortOrder,
  calculateFifaStandings,
  normalizeTeamKey,
} from '@/lib/competitionHubUtils';
import { formatWibDate } from '@/lib/date';

interface CompetitionDetail {
  id: string;
  name: string;
  slug: string;
  season: string;
  type: string;
  isPrimary: boolean;
}

interface OurMatchItem {
  id: string;
  opponentName: string;
  opponentLogo: string;
  matchDate: string;
  competition: string;
  stage?: string | null;
  matchday?: number;
  seasonName?: string;
  venue?: string;
  isHome: boolean;
  status: string;
  homeScore: number | null;
  awayScore: number | null;
}

function toDatetimeLocalWib(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  if (isNaN(d.getTime())) return '';
  const wib = new Date(d.getTime() + 7 * 60 * 60 * 1000);
  return wib.toISOString().slice(0, 16);
}

function fromDatetimeLocalWib(val: string): string {
  if (!val) return new Date().toISOString();
  // Interpret as WIB (+07:00)
  const d = new Date(`${val}:00+07:00`);
  if (isNaN(d.getTime())) return new Date().toISOString();
  return d.toISOString();
}

export default function AdminCompetitionDetailPage() {
  const params = useParams();
  const router = useRouter();
  const compId = String(params?.id || '');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingTeamLogo, setUploadingTeamLogo] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [competition, setCompetition] = useState<CompetitionDetail | null>(null);
  const [compType, setCompType] = useState<string>('Turnamen');
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [teams, setTeams] = useState<CompetitionTeam[]>([]);
  const [externalMatches, setExternalMatches] = useState<CompetitionExternalMatch[]>([]);
  const [ourMatches, setOurMatches] = useState<OurMatchItem[]>([]);
  const [teamInfo, setTeamInfo] = useState<{ teamName: string; teamLogo: string }>({
    teamName: 'TEAM',
    teamLogo: '/defaultteam.webp',
  });

  const [activeTab, setActiveTab] = useState<'matches' | 'teams' | 'preview'>('matches');

  // Team Form Modal
  const [showTeamForm, setShowTeamForm] = useState(false);
  const [editingTeamId, setEditingTeamId] = useState<string | null>(null);
  const [teamForm, setTeamForm] = useState<{ name: string; logoUrl: string }>({
    name: '',
    logoUrl: '',
  });

  // External Match Form Modal
  const [showMatchModal, setShowMatchModal] = useState(false);
  const [editingExtMatchId, setEditingExtMatchId] = useState<string | null>(null);
  const [matchForm, setMatchForm] = useState<{
    stage: string;
    customStage: string;
    matchDateLocal: string;
    homeTeamName: string;
    homeTeamLogo: string;
    awayTeamName: string;
    awayTeamLogo: string;
    status: 'scheduled' | 'finished';
    homeScore: string;
    awayScore: string;
  }>({
    stage: 'Match 1',
    customStage: '',
    matchDateLocal: toDatetimeLocalWib(),
    homeTeamName: '',
    homeTeamLogo: '',
    awayTeamName: '',
    awayTeamLogo: '',
    status: 'scheduled',
    homeScore: '',
    awayScore: '',
  });

  const showToast = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 4000);
  };

  const fetchDetail = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/competitions/${compId}/hub`);
      if (res.status === 401) {
        router.push('/admin/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        showToast('error', data.error || 'Gagal memuat kompetisi');
        return;
      }
      setCompetition(data.competition);
      setCompType(data.competition?.type || 'Turnamen');
      setLogoUrl(data.hubData?.logoUrl || null);
      setTeams(Array.isArray(data.hubData?.teams) ? data.hubData.teams : []);
      setExternalMatches(Array.isArray(data.hubData?.externalMatches) ? data.hubData.externalMatches : []);
      setOurMatches(Array.isArray(data.ourMatches) ? data.ourMatches : []);
      if (data.teamInfo) setTeamInfo(data.teamInfo);
    } catch (err: any) {
      showToast('error', err.message || 'Terjadi kesalahan jaringan');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (compId) fetchDetail();
  }, [compId]);

  const mode = useMemo(
    () => normalizeCompetitionMode(compType, competition?.name),
    [compType, competition?.name]
  );

  // All selectable teams (our club + added teams + opponents from our matches)
  const allKnownTeams = useMemo(() => {
    const map = new Map<string, { name: string; logoUrl: string; isOurClub: boolean }>();
    const add = (name: string, logo?: string | null, isOur = false) => {
      const clean = (name || '').trim();
      if (!clean) return;
      const key = normalizeTeamKey(clean);
      if (!map.has(key)) {
        map.set(key, { name: clean, logoUrl: logo || '/defaultteam.webp', isOurClub: isOur });
      } else if (logo && logo !== '/defaultteam.webp' && map.get(key)!.logoUrl === '/defaultteam.webp') {
        map.get(key)!.logoUrl = logo;
      }
    };
    add(teamInfo.teamName, teamInfo.teamLogo, true);
    teams.forEach((t) => add(t.name, t.logoUrl, Boolean(t.isOurClub)));
    ourMatches.forEach((m) => add(m.opponentName, m.opponentLogo, false));
    return Array.from(map.values());
  }, [teams, ourMatches, teamInfo]);

  const unifiedMatches: UnifiedCompetitionMatch[] = useMemo(() => {
    const ours: UnifiedCompetitionMatch[] = ourMatches.map((m, idx) => {
      const hs = m.homeScore !== null && m.homeScore !== undefined ? Number(m.homeScore) : null;
      const as = m.awayScore !== null && m.awayScore !== undefined ? Number(m.awayScore) : null;
      const computedStatus: 'scheduled' | 'live' | 'finished' =
        m.status === 'finished' || (hs !== null && as !== null)
          ? 'finished'
          : m.status === 'live'
          ? 'live'
          : 'scheduled';

      return {
        id: `our-${m.id}`,
        isOurMatch: true,
        ourMatchId: m.id,
        isHomeOurTeam: m.isHome,
        stage: normalizeStageLabel(m.stage, mode, idx + 1),
        matchDate: m.matchDate,
        homeTeamName: m.isHome ? teamInfo.teamName : m.opponentName,
        homeTeamLogo: m.isHome ? teamInfo.teamLogo : (m.opponentLogo || '/defaultteam.webp'),
        awayTeamName: !m.isHome ? teamInfo.teamName : m.opponentName,
        awayTeamLogo: !m.isHome ? teamInfo.teamLogo : (m.opponentLogo || '/defaultteam.webp'),
        status: computedStatus,
        homeScore: hs,
        awayScore: as,
      };
    });

    const exts: UnifiedCompetitionMatch[] =
      mode === 'FRIENDLY'
        ? []
        : externalMatches.map((m) => ({
            id: m.id,
            isOurMatch: false,
            stage: normalizeStageLabel(m.stage, mode),
            matchDate: m.matchDate,
            homeTeamName: m.homeTeamName,
            homeTeamLogo: m.homeTeamLogo || '/defaultteam.webp',
            awayTeamName: m.awayTeamName,
            awayTeamLogo: m.awayTeamLogo || '/defaultteam.webp',
            status: m.status === 'finished' ? 'finished' : 'scheduled',
            homeScore: m.homeScore,
            awayScore: m.awayScore,
            bracketOrder: m.bracketOrder,
          }));

    return [...ours, ...exts].sort(
      (a, b) => new Date(a.matchDate).getTime() - new Date(b.matchDate).getTime()
    );
  }, [ourMatches, externalMatches, mode, teamInfo]);

  const standings = useMemo(
    () => calculateFifaStandings(teams, unifiedMatches, teamInfo.teamName, teamInfo.teamLogo),
    [teams, unifiedMatches, teamInfo]
  );

  const groupedBracketRounds = useMemo(() => {
    const groups = new Map<string, UnifiedCompetitionMatch[]>();
    for (const m of unifiedMatches) {
      const key = m.stage || 'PERTANDINGAN';
      const arr = groups.get(key) || [];
      arr.push(m);
      groups.set(key, arr);
    }
    return Array.from(groups.entries()).sort(
      ([a], [b]) => getStageSortOrder(a, 'TOURNAMENT') - getStageSortOrder(b, 'TOURNAMENT')
    );
  }, [unifiedMatches]);

  const persistHub = async (
    nextLogo = logoUrl,
    nextTeams = teams,
    nextExtMatches = externalMatches,
    nextType = compType
  ) => {
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/competitions/${compId}/hub`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: nextType,
          logoUrl: nextLogo,
          teams: nextTeams,
          externalMatches: nextExtMatches,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('error', data.error || 'Gagal menyimpan perubahan');
        return false;
      }
      if (data.hubData) {
        setLogoUrl(data.hubData.logoUrl || null);
        setTeams(data.hubData.teams || []);
        setExternalMatches(data.hubData.externalMatches || []);
      }
      showToast('success', 'Data kompetisi berhasil disimpan!');
      return true;
    } catch (err: any) {
      showToast('error', err.message || 'Gagal menyimpan data');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const uploadImage = async (file: File, folder: 'team' | 'matches'): Promise<string | null> => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('folder', folder);
    const res = await fetch('/api/upload', { method: 'POST', body: fd });
    const data = await res.json();
    if (!res.ok) {
      showToast('error', data.error || 'Gagal mengunggah gambar');
      return null;
    }
    return data.url || null;
  };

  const handleCompetitionLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    try {
      const url = await uploadImage(file, 'team');
      if (url) {
        setLogoUrl(url);
        await persistHub(url, teams, externalMatches, compType);
      }
    } finally {
      setUploadingLogo(false);
      e.target.value = '';
    }
  };

  const handleTeamLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingTeamLogo(true);
    try {
      const url = await uploadImage(file, 'matches');
      if (url) {
        setTeamForm((prev) => ({ ...prev, logoUrl: url }));
      }
    } finally {
      setUploadingTeamLogo(false);
      e.target.value = '';
    }
  };

  // Team CRUD
  const openAddTeam = () => {
    setEditingTeamId(null);
    setTeamForm({ name: '', logoUrl: '' });
    setShowTeamForm(true);
  };

  const openEditTeam = (t: CompetitionTeam) => {
    setEditingTeamId(t.id);
    setTeamForm({ name: t.name, logoUrl: t.logoUrl || '' });
    setShowTeamForm(true);
  };

  const handleSaveTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = teamForm.name.trim();
    if (!cleanName) return;

    let nextTeams: CompetitionTeam[];
    if (editingTeamId) {
      nextTeams = teams.map((t) =>
        t.id === editingTeamId
          ? { ...t, name: cleanName, logoUrl: teamForm.logoUrl || null }
          : t
      );
    } else {
      nextTeams = [
        ...teams,
        {
          id: `team-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: cleanName,
          logoUrl: teamForm.logoUrl || null,
          isOurClub: false,
        },
      ];
    }

    setTeams(nextTeams);
    setShowTeamForm(false);
    await persistHub(logoUrl, nextTeams, externalMatches, compType);
  };

  const handleDeleteTeam = async (id: string) => {
    if (!confirm('Hapus tim peserta ini dari daftar kompetisi?')) return;
    const nextTeams = teams.filter((t) => t.id !== id);
    setTeams(nextTeams);
    await persistHub(logoUrl, nextTeams, externalMatches, compType);
  };

  // External Match CRUD
  const stagePresets = mode === 'TOURNAMENT' ? TOURNAMENT_STAGE_PRESETS : LEAGUE_STAGE_PRESETS;

  const openAddExtMatch = () => {
    setEditingExtMatchId(null);
    const defaultStage = mode === 'TOURNAMENT' ? 'Semi Final' : 'Match 1';
    setMatchForm({
      stage: defaultStage,
      customStage: '',
      matchDateLocal: toDatetimeLocalWib(),
      homeTeamName: '',
      homeTeamLogo: '',
      awayTeamName: '',
      awayTeamLogo: '',
      status: 'scheduled',
      homeScore: '',
      awayScore: '',
    });
    setShowMatchModal(true);
  };

  const openEditExtMatch = (m: CompetitionExternalMatch) => {
    setEditingExtMatchId(m.id);
    const matchedPreset = stagePresets.find(
      (p) => p.toLowerCase() === (m.stage || '').trim().toLowerCase()
    );
    setMatchForm({
      stage: matchedPreset || '__custom__',
      customStage: matchedPreset ? '' : m.stage || '',
      matchDateLocal: toDatetimeLocalWib(m.matchDate),
      homeTeamName: m.homeTeamName,
      homeTeamLogo: m.homeTeamLogo || '',
      awayTeamName: m.awayTeamName,
      awayTeamLogo: m.awayTeamLogo || '',
      status: m.status === 'finished' ? 'finished' : 'scheduled',
      homeScore: m.homeScore !== null && m.homeScore !== undefined ? String(m.homeScore) : '',
      awayScore: m.awayScore !== null && m.awayScore !== undefined ? String(m.awayScore) : '',
    });
    setShowMatchModal(true);
  };

  const resolveTeamLogoByName = (name: string, fallback = '') => {
    const key = normalizeTeamKey(name);
    const found = allKnownTeams.find((t) => normalizeTeamKey(t.name) === key);
    return found?.logoUrl || fallback || '/defaultteam.webp';
  };

  const handleSaveExtMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    const homeName = matchForm.homeTeamName.trim();
    const awayName = matchForm.awayTeamName.trim();
    if (!homeName || !awayName) {
      showToast('error', 'Nama Tim Home dan Tim Away wajib diisi');
      return;
    }

    const stageVal =
      matchForm.stage === '__custom__'
        ? (matchForm.customStage.trim() || (mode === 'TOURNAMENT' ? 'Semi Final' : 'Match 1'))
        : matchForm.stage;

    const isFinished = matchForm.status === 'finished';
    const hs = isFinished && matchForm.homeScore !== '' ? Number(matchForm.homeScore) : null;
    const as = isFinished && matchForm.awayScore !== '' ? Number(matchForm.awayScore) : null;

    const record: CompetitionExternalMatch = {
      id: editingExtMatchId || `ext-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      stage: stageVal,
      matchDate: fromDatetimeLocalWib(matchForm.matchDateLocal),
      homeTeamName: homeName,
      homeTeamLogo: matchForm.homeTeamLogo || resolveTeamLogoByName(homeName),
      awayTeamName: awayName,
      awayTeamLogo: matchForm.awayTeamLogo || resolveTeamLogoByName(awayName),
      status: isFinished ? 'finished' : 'scheduled',
      homeScore: hs,
      awayScore: as,
    };

    const nextExtMatches = editingExtMatchId
      ? externalMatches.map((m) => (m.id === editingExtMatchId ? record : m))
      : [...externalMatches, record];

    setExternalMatches(nextExtMatches);
    setShowMatchModal(false);
    await persistHub(logoUrl, teams, nextExtMatches, compType);
  };

  const handleDeleteExtMatch = async (id: string) => {
    if (!confirm('Hapus pertandingan tim lain ini?')) return;
    const nextExtMatches = externalMatches.filter((m) => m.id !== id);
    setExternalMatches(nextExtMatches);
    await persistHub(logoUrl, teams, nextExtMatches, compType);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  if (!competition) {
    return (
      <div className="min-h-screen bg-slate-50 p-6 flex flex-col items-center justify-center gap-4">
        <p className="text-sm font-bold text-slate-700">Kompetisi tidak ditemukan.</p>
        <Link
          href="/admin/competitions"
          className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold uppercase"
        >
          Kembali ke Daftar Kompetisi
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-20">
      <div className="max-w-6xl mx-auto px-3 sm:px-6 py-5 sm:py-8 space-y-5">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/admin/competitions"
            className="inline-flex items-center gap-1.5 text-xs font-bold uppercase text-slate-600 hover:text-blue-600 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" /> Kembali ke Kompetisi
          </Link>

          <div className="flex items-center gap-2">
            <Link
              href={`/competitions/${competition.slug}`}
              target="_blank"
              className="px-3 py-2 rounded-xl bg-white border border-slate-200 hover:border-blue-400 text-slate-700 hover:text-blue-600 text-xs font-bold uppercase flex items-center gap-1.5 shadow-2xs"
            >
              Lihat Halaman Publik <ExternalLink className="w-3.5 h-3.5" />
            </Link>
            <button
              type="button"
              disabled={saving}
              onClick={() => persistHub(logoUrl, teams, externalMatches, compType)}
              className="px-4 py-2 rounded-xl blue-gradient-bg text-white text-xs font-extrabold uppercase flex items-center gap-1.5 shadow-md cursor-pointer disabled:opacity-60"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              Simpan
            </button>
          </div>
        </div>

        {/* Toast Notice */}
        {notice && (
          <div
            className={`p-3 rounded-xl border text-xs font-bold flex items-center gap-2 ${
              notice.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {notice.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{notice.text}</span>
          </div>
        )}

        {/* Competition Header Card: Logo + Name + Type */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              {/* Logo Upload Box */}
              <div className="relative group shrink-0">
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-slate-50 border-2 border-dashed border-slate-300 flex items-center justify-center overflow-hidden p-1.5">
                  {uploadingLogo ? (
                    <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
                  ) : logoUrl ? (
                    <img src={logoUrl} alt={competition.name} className="w-full h-full object-contain" />
                  ) : (
                    <Trophy className="w-8 h-8 text-slate-400" />
                  )}
                </div>
                <label className="mt-1.5 inline-flex items-center justify-center gap-1 w-full px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-600 text-blue-700 hover:text-white border border-blue-200 text-[10px] font-bold uppercase cursor-pointer transition-colors">
                  <Upload className="w-3 h-3" /> Logo
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleCompetitionLogoUpload}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-lg sm:text-2xl font-black uppercase text-slate-900">
                    {competition.name}
                  </h1>
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[10px] font-mono font-bold text-slate-700">
                    Musim {competition.season}
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  Atur logo kompetisi, peserta tim, serta jadwal/hasil pertandingan seluruh tim di sini.
                </p>
                {logoUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setLogoUrl(null);
                      persistHub(null, teams, externalMatches, compType);
                    }}
                    className="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                  >
                    Hapus Logo
                  </button>
                )}
              </div>
            </div>

            {/* Format Kompetisi Selector */}
            <div className="sm:min-w-[230px]">
              <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                Format Kompetisi
              </label>
              <select
                value={compType}
                onChange={(e) => {
                  const val = e.target.value;
                  setCompType(val);
                  persistHub(logoUrl, teams, externalMatches, val);
                }}
                className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-900 focus:border-blue-500 outline-none cursor-pointer"
              >
                <option value="Liga">Liga Reguler (Klasemen FIFA)</option>
                <option value="Turnamen">Turnamen (Bagan / Knockout)</option>
                <option value="Friendly">Friendly Match (Hasil &amp; Jadwal)</option>
              </select>
            </div>
          </div>
        </div>

        {/* Sub Navigation Tabs */}
        <div className="flex items-center gap-5 border-b border-slate-200 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setActiveTab('matches')}
            className={`pb-2.5 text-xs sm:text-sm font-bold uppercase tracking-wider border-b-2 transition-colors flex items-center gap-1.5 shrink-0 cursor-pointer ${
              activeTab === 'matches'
                ? 'border-blue-600 text-blue-600 font-black'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <Calendar className="w-4 h-4" />
            Pertandingan ({ourMatches.length + externalMatches.length})
          </button>

          {mode !== 'FRIENDLY' && (
            <button
              type="button"
              onClick={() => setActiveTab('teams')}
              className={`pb-2.5 text-xs sm:text-sm font-bold uppercase tracking-wider border-b-2 transition-colors flex items-center gap-1.5 shrink-0 cursor-pointer ${
                activeTab === 'teams'
                  ? 'border-blue-600 text-blue-600 font-black'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              <Users className="w-4 h-4" />
              Tim Peserta ({allKnownTeams.length})
            </button>
          )}

          {mode === 'LEAGUE' && (
            <button
              type="button"
              onClick={() => setActiveTab('preview')}
              className={`pb-2.5 text-xs sm:text-sm font-bold uppercase tracking-wider border-b-2 transition-colors flex items-center gap-1.5 shrink-0 cursor-pointer ${
                activeTab === 'preview'
                  ? 'border-blue-600 text-blue-600 font-black'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              <ListOrdered className="w-4 h-4" />
              Preview Klasemen (FIFA)
            </button>
          )}

          {mode === 'TOURNAMENT' && (
            <button
              type="button"
              onClick={() => setActiveTab('preview')}
              className={`pb-2.5 text-xs sm:text-sm font-bold uppercase tracking-wider border-b-2 transition-colors flex items-center gap-1.5 shrink-0 cursor-pointer ${
                activeTab === 'preview'
                  ? 'border-blue-600 text-blue-600 font-black'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              <GitBranch className="w-4 h-4" />
              Preview Bagan
            </button>
          )}
        </div>

        {/* ══════════════════ TAB 1: PERTANDINGAN ══════════════════ */}
        {activeTab === 'matches' && (
          <div className="space-y-6">
            {/* Section A: Pertandingan Tim Lain (Input di sini) */}
            {mode !== 'FRIENDLY' && (
              <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm sm:text-base font-black uppercase text-slate-900">
                      Pertandingan Tim Lain (Seluruh Tim Kompetisi)
                    </h2>
                    <p className="text-[11px] text-slate-500">
                      Input jadwal &amp; hasil pertandingan antar tim lain untuk melengkapi Klasemen / Bagan / Hasil &amp; Jadwal.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={openAddExtMatch}
                    className="px-4 py-2 rounded-xl blue-gradient-bg text-white text-xs font-extrabold uppercase flex items-center justify-center gap-1.5 shadow-md cursor-pointer shrink-0"
                  >
                    <Plus className="w-4 h-4" /> Tambah Pertandingan
                  </button>
                </div>

                {externalMatches.length === 0 ? (
                  <div className="p-8 rounded-xl border border-dashed border-slate-200 text-center text-xs text-slate-500">
                    Belum ada pertandingan tim lain yang diinput. Klik <b>+ Tambah Pertandingan</b> untuk menambahkan.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                    {externalMatches
                      .slice()
                      .sort((a, b) => new Date(a.matchDate).getTime() - new Date(b.matchDate).getTime())
                      .map((m) => (
                        <div
                          key={m.id}
                          className="p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white hover:bg-slate-50/70"
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div className="w-24 shrink-0">
                              <span className="inline-block px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-black uppercase truncate max-w-full">
                                {normalizeStageLabel(m.stage, mode)}
                              </span>
                              <span className="block text-[10px] text-slate-500 mt-1 font-mono">
                                {formatWibDate(m.matchDate, { day: '2-digit', month: 'short', year: 'numeric' })}
                              </span>
                            </div>

                            <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
                              <div className="flex items-center justify-end gap-1.5 flex-1 min-w-0">
                                <span className="text-xs font-bold uppercase text-slate-900 truncate text-right">
                                  {m.homeTeamName}
                                </span>
                                <img
                                  src={m.homeTeamLogo || '/defaultteam.webp'}
                                  alt={m.homeTeamName}
                                  className="w-5 h-5 object-contain shrink-0"
                                />
                              </div>

                              <div className="px-2.5 py-1 rounded-lg bg-slate-100 font-mono font-black text-xs text-slate-900 shrink-0 min-w-[56px] text-center">
                                {m.status === 'finished' && m.homeScore !== null && m.awayScore !== null
                                  ? `${m.homeScore} - ${m.awayScore}`
                                  : 'VS'}
                              </div>

                              <div className="flex items-center justify-start gap-1.5 flex-1 min-w-0">
                                <img
                                  src={m.awayTeamLogo || '/defaultteam.webp'}
                                  alt={m.awayTeamName}
                                  className="w-5 h-5 object-contain shrink-0"
                                />
                                <span className="text-xs font-bold uppercase text-slate-900 truncate">
                                  {m.awayTeamName}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center justify-end gap-1.5 shrink-0">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                m.status === 'finished'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-amber-50 text-amber-700 border border-amber-200'
                              }`}
                            >
                              {m.status === 'finished' ? 'Selesai' : 'Jadwal'}
                            </span>
                            <button
                              type="button"
                              onClick={() => openEditExtMatch(m)}
                              className="p-1.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-600 hover:text-white border border-blue-200 cursor-pointer"
                              title="Edit"
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteExtMatch(m.id)}
                              className="p-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-600 hover:text-white border border-rose-200 cursor-pointer"
                              title="Hapus"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            )}

            {/* Section B: Pertandingan Tim Kami (Sinkron otomatis) */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm sm:text-base font-black uppercase text-slate-900">
                    Pertandingan {teamInfo.teamName} (Sinkron Otomatis)
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Pertandingan tim Anda yang terdaftar di kompetisi ini otomatis masuk ke klasemen/bagan &amp; bisa diklik menuju detail laga.
                  </p>
                </div>
                <Link
                  href="/admin/matches"
                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold uppercase shrink-0 self-start sm:self-auto"
                >
                  Kelola di Menu Laga →
                </Link>
              </div>

              {ourMatches.length === 0 ? (
                <div className="p-6 rounded-xl border border-dashed border-slate-200 text-center text-xs text-slate-500">
                  Belum ada pertandingan {teamInfo.teamName} yang tertaut ke kompetisi ini.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                  {ourMatches.map((m) => (
                    <div
                      key={m.id}
                      className="p-3 sm:p-4 flex items-center justify-between gap-3 bg-white hover:bg-slate-50/70"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className="w-24 shrink-0">
                          <span className="inline-block px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-black uppercase truncate max-w-full">
                            {normalizeStageLabel(m.stage, mode, m.matchday)}
                          </span>
                          <span className="block text-[10px] text-slate-500 mt-1 font-mono">
                            {formatWibDate(m.matchDate, { day: '2-digit', month: 'short', year: 'numeric' })}
                          </span>
                        </div>
                        <div className="min-w-0 flex-1 text-xs font-bold uppercase text-slate-900 truncate">
                          {m.isHome ? teamInfo.teamName : m.opponentName}{' '}
                          <span className="text-blue-600 font-mono px-1.5">
                            {m.homeScore !== null && m.awayScore !== null
                              ? `${m.homeScore} - ${m.awayScore}`
                              : 'VS'}
                          </span>{' '}
                          {!m.isHome ? teamInfo.teamName : m.opponentName}
                        </div>
                      </div>
                      <Link
                        href={`/matches/${m.id}`}
                        target="_blank"
                        className="text-[10px] font-bold uppercase text-blue-600 hover:underline shrink-0"
                      >
                        Detail →
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ══════════════════ TAB 2: TIM PESERTA ══════════════════ */}
        {activeTab === 'teams' && mode !== 'FRIENDLY' && (
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm sm:text-base font-black uppercase text-slate-900">
                  Daftar Tim Peserta Kompetisi
                </h2>
                <p className="text-[11px] text-slate-500">
                  Tambahkan tim peserta beserta logonya agar otomatis muncul di Klasemen FIFA dan pilihan form pertandingan.
                </p>
              </div>
              <button
                type="button"
                onClick={openAddTeam}
                className="px-4 py-2 rounded-xl blue-gradient-bg text-white text-xs font-extrabold uppercase flex items-center justify-center gap-1.5 shadow-md cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4" /> Tambah Tim
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {/* Our Club Auto Card */}
              <div className="p-3.5 rounded-xl border border-blue-200 bg-blue-50/40 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={teamInfo.teamLogo}
                    alt={teamInfo.teamName}
                    className="w-9 h-9 object-contain shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-black uppercase text-blue-700 truncate">
                      {teamInfo.teamName}
                    </p>
                    <span className="text-[10px] font-bold text-blue-600/80 uppercase">
                      Tim Utama (Otomatis)
                    </span>
                  </div>
                </div>
              </div>

              {/* Custom Registered Teams */}
              {teams.map((t) => (
                <div
                  key={t.id}
                  className="p-3.5 rounded-xl border border-slate-200 bg-white flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={t.logoUrl || '/defaultteam.webp'}
                      alt={t.name}
                      className="w-9 h-9 object-contain shrink-0"
                    />
                    <p className="text-xs font-black uppercase text-slate-900 truncate">
                      {t.name}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditTeam(t)}
                      className="p-1.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-600 hover:text-white border border-blue-200 cursor-pointer"
                    >
                      <Edit className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteTeam(t.id)}
                      className="p-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-600 hover:text-white border border-rose-200 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ══════════════════ TAB 3: PREVIEW KLASEMEN / BAGAN ══════════════════ */}
        {activeTab === 'preview' && mode === 'LEAGUE' && (
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-black uppercase text-slate-900">
                  Preview Klasemen Standar FIFA
                </h2>
                <p className="text-[11px] text-slate-500">
                  Urutan otomatis: Poin → H2H → Selisih Gol (GA) → Produktivitas Gol (GF).
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-black uppercase text-slate-500">
                  <tr>
                    <th className="py-2.5 px-3 w-10 text-center">#</th>
                    <th className="py-2.5 px-3">Tim</th>
                    <th className="py-2.5 px-2 text-center">M</th>
                    <th className="py-2.5 px-2 text-center">M</th>
                    <th className="py-2.5 px-2 text-center">S</th>
                    <th className="py-2.5 px-2 text-center">K</th>
                    <th className="py-2.5 px-2 text-center">GA</th>
                    <th className="py-2.5 px-3 text-center">P</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {standings.map((row) => (
                    <tr
                      key={row.teamKey}
                      className={row.isOurClub ? 'bg-blue-50/50 font-bold' : ''}
                    >
                      <td className="py-2.5 px-3 text-center font-mono font-black text-slate-700">
                        {row.rank}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2">
                          <img src={row.logoUrl} alt={row.teamName} className="w-5 h-5 object-contain shrink-0" />
                          <span className={`uppercase font-bold ${row.isOurClub ? 'text-blue-700' : 'text-slate-900'}`}>
                            {row.teamName}
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-center font-mono">{row.played}</td>
                      <td className="py-2.5 px-2 text-center font-mono">{row.won}</td>
                      <td className="py-2.5 px-2 text-center font-mono">{row.drawn}</td>
                      <td className="py-2.5 px-2 text-center font-mono">{row.lost}</td>
                      <td className="py-2.5 px-2 text-center font-mono">
                        {row.goalDiff > 0 ? `+${row.goalDiff}` : row.goalDiff}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono font-black text-slate-900">
                        {row.points}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === 'preview' && mode === 'TOURNAMENT' && (
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-xs space-y-4">
            <h2 className="text-sm font-black uppercase text-slate-900">
              Preview Bagan Turnamen
            </h2>
            {groupedBracketRounds.length === 0 ? (
              <p className="text-xs text-slate-500">Belum ada pertandingan pada turnamen ini.</p>
            ) : (
              <div className="flex gap-4 overflow-x-auto pb-2">
                {groupedBracketRounds.map(([roundName, matches]) => (
                  <div key={roundName} className="min-w-[240px] space-y-2.5 shrink-0">
                    <div className="px-3 py-1.5 rounded-lg bg-slate-100 text-[11px] font-black uppercase text-slate-800 text-center">
                      {roundName}
                    </div>
                    {matches.map((m) => (
                      <div key={m.id} className="rounded-xl border border-slate-200 divide-y divide-slate-100 bg-white overflow-hidden">
                        <div className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            <img src={m.homeTeamLogo} alt={m.homeTeamName} className="w-4 h-4 object-contain shrink-0" />
                            <span className="font-bold uppercase truncate">{m.homeTeamName}</span>
                          </div>
                          <span className="font-mono font-black">{m.homeScore ?? '-'}</span>
                        </div>
                        <div className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            <img src={m.awayTeamLogo} alt={m.awayTeamName} className="w-4 h-4 object-contain shrink-0" />
                            <span className="font-bold uppercase truncate">{m.awayTeamName}</span>
                          </div>
                          <span className="font-mono font-black">{m.awayScore ?? '-'}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Modal Add/Edit Team */}
      {showTeamForm && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md p-6 rounded-3xl border border-slate-200 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-black uppercase text-slate-900">
                {editingTeamId ? 'Edit Tim Peserta' : 'Tambah Tim Peserta'}
              </h3>
              <button
                type="button"
                onClick={() => setShowTeamForm(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveTeam} className="space-y-4">
              <div>
                <label className="text-xs font-bold uppercase text-slate-700 block mb-1">
                  Nama Tim *
                </label>
                <input
                  type="text"
                  required
                  value={teamForm.name}
                  onChange={(e) => setTeamForm({ ...teamForm, name: e.target.value })}
                  placeholder="Contoh: PERSIB ALLSTAR"
                  className="w-full p-2.5 rounded-xl bg-white border border-slate-300 text-slate-900 font-bold uppercase outline-none focus:border-blue-500 text-sm"
                />
              </div>

              <div>
                <label className="text-xs font-bold uppercase text-slate-700 block mb-1">
                  Logo Tim (Opsional)
                </label>
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden p-1 shrink-0">
                    {uploadingTeamLogo ? (
                      <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                    ) : (
                      <img
                        src={teamForm.logoUrl || '/defaultteam.webp'}
                        alt="Logo preview"
                        className="w-full h-full object-contain"
                      />
                    )}
                  </div>
                  <label className="px-3 py-2 rounded-xl bg-blue-50 hover:bg-blue-600 text-blue-700 hover:text-white border border-blue-200 text-xs font-bold uppercase cursor-pointer flex items-center gap-1.5 transition-colors">
                    <Upload className="w-3.5 h-3.5" /> Upload Logo
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleTeamLogoUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowTeamForm(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold uppercase cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl blue-gradient-bg text-white text-xs font-extrabold uppercase cursor-pointer"
                >
                  Simpan Tim
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Add/Edit External Match */}
      {showMatchModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white w-full max-w-lg p-5 sm:p-6 rounded-3xl border border-slate-200 shadow-2xl space-y-4 my-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-black uppercase text-slate-900">
                {editingExtMatchId ? 'Edit Pertandingan Tim Lain' : 'Tambah Pertandingan Tim Lain'}
              </h3>
              <button
                type="button"
                onClick={() => setShowMatchModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveExtMatch} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold uppercase text-slate-700 block mb-1">
                    {mode === 'TOURNAMENT' ? 'Babak' : 'Match / Pekan'}
                  </label>
                  <select
                    value={matchForm.stage}
                    onChange={(e) => setMatchForm({ ...matchForm, stage: e.target.value })}
                    className="w-full p-2.5 rounded-xl bg-white border border-slate-300 text-slate-900 font-bold text-sm outline-none focus:border-blue-500"
                  >
                    {stagePresets.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                    <option value="__custom__">Ketik Manual...</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold uppercase text-slate-700 block mb-1">
                    Tanggal &amp; Jam
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={matchForm.matchDateLocal}
                    onChange={(e) => setMatchForm({ ...matchForm, matchDateLocal: e.target.value })}
                    className="w-full p-2.5 rounded-xl bg-white border border-slate-300 text-slate-900 font-bold text-sm outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              {matchForm.stage === '__custom__' && (
                <div>
                  <label className="text-xs font-bold uppercase text-slate-700 block mb-1">
                    Nama Babak / Match Manual
                  </label>
                  <input
                    type="text"
                    required
                    value={matchForm.customStage}
                    onChange={(e) => setMatchForm({ ...matchForm, customStage: e.target.value })}
                    placeholder={mode === 'TOURNAMENT' ? 'Misal: Semi Final Leg 1' : 'Misal: Match 15'}
                    className="w-full p-2.5 rounded-xl bg-white border border-slate-300 text-slate-900 font-bold uppercase text-sm outline-none focus:border-blue-500"
                  />
                </div>
              )}

              {/* Home & Away Team inputs with datalist autocomplete */}
              <datalist id="comp-known-teams">
                {allKnownTeams.map((t) => (
                  <option key={t.name} value={t.name} />
                ))}
              </datalist>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold uppercase text-slate-700 block mb-1">
                    Tim Home *
                  </label>
                  <input
                    type="text"
                    list="comp-known-teams"
                    required
                    value={matchForm.homeTeamName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setMatchForm({
                        ...matchForm,
                        homeTeamName: val,
                        homeTeamLogo: resolveTeamLogoByName(val, ''),
                      });
                    }}
                    placeholder="Pilih / ketik tim home"
                    className="w-full p-2.5 rounded-xl bg-white border border-slate-300 text-slate-900 font-bold uppercase text-sm outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold uppercase text-slate-700 block mb-1">
                    Tim Away *
                  </label>
                  <input
                    type="text"
                    list="comp-known-teams"
                    required
                    value={matchForm.awayTeamName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setMatchForm({
                        ...matchForm,
                        awayTeamName: val,
                        awayTeamLogo: resolveTeamLogoByName(val, ''),
                      });
                    }}
                    placeholder="Pilih / ketik tim away"
                    className="w-full p-2.5 rounded-xl bg-white border border-slate-300 text-slate-900 font-bold uppercase text-sm outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 items-end">
                <div>
                  <label className="text-xs font-bold uppercase text-slate-700 block mb-1">
                    Status
                  </label>
                  <select
                    value={matchForm.status}
                    onChange={(e) =>
                      setMatchForm({
                        ...matchForm,
                        status: e.target.value === 'finished' ? 'finished' : 'scheduled',
                      })
                    }
                    className="w-full p-2.5 rounded-xl bg-white border border-slate-300 text-slate-900 font-bold text-sm outline-none focus:border-blue-500"
                  >
                    <option value="scheduled">Jadwal</option>
                    <option value="finished">Selesai</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold uppercase text-slate-700 block mb-1">
                    Skor Home
                  </label>
                  <input
                    type="number"
                    min={0}
                    disabled={matchForm.status !== 'finished'}
                    value={matchForm.homeScore}
                    onChange={(e) => setMatchForm({ ...matchForm, homeScore: e.target.value })}
                    placeholder="0"
                    className="w-full p-2.5 rounded-xl bg-white border border-slate-300 text-slate-900 font-mono font-bold text-sm outline-none focus:border-blue-500 disabled:bg-slate-100"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold uppercase text-slate-700 block mb-1">
                    Skor Away
                  </label>
                  <input
                    type="number"
                    min={0}
                    disabled={matchForm.status !== 'finished'}
                    value={matchForm.awayScore}
                    onChange={(e) => setMatchForm({ ...matchForm, awayScore: e.target.value })}
                    placeholder="0"
                    className="w-full p-2.5 rounded-xl bg-white border border-slate-300 text-slate-900 font-mono font-bold text-sm outline-none focus:border-blue-500 disabled:bg-slate-100"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowMatchModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold uppercase cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl blue-gradient-bg text-white text-xs font-extrabold uppercase cursor-pointer"
                >
                  Simpan Pertandingan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
