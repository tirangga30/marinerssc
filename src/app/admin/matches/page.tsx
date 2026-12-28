'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Calendar,
  Plus,
  Edit,
  Trash2,
  ArrowLeft,
  X,
  Save,
  Settings2,
  Upload,
  Loader2,
  Trophy,
  Filter,
  Shield,
  Plane,
  RotateCcw,
  ChevronDown,
  Search,
} from 'lucide-react';
import { formatDateForInput, formatWibDate, formatWibTime, WIB_TIMEZONE } from '@/lib/date';
import { getClientAdminSeason, setClientAdminSeason } from '@/lib/adminSeason';
import MatchWhatsAppInviteModal from '@/components/admin/MatchWhatsAppInviteModal';

interface FootballMatch {
  id: string;
  opponentName: string;
  opponentLogo: string;
  opponentUrl?: string | null;
  matchDate: string;
  competition: string;
  competitionId?: string | null;
  stage?: string | null;
  seasonName?: string;
  seasonId?: string | null;
  venue: string;
  isHome: boolean;
  status: string;
  homeScore: number | null;
  awayScore: number | null;
  formation: string;
  summary: string | null;
  sendWhatsAppInvite?: boolean;
  inviteNotes?: string | null;
  statusJourney?: string | null;
  weatherAdm4?: string | null;
  weatherRegionName?: string | null;
  attendances?: Array<{ id: string; status: string }>;
}

interface StatusJourneyItem {
  name: string;
  completed: boolean;
}

const DEFAULT_STATUS_JOURNEY: StatusJourneyItem[] = [
  { name: 'PENJARINGAN', completed: false },
  { name: 'LAWAN', completed: false },
  { name: 'BOOKING', completed: false },
  { name: 'FIX', completed: false },
];

function parseStatusJourneyState(input: any): { enabled: boolean; items: StatusJourneyItem[] } {
  if (!input) {
    return { enabled: true, items: DEFAULT_STATUS_JOURNEY.map((s) => ({ ...s })) };
  }
  try {
    const parsed = typeof input === 'string' ? JSON.parse(input) : input;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const enabled = parsed.enabled !== false;
      const rawItems = Array.isArray(parsed.items) && parsed.items.length > 0
        ? parsed.items
        : DEFAULT_STATUS_JOURNEY;
      return {
        enabled,
        items: rawItems.map((item: any) => ({
          name: typeof item === 'string' ? item : (item.name || ''),
          completed: typeof item === 'object' ? Boolean(item.completed) : false,
        })),
      };
    }
    if (Array.isArray(parsed) && parsed.length > 0) {
      return {
        enabled: true,
        items: parsed.map((item: any) => ({
          name: typeof item === 'string' ? item : (item.name || ''),
          completed: typeof item === 'object' ? Boolean(item.completed) : false,
        })),
      };
    }
  } catch {}
  return { enabled: true, items: DEFAULT_STATUS_JOURNEY.map((s) => ({ ...s })) };
}

interface Season {
  id: string;
  name: string;
  year: number;
  isCurrent: boolean;
}

interface Competition {
  id: string;
  name: string;
  season: string;
  seasonId?: string | null;
  type: string;
}

function getDynamicMatchStatus(m: any): 'scheduled' | 'live' | 'finished' | 'score_pending' {
  if (!m) return 'scheduled';

  const hasScore = m.homeScore !== null && m.awayScore !== null && m.homeScore !== undefined && m.awayScore !== undefined;
  const hasFulltime = Array.isArray(m.events) && m.events.some((e: any) => e.type === 'fulltime');
  const isExplicitlyFinished = m.status === 'finished' || hasFulltime;

  const now = new Date();
  const start = new Date(m.matchDate);
  if (isNaN(start.getTime())) return 'scheduled';

  let isTimeFinished = false;
  if (m.isLiveEnabled !== false) {
    isTimeFinished = isExplicitlyFinished;
  } else {
    const durationMinutes = m.duration || 60;
    const end = new Date(start.getTime() + durationMinutes * 60 * 1000);
    isTimeFinished = isExplicitlyFinished || now >= end;
  }

  if (isTimeFinished) {
    if (!hasScore) return 'score_pending';
    return 'finished';
  }

  if (now >= start) return 'live';
  return 'scheduled';
}

export default function AdminMatchesPage() {
  const [matches, setMatches] = useState<FootballMatch[]>([]);
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedSeason, setSelectedSeason] = useState<string>('2026');
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingMatch, setEditingMatch] = useState<FootballMatch | null>(null);
  const [uploading, setUploading] = useState(false);
  const [broadcastMatchId, setBroadcastMatchId] = useState<string | null>(null);
  const [newStatusInput, setNewStatusInput] = useState('');
  const [draggingStatusIdx, setDraggingStatusIdx] = useState<number | null>(null);
  const statusRowRefs = React.useRef<Array<HTMLDivElement | null>>([]);
  const [opponentPickerOpen, setOpponentPickerOpen] = useState(false);
  const [opponentSearch, setOpponentSearch] = useState('');

  // Daftar tim lawan yang pernah bertanding (unik, lintas musim) beserta logo & URL otomatis
  const previousOpponents = React.useMemo(() => {
    const byKey = new Map<
      string,
      { key: string; name: string; logo: string; url: string; count: number }
    >();
    const sortedDesc = [...matches].sort(
      (a, b) => new Date(b.matchDate).getTime() - new Date(a.matchDate).getTime()
    );
    for (const m of sortedDesc) {
      const rawName = (m.opponentName || '').trim();
      if (!rawName) continue;
      const key = rawName.toLowerCase();
      const existing = byKey.get(key);
      const hasCustomLogo = Boolean(m.opponentLogo && m.opponentLogo !== '/defaultteam.webp');
      const cleanUrl = (m.opponentUrl || '').trim();
      if (!existing) {
        byKey.set(key, {
          key,
          name: rawName,
          logo: m.opponentLogo || '/defaultteam.webp',
          url: cleanUrl,
          count: 1,
        });
      } else {
        existing.count += 1;
        if ((!existing.logo || existing.logo === '/defaultteam.webp') && hasCustomLogo) {
          existing.logo = m.opponentLogo;
        }
        if (!existing.url && cleanUrl) {
          existing.url = cleanUrl;
        }
      }
    }
    return Array.from(byKey.values()).sort((a, b) => a.name.localeCompare(b.name, 'id'));
  }, [matches]);

  const filteredPreviousOpponents = React.useMemo(() => {
    const q = opponentSearch.trim().toLowerCase();
    if (!q) return previousOpponents;
    return previousOpponents.filter((o) => o.name.toLowerCase().includes(q));
  }, [previousOpponents, opponentSearch]);

  const getDefaultMatchDate = () => {
    const d = new Date();
    d.setHours(19, 0, 0, 0);
    const pad = (n: number) => String(n).padStart(2, '0');
    const year = d.getFullYear();
    const month = pad(d.getMonth() + 1);
    const day = pad(d.getDate());
    const hours = pad(d.getHours());
    const minutes = pad(d.getMinutes());
    return `${year}-${month}-${day}T${hours}:${minutes}`;
  };

  const [formData, setFormData] = useState({
    opponentName: '',
    opponentLogo: '/defaultteam.webp',
    opponentUrl: '',
    matchDate: getDefaultMatchDate(),
    seasonName: '2026',
    seasonId: '',
    competition: 'FRIENDLY',
    competitionId: '',
    stage: 'Matchday 1',
    venue: '',
    isHome: true,
    summary: '',
    sendWhatsAppInvite: false,
    inviteNotes: '',
    statusJourneyEnabled: true,
    statusJourney: DEFAULT_STATUS_JOURNEY.map((s) => ({ ...s })),
  });

  const fetchMatches = async () => {
    try {
      const res = await fetch('/api/matches');
      const data = await res.json();
      setMatches(data);
    } catch {
      console.error('Gagal mengambil pertandingan');
    } finally {
      setLoading(false);
    }
  };

  const [venues, setVenues] = useState<Array<{ id: string; name: string; mapsUrl: string | null }>>([]);

  const fetchMeta = async () => {
    try {
      const [resSeasons, resComps, resVenues] = await Promise.all([
        fetch('/api/admin/seasons'),
        fetch('/api/admin/competitions'),
        fetch('/api/venues'),
      ]);
      const [seasonsData, compsData, venuesData] = await Promise.all([
        resSeasons.json(),
        resComps.json(),
        resVenues.json().catch(() => ({ venues: [] })),
      ]);
      if (Array.isArray(seasonsData)) {
        setSeasons(seasonsData);
        // Sync with global active season
        const activeGlobalSeason = getClientAdminSeason();
        if (activeGlobalSeason && seasonsData.some((s) => s.name === activeGlobalSeason)) {
          setSelectedSeason(activeGlobalSeason);
        } else if (seasonsData.length > 0) {
          const current = seasonsData.find((s) => s.isCurrent) || seasonsData[0];
          setSelectedSeason(current.name);
        }
      }
      if (Array.isArray(compsData)) setCompetitions(compsData);
      if (Array.isArray(venuesData?.venues)) setVenues(venuesData.venues);
    } catch (err) {
      console.error('Failed to load seasons, competitions, or venues:', err);
    }
  };

  useEffect(() => {
    fetchMatches();
    fetchMeta();

    const handleSeasonChange = (e: any) => {
      if (e.detail?.season) {
        setSelectedSeason(e.detail.season);
      }
    };
    window.addEventListener('admin_season_changed', handleSeasonChange);
    return () => window.removeEventListener('admin_season_changed', handleSeasonChange);
  }, []);

  const getNextMatchdayNumber = (seasonName: string) => {
    const seasonMatches = matches.filter(
      (m) =>
        (m.seasonName || '2026') === seasonName &&
        ((m.competition || 'FRIENDLY').toUpperCase() === 'FRIENDLY' ||
          m.stage?.toLowerCase().includes('matchday'))
    );
    let max = 0;
    for (const m of seasonMatches) {
      const match = m.stage?.match(/matchday\s*(\d+)/i);
      if (match && match[1]) {
        const val = parseInt(match[1], 10);
        if (val > max) max = val;
      }
    }
    return max > 0 ? max + 1 : seasonMatches.length + 1;
  };

  const openAddModal = () => {
    setEditingMatch(null);
    const activeSeason =
      seasons.find((s) => s.name === selectedSeason) ||
      seasons.find((s) => s.isCurrent) ||
      seasons[0];
    const defaultSeasonName = activeSeason?.name || '2026';
    const defaultSeasonId = activeSeason?.id || '';

    // Find friendly competition for this season or default
    const defaultComp = competitions.find(
      (c) => (c.season === defaultSeasonName || c.seasonId === defaultSeasonId) && c.name === 'FRIENDLY'
    ) || competitions[0];

    // Compute next matchday automatically
    const nextMatchdayNum = getNextMatchdayNumber(defaultSeasonName);
    const nextMatchday = `Matchday ${nextMatchdayNum}`;

    setFormData({
      opponentName: '',
      opponentLogo: '/defaultteam.webp',
      opponentUrl: '',
      matchDate: getDefaultMatchDate(),
      seasonName: defaultSeasonName,
      seasonId: defaultSeasonId,
      competition: defaultComp ? defaultComp.name : 'FRIENDLY',
      competitionId: defaultComp ? defaultComp.id : '',
      stage: nextMatchday,
      venue: '',
      isHome: true,
      summary: '',
      sendWhatsAppInvite: false,
      inviteNotes: '',
      statusJourneyEnabled: true,
      statusJourney: DEFAULT_STATUS_JOURNEY.map((s) => ({ ...s })),
    });
    setNewStatusInput('');
    setOpponentPickerOpen(false);
    setOpponentSearch('');
    setShowModal(true);
  };

  const openEditModal = (m: FootballMatch) => {
    setEditingMatch(m);
    setFormData({
      opponentName: m.opponentName,
      opponentLogo: m.opponentLogo,
      opponentUrl: m.opponentUrl || '',
      matchDate: formatDateForInput(m.matchDate),
      seasonName: m.seasonName || '2026',
      seasonId: m.seasonId || '',
      competition: m.competition || 'FRIENDLY',
      competitionId: m.competitionId || '',
      stage: m.stage || 'Matchday 1',
      venue: m.venue || '',
      isHome: m.isHome,
      summary: m.summary || '',
      sendWhatsAppInvite: m.sendWhatsAppInvite !== false,
      inviteNotes: m.inviteNotes || '',
      statusJourneyEnabled: parseStatusJourneyState(m.statusJourney).enabled,
      statusJourney: parseStatusJourneyState(m.statusJourney).items,
    });
    setNewStatusInput('');
    setOpponentPickerOpen(false);
    setOpponentSearch('');
    setShowModal(true);
  };

  // Direct Opponent Logo Upload Handler
  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    const body = new FormData();
    body.append('file', file);
    body.append('folder', 'matches');

    try {
      const res = await fetch('/api/upload', {
        method: 'POST',
        body,
      });

      const data = await res.json();
      if (res.ok && data.url) {
        setFormData((prev) => ({ ...prev, opponentLogo: data.url }));
      } else {
        alert(data.error || 'Gagal mengunggah logo lawan');
      }
    } catch {
      alert('Terjadi kesalahan saat mengunggah logo lawan');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Yakin ingin menghapus pertandingan ini?')) return;
    try {
      await fetch(`/api/matches/${id}`, { method: 'DELETE' });
      fetchMatches();
    } catch {
      alert('Gagal menghapus pertandingan');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const url = editingMatch ? `/api/matches/${editingMatch.id}` : '/api/matches';
      const method = editingMatch ? 'PUT' : 'POST';

      let homeScore = editingMatch ? editingMatch.homeScore : null;
      let awayScore = editingMatch ? editingMatch.awayScore : null;

      // Jika status kandang/tandang (Home/Away) diubah pada laga yang sudah memiliki skor,
      // tukar posisi skor agar skor tim kita dan tim lawan tetap menempel pada tim masing-masing.
      if (editingMatch && editingMatch.isHome !== formData.isHome) {
        if (homeScore !== null && awayScore !== null) {
          const temp = homeScore;
          homeScore = awayScore;
          awayScore = temp;
        }
      }

      const { statusJourneyEnabled, ...restFormData } = formData;
      const serializedStatusJourney = statusJourneyEnabled
        ? JSON.stringify(formData.statusJourney)
        : JSON.stringify({ enabled: false, items: formData.statusJourney });

      const payload = {
        ...restFormData,
        statusJourney: serializedStatusJourney,
        status: editingMatch ? editingMatch.status : 'scheduled',
        formation: editingMatch ? editingMatch.formation : '4-3-3',
        homeScore,
        awayScore,
      };

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        const savedData = await res.json().catch(() => null);
        setShowModal(false);
        fetchMatches();

        // Jika tambah pertandingan baru dan opsi kirim WA dicentang:
        // Buka modal undangan agar admin dapat memilih siapa yang ingin di-invite (default: Belum Di-invite)
        if (!editingMatch && formData.sendWhatsAppInvite && savedData?.id) {
          setBroadcastMatchId(savedData.id);
        }
      } else {
        const errorData = await res.json();
        alert(errorData.error || 'Gagal menyimpan data pertandingan');
      }
    } catch {
      alert('Terjadi kesalahan');
    }
  };

  // Filter matches by active season
  const currentSeasonObj = seasons.find((s) => s.name === selectedSeason) || seasons[0];
  const filteredMatches = matches.filter((m) => {
    return (m.seasonName || '2026') === selectedSeason || m.seasonId === currentSeasonObj?.id;
  });

  // Competitions available for selected form season
  const formCompetitions = competitions.filter(
    (c) => !c.season || c.season === formData.seasonName || c.seasonId === formData.seasonId
  );

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-10 space-y-4 sm:space-y-8">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <Link
            href="/admin/dashboard"
            className="inline-flex items-center gap-1.5 text-xs font-bold uppercase text-slate-600 hover:text-blue-700 transition-colors shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> <span className="hidden sm:inline">Dashboard Admin</span>
            <span className="sm:hidden">Beranda</span>
          </Link>
        </div>

        <div className="flex items-center gap-2">
          {/* Active Season Badge (controlled from Dashboard) */}
          <span className="px-2.5 sm:px-3 py-1.5 rounded-lg sm:rounded-xl bg-white border border-slate-200 text-slate-700 sm:text-blue-700 text-[11px] sm:text-xs font-bold uppercase font-mono flex items-center gap-1.5 shadow-2xs sm:shadow-xs">
            <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-emerald-500 sm:animate-pulse" />
            <span className="hidden sm:inline">Musim </span>{selectedSeason}
          </span>

          <button
            onClick={openAddModal}
            className="px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg sm:rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold sm:font-extrabold uppercase text-[11px] sm:text-xs flex items-center gap-1.5 sm:shadow-md cursor-pointer whitespace-nowrap active:bg-blue-700 transition-colors"
          >
            <Plus className="w-3.5 h-3.5 text-white" /> <span className="hidden sm:inline">Tambah Pertandingan</span><span className="sm:hidden">Tambah Laga</span>
          </button>
        </div>
      </div>

      <div className="bg-white sm:bg-white/92 sm:backdrop-blur-md p-3.5 sm:p-6 rounded-xl sm:rounded-3xl border border-slate-200 sm:shadow-sm space-y-4 sm:space-y-6">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3 sm:pb-4">
          <h1 className="text-sm sm:text-xl font-bold sm:font-black uppercase text-slate-900 sm:text-blue-700">
            Manajemen Pertandingan ({filteredMatches.length} Laga)
          </h1>
          <span className="hidden sm:inline-flex px-2.5 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-blue-700 text-[10px] font-bold uppercase font-mono">
            Musim {selectedSeason}
          </span>
        </div>

        {/* ── MOBILE MATCH CARDS ── */}
        <div className="block md:hidden space-y-3">
          {filteredMatches.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">Belum ada pertandingan terdaftar.</p>
          ) : (
            filteredMatches.map((m) => {
              const dynamicStatus = getDynamicMatchStatus(m);
              return (
                <div
                  key={m.id}
                  className="p-3.5 rounded-2xl bg-white border border-slate-200 space-y-3 shadow-xs"
                >
                  {/* Top Meta Row */}
                  <div className="flex items-center justify-between text-[11px] border-b border-slate-100 pb-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-slate-800">
                        {m.matchDate ? (
                          <>
                            <span>{formatWibDate(m.matchDate, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                            <span className="text-slate-500 font-mono text-[10px] ml-1.5">{formatWibTime(m.matchDate)}</span>
                          </>
                        ) : (
                          '—'
                        )}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 font-bold uppercase text-[9px]">
                        {m.competition || 'FRIENDLY'} {m.stage ? `• ${m.stage}` : ''}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-bold uppercase text-[9px] border border-slate-200">
                        {m.isHome ? 'Home' : 'Away'}
                      </span>
                      {dynamicStatus === 'live' ? (
                        <span className="px-2 py-0.5 rounded-md bg-red-600/10 text-red-600 border border-red-500/30 text-[9px] font-black uppercase tracking-wider animate-pulse flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-ping" /> LIVE
                        </span>
                      ) : dynamicStatus === 'score_pending' ? (
                        <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 border border-amber-500/40 text-[9px] font-black uppercase">
                          Skor Pending
                        </span>
                      ) : dynamicStatus === 'finished' ? (
                        <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 font-mono font-black text-[11px]">
                          {m.homeScore !== null && m.awayScore !== null ? `${m.homeScore} - ${m.awayScore}` : 'Selesai'}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 text-[9px] font-bold uppercase">
                          Mendatang
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Opponent Info Row */}
                  <div className="flex items-center gap-3">
                    <img src={m.opponentLogo} alt={m.opponentName} className="w-10 h-10 object-contain drop-shadow-sm" />
                    <div className="flex-1 min-w-0">
                      <h3 className="text-sm font-black text-slate-900 uppercase truncate">{m.opponentName}</h3>
                      <p className="text-[11px] text-slate-600 truncate">{m.venue || 'Stadion Gelora Samudra, Jakarta'}</p>
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex items-center gap-2 pt-1">
                    <Link
                      href={`/admin/matches/${m.id}/lineup`}
                      className="flex-1 py-2 px-3 rounded-xl bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-600 hover:text-white transition-colors font-bold uppercase text-[11px] flex items-center justify-center gap-1.5"
                    >
                      <Settings2 className="w-3.5 h-3.5" /> Match Options
                    </Link>
                    {m.sendWhatsAppInvite !== false && (
                      <button
                        onClick={() => setBroadcastMatchId(m.id)}
                        className="p-2 rounded-xl bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white transition-colors border border-emerald-300"
                        title="Undangan WhatsApp Skuad"
                      >
                        <i className="fa-brands fa-whatsapp text-sm" />
                      </button>
                    )}
                    <button
                      onClick={() => openEditModal(m)}
                      className="p-2 rounded-xl bg-slate-100 text-slate-700 hover:bg-blue-600 hover:text-white transition-colors border border-slate-200"
                      title="Edit Pertandingan"
                    >
                      <Edit className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDelete(m.id)}
                      className="p-2 rounded-xl bg-red-50 text-red-600 hover:bg-red-600 hover:text-white transition-colors border border-red-200"
                      title="Hapus Pertandingan"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* ── DESKTOP MATCHES TABLE ── */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-800">
            <thead className="bg-slate-100 text-blue-700 font-bold uppercase tracking-wider border-b border-slate-200">
              <tr>
                <th className="p-3">Tanggal Laga</th>
                <th className="p-3">Musim / Kompetisi</th>
                <th className="p-3">Lawan &amp; Logo</th>
                <th className="p-3 text-center">Status / Skor</th>
                <th className="p-3">Stadion / Lapangan</th>
                <th className="p-3">Tuan Rumah</th>
                <th className="p-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {filteredMatches.map((m) => {
                const dynamicStatus = getDynamicMatchStatus(m);
                return (
                  <tr key={m.id} className="hover:bg-slate-50 transition-colors">
                    <td className="p-3 font-bold text-slate-900 whitespace-nowrap">
                      {m.matchDate ? (
                        <div>
                          <span className="block text-slate-900 font-bold">
                            {formatWibDate(m.matchDate, {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </span>
                          <span className="text-[11px] font-mono text-slate-500 font-semibold block">
                            {formatWibTime(m.matchDate)}
                          </span>
                        </div>
                      ) : (
                        <span className="text-slate-400 font-normal">—</span>
                      )}
                    </td>
                    <td className="p-3">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-bold text-[10px] text-slate-600">
                            {m.seasonName || '2026'}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-black uppercase">
                            {m.competition || 'FRIENDLY'}
                          </span>
                        </div>
                        {m.stage && (
                          <span className="text-[10px] font-semibold text-slate-600 block">
                            {m.stage}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="p-3">
                      <div className="flex items-center gap-3">
                        <img src={m.opponentLogo} alt={m.opponentName} className="w-9 h-9 object-contain drop-shadow-sm shrink-0" />
                        <span className="font-bold text-slate-900 uppercase">{m.opponentName}</span>
                      </div>
                    </td>
                    <td className="p-3 text-center whitespace-nowrap">
                      {dynamicStatus === 'live' ? (
                        <span className="px-2.5 py-1 rounded bg-red-600/10 text-red-600 border border-red-500/30 text-[10px] font-black uppercase tracking-wider animate-pulse inline-flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" /> LIVE
                        </span>
                      ) : dynamicStatus === 'score_pending' ? (
                        <span className="px-2.5 py-1 rounded bg-amber-500/15 text-amber-700 border border-amber-500/40 text-[10px] font-black uppercase tracking-wider inline-block">
                          SKOR BELUM DIINPUT
                        </span>
                      ) : dynamicStatus === 'finished' ? (
                        <span className="font-mono font-black text-blue-700 text-sm">
                          {m.homeScore !== null && m.awayScore !== null ? `${m.homeScore} - ${m.awayScore}` : '—'}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-bold uppercase">
                          Mendatang
                        </span>
                      )}
                    </td>
                    <td className="p-3 text-slate-800 font-semibold">{m.venue || '—'}</td>
                    <td className="p-3 text-slate-800 font-semibold">{m.isHome ? 'Kandang (Home)' : 'Tandang (Away)'}</td>
                    <td className="p-3 text-right space-x-2 whitespace-nowrap">
                      <Link
                        href={`/admin/matches/${m.id}/lineup`}
                        className="px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-600 hover:text-white transition-colors font-bold uppercase text-[10px] inline-flex items-center gap-1"
                      >
                        <Settings2 className="w-3.5 h-3.5" /> Match Options
                      </Link>
                      {m.sendWhatsAppInvite !== false && (
                        <button
                          onClick={() => setBroadcastMatchId(m.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-300 hover:bg-emerald-600 hover:text-white transition-colors font-bold uppercase text-[10px] inline-flex items-center gap-1 cursor-pointer"
                          title="Undangan WhatsApp Skuad"
                        >
                          <i className="fa-brands fa-whatsapp text-xs" /> Undangan WA
                        </button>
                      )}
                      <button
                        onClick={() => openEditModal(m)}
                        className="p-1.5 rounded-lg bg-slate-100 text-slate-700 hover:bg-blue-600 hover:text-white transition-colors border border-slate-200"
                        title="Edit Pertandingan"
                      >
                        <Edit className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(m.id)}
                        className="p-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-600 hover:text-white transition-colors border border-red-200"
                        title="Hapus Pertandingan"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Add / Edit Match */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/85 backdrop-blur-md overflow-y-auto">
          <div className="w-full max-w-xl glass-panel bg-white p-4 sm:p-8 rounded-2xl sm:rounded-3xl border border-slate-200 space-y-4 sm:space-y-6 shadow-2xl my-4 sm:my-8 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base sm:text-lg font-black uppercase text-blue-700">
                {editingMatch ? 'Edit Pertandingan' : 'Tambah Pertandingan Baru'}
              </h3>
              <button
                onClick={() => setShowModal(false)}
                className="p-1.5 sm:p-2 rounded-xl bg-slate-100 text-slate-600 hover:text-white hover:bg-red-500 transition-colors cursor-pointer border border-slate-200"
              >
                <X className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              {/* PILIH TIM LAWAN SEBELUMNYA (NAMA + LOGO + URL OTOMATIS 1 PAKET) */}
              {previousOpponents.length > 0 && (
                <div className="p-3.5 rounded-2xl bg-blue-50/70 border border-blue-200 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="font-bold text-blue-800 uppercase text-[11px] block">
                      Pilih Tim Lawan Sebelumnya (Otomatis Logo)
                    </label>
                    <span className="text-[10px] font-semibold text-blue-600/80">
                      {previousOpponents.length} Tim Tersimpan
                    </span>
                  </div>

                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setOpponentPickerOpen((prev) => !prev)}
                      className="w-full px-3 py-2.5 rounded-xl bg-white border border-blue-200 hover:border-blue-400 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer"
                    >
                      {formData.opponentName &&
                      previousOpponents.some(
                        (o) => o.key === formData.opponentName.trim().toLowerCase()
                      ) ? (
                        <span className="flex items-center gap-2 min-w-0">
                          <img
                            src={formData.opponentLogo || '/defaultteam.webp'}
                            alt={formData.opponentName}
                            className="w-5 h-5 object-contain shrink-0"
                          />
                          <span className="font-bold text-slate-900 uppercase truncate">
                            {formData.opponentName}
                          </span>
                        </span>
                      ) : (
                        <span className="text-slate-500 font-medium truncate">
                          -- Pilih tim yang pernah bertanding (atau isi manual di bawah) --
                        </span>
                      )}
                      <ChevronDown
                        className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                          opponentPickerOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {opponentPickerOpen && (
                      <div className="mt-1.5 rounded-xl bg-white border border-slate-200 shadow-lg overflow-hidden">
                        <div className="p-2 border-b border-slate-100 flex items-center gap-2 bg-slate-50">
                          <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <input
                            type="text"
                            value={opponentSearch}
                            onChange={(e) => setOpponentSearch(e.target.value)}
                            placeholder="Cari nama tim lawan..."
                            className="w-full bg-transparent text-xs text-slate-900 placeholder:text-slate-400 outline-none"
                          />
                          {opponentSearch && (
                            <button
                              type="button"
                              onClick={() => setOpponentSearch('')}
                              className="text-slate-400 hover:text-slate-700 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>

                        <div className="max-h-52 overflow-y-auto divide-y divide-slate-100">
                          {filteredPreviousOpponents.length === 0 ? (
                            <p className="p-3 text-center text-[11px] text-slate-400">
                              Tim tidak ditemukan. Ketik nama tim baru di form bawah.
                            </p>
                          ) : (
                            filteredPreviousOpponents.map((opp) => {
                              const isSelected =
                                formData.opponentName.trim().toLowerCase() === opp.key;
                              return (
                                <button
                                  key={opp.key}
                                  type="button"
                                  onClick={() => {
                                    setFormData((prev) => ({
                                      ...prev,
                                      opponentName: opp.name,
                                      opponentLogo: opp.logo || '/defaultteam.webp',
                                      opponentUrl: opp.url || prev.opponentUrl,
                                    }));
                                    setOpponentPickerOpen(false);
                                    setOpponentSearch('');
                                  }}
                                  className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                                    isSelected
                                      ? 'bg-blue-50 text-blue-700'
                                      : 'hover:bg-slate-50 text-slate-800'
                                  }`}
                                >
                                  <span className="flex items-center gap-2.5 min-w-0">
                                    <img
                                      src={opp.logo || '/defaultteam.webp'}
                                      alt={opp.name}
                                      className="w-6 h-6 object-contain shrink-0"
                                    />
                                    <span className="font-bold uppercase text-xs truncate">
                                      {opp.name}
                                    </span>
                                  </span>
                                  <span className="text-[10px] font-mono font-semibold text-slate-400 shrink-0">
                                    {opp.count}x laga
                                  </span>
                                </button>
                              );
                            })
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* DIRECT OPPONENT LOGO UPLOAD SECTION */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <label className="font-bold text-blue-700 uppercase block">Logo Tim Lawan (Direct Upload)</label>
                <div className="flex items-center gap-4">
                  <div className="w-16 h-16 flex items-center justify-center shrink-0">
                    <img
                      src={formData.opponentLogo || '/defaultteam.webp'}
                      alt="Logo Lawan"
                      className="w-14 h-14 object-contain drop-shadow-md"
                    />
                  </div>

                  <div className="flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="cursor-pointer px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold inline-flex items-center gap-2 text-xs transition-colors">
                        {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                        {uploading ? 'Mengunggah...' : 'Upload Logo Lawan'}
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleLogoUpload}
                          disabled={uploading}
                          className="hidden"
                        />
                      </label>
                      <button
                        type="button"
                        disabled={uploading || !formData.opponentLogo || formData.opponentLogo === '/defaultteam.webp'}
                        onClick={() => setFormData((prev) => ({ ...prev, opponentLogo: '/defaultteam.webp' }))}
                        className="px-3 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-bold inline-flex items-center gap-1.5 text-xs transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                        title="Kembalikan ke logo default"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Kembali ke Default
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-600">
                      Unggah file logo lawan (.png/.jpg) atau kembalikan ke logo default.
                    </p>
                  </div>
                </div>
              </div>

              {/* Opponent, Opponent Website URL & Match Date */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-3">
                  <div>
                    <label className="font-bold text-slate-700 uppercase block mb-1">Nama Tim Lawan</label>
                    <input
                      type="text"
                      required
                      value={formData.opponentName}
                      onChange={(e) => setFormData({ ...formData, opponentName: e.target.value })}
                      className="w-full p-2.5 rounded-xl bg-white border border-slate-300 text-slate-900 focus:border-blue-500 outline-none"
                      placeholder="Masukan Tim Lawan"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 uppercase block mb-1">
                      URL Web Tim Bola Lawan <span className="text-[10px] font-medium normal-case text-slate-400">(Opsional)</span>
                    </label>
                    <input
                      type="text"
                      inputMode="url"
                      value={formData.opponentUrl}
                      onChange={(e) => setFormData({ ...formData, opponentUrl: e.target.value })}
                      className="w-full p-2.5 rounded-xl bg-white border border-slate-300 text-slate-900 focus:border-blue-500 outline-none"
                      placeholder="https://contoh-timlawan.com"
                    />
                  </div>
                </div>
                <div>
                  <label className="font-bold text-slate-700 uppercase block mb-1">Waktu Pertandingan</label>
                  <input
                    type="datetime-local"
                    required
                    value={formData.matchDate}
                    onChange={(e) => setFormData({ ...formData, matchDate: e.target.value })}
                    className="w-full p-2.5 rounded-xl bg-white border border-slate-300 text-slate-900 focus:border-blue-500 outline-none"
                  />
                </div>
              </div>

              {/* KOMPETISI SELECTOR */}
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-amber-700 uppercase block">
                    Kompetisi
                  </label>
                  <Link
                    href="/admin/competitions"
                    target="_blank"
                    className="text-[10px] text-blue-600 font-bold hover:underline"
                  >
                    + Atur Kompetisi
                  </Link>
                </div>
                <select
                  value={formData.competition}
                  onChange={(e) => {
                    const newComp = e.target.value;
                    const sel = competitions.find((c) => c.name === newComp);
                    const isFriendly = newComp === 'FRIENDLY';
                    setFormData({
                      ...formData,
                      competition: newComp,
                      competitionId: sel?.id || '',
                      stage: isFriendly
                        ? `Matchday ${getNextMatchdayNumber(formData.seasonName)}`
                        : (formData.stage?.toLowerCase().startsWith('matchday') ? 'Group Stage' : formData.stage),
                    });
                  }}
                  className="w-full p-2.5 rounded-xl bg-white border border-slate-300 text-slate-900 font-bold uppercase focus:border-blue-500 outline-none"
                >
                  {formCompetitions.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name} ({c.type})
                    </option>
                  ))}
                  {formCompetitions.length === 0 && (
                    <option value="FRIENDLY">FRIENDLY (Friendly)</option>
                  )}
                </select>
              </div>

              {/* STAGE / BABAK / MATCHDAY INPUT WITH SUGGESTIONS */}
              <div>
                <label className="font-bold text-slate-700 uppercase block mb-1">
                  Stage / Babak / Matchday
                </label>
                <input
                  type="text"
                  required
                  value={formData.stage}
                  onChange={(e) => setFormData({ ...formData, stage: e.target.value })}
                  placeholder="Contoh: Matchday 20, Group Stage, PlayOff, Final"
                  className="w-full p-2.5 rounded-xl bg-white border border-slate-300 text-slate-900 focus:border-blue-500 outline-none font-semibold"
                />
                {/* Fast chips */}
                <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                  <span className="text-[10px] text-slate-600">Pilihan cepat:</span>
                  <button
                    type="button"
                    onClick={() => {
                      const num = getNextMatchdayNumber(formData.seasonName);
                      setFormData({ ...formData, stage: `Matchday ${num}` });
                    }}
                    className={`px-2.5 py-1 rounded-md text-[10px] font-bold transition-colors ${
                      formData.stage?.toLowerCase().startsWith('matchday')
                        ? 'bg-blue-600 text-white font-black shadow-md shadow-blue-500/20'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200'
                    }`}
                  >
                    Matchday
                  </button>
                  {['Group Stage', 'PlayOff', 'Babak 16 Besar', 'Perempat Final', 'Semifinal', 'Final'].map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => setFormData({ ...formData, stage: chip })}
                      className={`px-2.5 py-1 rounded-md text-[10px] font-bold transition-colors ${
                        formData.stage === chip
                          ? 'bg-blue-600 text-white font-black shadow-md shadow-blue-500/20'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200'
                      }`}
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 uppercase block mb-1">Lapangan / Stadion (Venue)</label>
                <select
                  required
                  value={formData.venue}
                  onChange={(e) => setFormData({ ...formData, venue: e.target.value })}
                  className="w-full p-2.5 rounded-xl bg-white border border-slate-300 text-slate-900 focus:border-blue-500 outline-none font-semibold cursor-pointer"
                >
                  <option value="">-- Pilih Lapangan --</option>
                  {formData.venue &&
                    !venues.some((v) => v.name.toLowerCase() === formData.venue.trim().toLowerCase()) && (
                      <option value={formData.venue}>{formData.venue}</option>
                    )}
                  {venues.map((v) => (
                    <option key={v.id} value={v.name}>
                      {v.name}
                    </option>
                  ))}
                </select>
                <p className="text-[10px] text-slate-500 mt-1">
                  Daftar lapangan, link Google Maps &amp; lokasi cuaca BMKG diatur di menu{' '}
                  <Link href="/admin/team-management" className="text-blue-600 font-bold hover:underline">
                    Team Management → Lapangan
                  </Link>
                  .
                </p>
              </div>

              {/* HOME / AWAY TOGGLE SWITCHER (SEPERTI NAVIGASI SUMMARY & LINEUP) */}
              <div>
                <label className="font-bold text-slate-700 uppercase block mb-1.5 text-xs">
                  Status Pertandingan
                </label>
                <div className="flex items-center justify-center gap-1.5 sm:gap-2 p-1.5 rounded-2xl bg-slate-100 border border-slate-200 shadow-inner">
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, isHome: true })}
                    className={`flex-1 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-black uppercase tracking-wider transition-all duration-300 flex items-center justify-center gap-2 cursor-pointer ${
                      formData.isHome
                        ? 'blue-gradient-bg text-white shadow-lg shadow-sky-500/30 scale-[1.02]'
                        : 'text-slate-600 hover:text-blue-700 hover:bg-white'
                    }`}
                  >
                    <Shield className="w-4 h-4 text-sky-300" />
                    <span>Home (Tuan Rumah)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, isHome: false })}
                    className={`flex-1 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-black uppercase tracking-wider transition-all duration-300 flex items-center justify-center gap-2 cursor-pointer ${
                      !formData.isHome
                        ? 'blue-gradient-bg text-white shadow-lg shadow-sky-500/30 scale-[1.02]'
                        : 'text-slate-600 hover:text-blue-700 hover:bg-white'
                    }`}
                  >
                    <Plane className="w-4 h-4 text-sky-300" />
                    <span>Away (Tandang)</span>
                  </button>
                </div>
              </div>


              {/* WhatsApp Broadcast Checkbox (Tampil saat tambah pertandingan baru) */}
              {!editingMatch && (
                <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-300 flex items-start gap-3 transition-colors">
                  <input
                    type="checkbox"
                    id="sendWhatsAppInvite"
                    checked={formData.sendWhatsAppInvite}
                    onChange={(e) => setFormData({ ...formData, sendWhatsAppInvite: e.target.checked })}
                    className="mt-1 w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 bg-white border-slate-300 cursor-pointer"
                  />
                  <label htmlFor="sendWhatsAppInvite" className="cursor-pointer select-none">
                    <span className="font-bold text-emerald-800 uppercase text-xs flex items-center gap-1.5">
                      <i className="fa-brands fa-whatsapp text-sm" /> Kirim Undangan WhatsApp ke Skuad Aktif
                    </span>
                    <span className="text-[11px] text-slate-600 block mt-0.5 leading-relaxed">
                      Otomatis siapkan rincian pertandingan dan tautan konfirmasi kehadiran via WhatsApp untuk seluruh pemain aktif di musim {formData.seasonName}. Pemain yang memilih IKUT akan otomatis masuk ke daftar <strong>SQUAD LIST</strong>.
                    </span>
                  </label>
                </div>
              )}

              {/* Perjalanan Status Pertandingan */}
              <div className="space-y-2.5 p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <label className="text-[11px] font-black uppercase text-slate-700 tracking-wider flex items-center gap-1.5">
                      <i className="fa-solid fa-route text-emerald-600" /> Perjalanan Status Pertandingan
                    </label>
                    <span className="text-[10px] text-slate-400 font-semibold block mt-0.5">
                      {formData.statusJourneyEnabled
                        ? 'Tekan & geser nomor urutan untuk tukar posisi, centang jika tercapai'
                        : 'Dinonaktifkan — tidak tampil di halaman pertandingan & invite'}
                    </span>
                  </div>
                  <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                    <span
                      className={`text-[10px] font-black uppercase ${
                        formData.statusJourneyEnabled ? 'text-emerald-700' : 'text-slate-400'
                      }`}
                    >
                      {formData.statusJourneyEnabled ? 'Aktif' : 'Tidak Aktif'}
                    </span>
                    <div className="relative inline-flex items-center">
                      <input
                        type="checkbox"
                        checked={formData.statusJourneyEnabled}
                        onChange={(e) =>
                          setFormData({ ...formData, statusJourneyEnabled: e.target.checked })
                        }
                        className="sr-only peer"
                      />
                      <div className="w-10 h-5 bg-slate-300 rounded-full peer peer-checked:bg-emerald-600 transition-colors after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:after:translate-x-5" />
                    </div>
                  </label>
                </div>

                {formData.statusJourneyEnabled && (
                <>
                {/* List status (tekan & geser tanpa ikon titik 6, tampilan rapi seperti sebelumnya) */}
                <div className="space-y-1.5">
                  {formData.statusJourney.map((step, idx) => (
                    <div
                      key={idx}
                      ref={(el) => {
                        statusRowRefs.current[idx] = el;
                      }}
                      className={`flex items-center gap-2 p-2 rounded-xl border transition-all overflow-hidden ${
                        draggingStatusIdx === idx
                          ? 'ring-2 ring-emerald-500 shadow-md scale-[1.01] bg-emerald-50 border-emerald-400 z-10'
                          : step.completed
                            ? 'bg-emerald-50/80 border-emerald-300 text-emerald-950'
                            : 'bg-white border-slate-200 text-slate-800'
                      }`}
                    >
                      <span
                        role="button"
                        tabIndex={0}
                        aria-label="Tekan dan geser untuk mengubah urutan"
                        title="Tekan & geser untuk mengubah urutan"
                        onPointerDown={(e) => {
                          e.preventDefault();
                          e.currentTarget.setPointerCapture(e.pointerId);
                          setDraggingStatusIdx(idx);
                        }}
                        onPointerMove={(e) => {
                          if (draggingStatusIdx === null) return;
                          const y = e.clientY;
                          let targetIdx = draggingStatusIdx;
                          for (let i = 0; i < formData.statusJourney.length; i++) {
                            const rowEl = statusRowRefs.current[i];
                            if (!rowEl) continue;
                            const rect = rowEl.getBoundingClientRect();
                            if (y >= rect.top && y <= rect.bottom) {
                              targetIdx = i;
                              break;
                            }
                          }
                          if (targetIdx !== draggingStatusIdx) {
                            setFormData((prev) => {
                              const updated = [...prev.statusJourney];
                              const [moved] = updated.splice(draggingStatusIdx, 1);
                              updated.splice(targetIdx, 0, moved);
                              return { ...prev, statusJourney: updated };
                            });
                            setDraggingStatusIdx(targetIdx);
                          }
                        }}
                        onPointerUp={() => setDraggingStatusIdx(null)}
                        onPointerCancel={() => setDraggingStatusIdx(null)}
                        className="w-5 h-5 rounded-full bg-slate-200/80 hover:bg-emerald-200 text-[10px] font-black flex items-center justify-center text-slate-600 shrink-0 cursor-grab active:cursor-grabbing touch-none select-none"
                      >
                        {idx + 1}
                      </span>
                      <input
                        type="text"
                        value={step.name}
                        onChange={(e) => {
                          const updated = [...formData.statusJourney];
                          updated[idx] = { ...updated[idx], name: e.target.value.toUpperCase() };
                          setFormData({ ...formData, statusJourney: updated });
                        }}
                        placeholder="NAMA STATUS..."
                        className="flex-1 min-w-0 bg-transparent text-xs font-bold uppercase tracking-wider outline-none text-slate-900 placeholder:text-slate-400"
                      />
                      {/* Kotak ceklis di ujungnya */}
                      <label className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white border border-slate-200 cursor-pointer hover:bg-slate-50 shrink-0 select-none">
                        <input
                          type="checkbox"
                          checked={step.completed}
                          onChange={(e) => {
                            const updated = [...formData.statusJourney];
                            updated[idx] = { ...updated[idx], completed: e.target.checked };
                            setFormData({ ...formData, statusJourney: updated });
                          }}
                          className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300 cursor-pointer accent-emerald-600"
                        />
                        <span className={`text-[10px] font-black uppercase ${step.completed ? 'text-emerald-700' : 'text-slate-400'}`}>
                          {step.completed ? 'Tercapai' : 'Belum'}
                        </span>
                      </label>
                      {/* Tombol hapus */}
                      <button
                        type="button"
                        onClick={() => {
                          const updated = formData.statusJourney.filter((_, i) => i !== idx);
                          setFormData({ ...formData, statusJourney: updated });
                        }}
                        title="Hapus status ini"
                        className="w-7 h-7 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        <i className="fa-solid fa-trash text-xs" />
                      </button>
                    </div>
                  ))}
                </div>

                {/* Input nama status & tombol tambah */}
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={newStatusInput}
                    onChange={(e) => setNewStatusInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (!newStatusInput.trim()) return;
                        const updated = [
                          ...formData.statusJourney,
                          { name: newStatusInput.trim().toUpperCase(), completed: false },
                        ];
                        setFormData({ ...formData, statusJourney: updated });
                        setNewStatusInput('');
                      }
                    }}
                    placeholder="Nama status baru (misal: DP LAPANGAN, JERSEY)..."
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newStatusInput.trim()) return;
                      const updated = [
                        ...formData.statusJourney,
                        { name: newStatusInput.trim().toUpperCase(), completed: false },
                      ];
                      setFormData({ ...formData, statusJourney: updated });
                      setNewStatusInput('');
                    }}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold uppercase tracking-wider shrink-0 cursor-pointer flex items-center gap-1.5 shadow-xs"
                  >
                    <i className="fa-solid fa-plus text-xs" /> Tambah Status
                  </button>
                </div>
                </>
                )}
              </div>

              {/* Catatan Pertandingan (Opsional) */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase text-slate-600 block">
                  Catatan Pertandingan (Opsional)
                </label>
                <textarea
                  value={formData.inviteNotes}
                  onChange={(e) => setFormData({ ...formData, inviteNotes: e.target.value })}
                  placeholder="Tulis catatan tambahan pertandingan / konfirmasi pemain (opsional)..."
                  rows={3}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 resize-none"
                />
              </div>

              <div className="pt-4 flex justify-end gap-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold uppercase hover:bg-slate-200 border border-slate-200"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={uploading}
                  className="px-6 py-2 rounded-xl white-blue-btn font-extrabold uppercase flex items-center gap-2 shadow cursor-pointer"
                >
                  <Save className="w-4 h-4 text-blue-600" /> Simpan Pertandingan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* WhatsApp Broadcast & Attendance Modal */}
      {broadcastMatchId && (
        <MatchWhatsAppInviteModal
          matchId={broadcastMatchId}
          onClose={() => setBroadcastMatchId(null)}
        />
      )}
    </div>
  );
}
