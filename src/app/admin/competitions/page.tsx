'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Trophy,
  Plus,
  ArrowLeft,
  Check,
  Edit,
  Trash2,
  Calendar,
  Layers,
  Loader2,
  AlertCircle,
  X,
  Filter,
  Upload,
} from 'lucide-react';
import { getClientAdminSeason } from '@/lib/adminSeason';

interface Season {
  id: string;
  name: string;
  year: number;
  isCurrent: boolean;
}

interface Competition {
  id: string;
  name: string;
  slug: string;
  season: string;
  seasonId?: string | null;
  type: string;
  isPrimary: boolean;
  hubLogoUrl?: string | null;
  _count?: {
    matches: number;
  };
  seasonRef?: {
    id: string;
    name: string;
    year: number;
  };
}

export default function AdminCompetitionsPage() {
  const router = useRouter();
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedSeason, setSelectedSeason] = useState<string>('all');

  const [showModal, setShowModal] = useState(false);
  const [editingComp, setEditingComp] = useState<Competition | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [compForm, setCompForm] = useState({
    name: '',
    seasonName: '',
    seasonId: '',
    type: 'Turnamen',
    isPrimary: false,
    logoUrl: '',
  });

  const showNotification = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(null), 4000);
  };

  const fetchMeta = async () => {
    setLoading(true);
    try {
      const [resSeasons, resComps] = await Promise.all([
        fetch('/api/admin/seasons'),
        fetch('/api/admin/competitions'),
      ]);
      const [seasonsData, compsData] = await Promise.all([
        resSeasons.json(),
        resComps.json(),
      ]);

      if (Array.isArray(seasonsData)) {
        setSeasons(seasonsData);
        const activeGlobal = getClientAdminSeason();
        if (activeGlobal && seasonsData.some((s) => s.name === activeGlobal)) {
          setSelectedSeason(activeGlobal);
        } else if (seasonsData.length > 0) {
          const current = seasonsData.find((s) => s.isCurrent) || seasonsData[0];
          setSelectedSeason(current.name);
        }
      }

      if (Array.isArray(compsData)) {
        setCompetitions(compsData);
      }
    } catch (err) {
      console.error('Failed to load competitions data:', err);
      showNotification('error', 'Gagal memuat data kompetisi');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMeta();

    const handleSeasonChange = (e: any) => {
      if (e.detail?.season) {
        setSelectedSeason(e.detail.season);
      }
    };
    window.addEventListener('admin_season_changed', handleSeasonChange);
    return () => window.removeEventListener('admin_season_changed', handleSeasonChange);
  }, []);

  const openAddModal = () => {
    setEditingComp(null);
    const activeSeasonObj = seasons.find((s) => s.name === selectedSeason) || seasons[0];
    setCompForm({
      name: '',
      seasonName: activeSeasonObj ? activeSeasonObj.name : '2026',
      seasonId: activeSeasonObj ? activeSeasonObj.id : '',
      type: 'Turnamen',
      isPrimary: false,
      logoUrl: '',
    });
    setShowModal(true);
  };

  const openEditModal = (comp: Competition) => {
    setEditingComp(comp);
    setCompForm({
      name: comp.name,
      seasonName: comp.season || '',
      seasonId: comp.seasonId || '',
      type: comp.type || 'Turnamen',
      isPrimary: comp.isPrimary || false,
      logoUrl: comp.hubLogoUrl || '',
    });
    setShowModal(true);
  };

  const handleUploadCompLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('folder', 'team');
      const res = await fetch('/api/upload', { method: 'POST', body: fd });
      const data = await res.json();
      if (res.ok && data.url) {
        setCompForm((prev) => ({ ...prev, logoUrl: data.url }));
      } else {
        showNotification('error', data.error || 'Gagal mengunggah logo kompetisi');
      }
    } catch {
      showNotification('error', 'Terjadi kesalahan saat mengunggah logo');
    } finally {
      setUploadingLogo(false);
      e.target.value = '';
    }
  };

  const handleSaveComp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!compForm.name.trim()) {
      showNotification('error', 'Nama kompetisi harus diisi');
      return;
    }

    setSaving(true);
    try {
      const url = editingComp
        ? `/api/admin/competitions?id=${editingComp.id}`
        : '/api/admin/competitions';
      const method = editingComp ? 'PUT' : 'POST';

      const body = {
        id: editingComp ? editingComp.id : undefined,
        name: compForm.name.trim(),
        seasonName: compForm.seasonName,
        seasonId: compForm.seasonId || null,
        type: compForm.type,
        isPrimary: compForm.isPrimary,
        logoUrl: compForm.logoUrl || null,
      };

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal menyimpan kompetisi');

      showNotification('success', editingComp ? 'Kompetisi berhasil diperbarui' : 'Kompetisi baru berhasil dibuat');
      setShowModal(false);
      
      // Refresh competitions
      const resComps = await fetch('/api/admin/competitions');
      const compsData = await resComps.json();
      if (Array.isArray(compsData)) setCompetitions(compsData);
    } catch (err: any) {
      showNotification('error', err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteComp = async (comp: Competition) => {
    if (!confirm(`Hapus kompetisi "${comp.name}"?\n\nPerhatian: Pastikan tidak ada pertandingan penting yang bergantung pada kompetisi ini.`)) return;

    try {
      const res = await fetch(`/api/admin/competitions?id=${comp.id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal menghapus kompetisi');

      showNotification('success', `Kompetisi ${comp.name} berhasil dihapus`);
      const resComps = await fetch('/api/admin/competitions');
      const compsData = await resComps.json();
      if (Array.isArray(compsData)) setCompetitions(compsData);
    } catch (err: any) {
      showNotification('error', err.message);
    }
  };

  const filteredCompetitions = competitions.filter((c) => {
    if (selectedSeason === 'all') return true;
    return c.season === selectedSeason || c.seasonId === selectedSeason;
  });

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-6">
      {/* Toast Notification */}
      {feedback && (
        <div
          className={`fixed top-4 right-4 z-50 px-4 py-3 rounded-xl shadow-2xl flex items-center gap-2 border text-xs sm:text-sm font-bold backdrop-blur-md animate-fade-in ${
            feedback.type === 'success'
              ? 'bg-emerald-950/90 border-emerald-500/50 text-emerald-300'
              : 'bg-red-950/90 border-red-500/50 text-red-300'
          }`}
        >
          {feedback.type === 'success' ? <Check className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 bg-white sm:bg-white/92 sm:backdrop-blur-md p-3.5 sm:p-6 rounded-xl sm:rounded-2xl border border-slate-200 sm:border-sky-400/30 sm:shadow-sm">
        <div className="space-y-1">
          <Link
            href="/admin/dashboard"
            className="inline-flex items-center gap-1.5 text-xs font-semibold sm:font-bold text-slate-500 sm:text-slate-600 hover:text-blue-700 transition-colors mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Dashboard
          </Link>
          <div className="flex items-center gap-2.5">
            <div className="hidden sm:flex w-9 h-9 rounded-xl blue-gradient-bg text-white items-center justify-center shadow-lg border border-white/20">
              <Trophy className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <h1 className="text-lg sm:text-2xl font-bold sm:font-black sm:uppercase text-slate-900 tracking-tight">
                Kelola Kompetisi
              </h1>
              <p className="text-[11px] sm:text-xs text-slate-500 sm:text-slate-600">
                Daftar turnamen, liga resmi, dan friendly match per musim.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 self-start sm:self-auto">
          {/* Active Season Badge (controlled from Dashboard) */}
          <span className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-blue-700 text-xs font-bold uppercase font-mono flex items-center gap-1.5 shadow-sm">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            Musim {selectedSeason}
          </span>

          <button
            onClick={openAddModal}
            className="px-3 sm:px-4 py-2 rounded-xl blue-gradient-bg text-white font-extrabold uppercase text-[11px] sm:text-xs flex items-center gap-1.5 shadow-lg cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 text-white" /> Tambah Kompetisi
          </button>
        </div>
      </div>

      {/* Competitions Grid */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm sm:text-base font-black uppercase text-slate-900 flex items-center gap-2">
            <Layers className="w-4 h-4 text-blue-600" />
            Daftar Kompetisi {selectedSeason !== 'all' ? `Musim ${selectedSeason}` : ''} ({filteredCompetitions.length})
          </h2>
        </div>

        {loading ? (
          <div className="bg-white p-12 rounded-2xl border border-slate-200 flex items-center justify-center gap-2 text-slate-500 shadow-sm">
            <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
            <span className="text-xs font-bold">Memuat kompetisi...</span>
          </div>
        ) : filteredCompetitions.length === 0 ? (
          <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center space-y-3 shadow-sm">
            <Trophy className="w-10 h-10 text-slate-400 mx-auto" />
            <p className="text-sm font-bold text-slate-600">
              Belum ada kompetisi terdaftar {selectedSeason !== 'all' ? `untuk Musim ${selectedSeason}` : ''}.
            </p>
            <button
              onClick={openAddModal}
              className="px-4 py-2 rounded-xl blue-gradient-bg text-white font-bold text-xs uppercase"
            >
              + Buat Kompetisi Pertama
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredCompetitions.map((comp: any) => {
              const matchCount = (comp._count?.matches ?? 0) + (comp.externalMatchCount ?? 0);
              const isLeague = (comp.type || '').toLowerCase().includes('liga');
              const isTournament = (comp.type || '').toLowerCase().includes('turnamen');
              const typeBadgeColor = isTournament
                ? 'bg-amber-50 text-amber-800 border-amber-200'
                : isLeague
                ? 'bg-blue-50 text-blue-800 border-blue-200'
                : 'bg-emerald-50 text-emerald-800 border-emerald-200';

              return (
                <div
                  key={comp.id}
                  onClick={() => router.push(`/admin/competitions/${comp.id}`)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      router.push(`/admin/competitions/${comp.id}`);
                    }
                  }}
                  className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 hover:border-blue-500 hover:shadow-md shadow-sm transition-all flex flex-col justify-between space-y-4 cursor-pointer group"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center font-bold shrink-0 overflow-hidden p-1">
                          {comp.hubLogoUrl ? (
                            <img src={comp.hubLogoUrl} alt={comp.name} className="w-full h-full object-contain" />
                          ) : (
                            <Trophy className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-sm sm:text-base font-black uppercase text-slate-900 group-hover:text-blue-700 transition-colors tracking-wide truncate">
                            {comp.name}
                          </h3>
                          <span className="text-[10px] text-slate-500 font-mono">
                            Musim: <b className="text-slate-900">{comp.season || comp.seasonRef?.name || 'Semua Musim'}</b>
                          </span>
                        </div>
                      </div>

                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border shrink-0 ${typeBadgeColor}`}>
                        {isLeague ? 'Liga Reguler' : comp.type}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-xs text-slate-600 pt-1">
                      <span className="flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-blue-600" />
                        <span>{matchCount} Pertandingan</span>
                      </span>
                      <span className="text-[10px] font-bold text-blue-600 uppercase group-hover:underline">
                        Kelola Detail →
                      </span>
                    </div>
                  </div>

                  <div
                    className="flex items-center justify-end gap-1.5 pt-3 border-t border-slate-100"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openEditModal(comp);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-600 hover:text-white transition-colors text-xs font-bold flex items-center gap-1 cursor-pointer border border-blue-200"
                    >
                      <Edit className="w-3.5 h-3.5" /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteComp(comp);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-600 hover:text-white transition-colors text-xs font-bold flex items-center gap-1 cursor-pointer border border-rose-200"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Hapus
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal Add/Edit Competition */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md p-6 rounded-3xl border border-slate-200 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-black uppercase text-slate-900 flex items-center gap-2">
                <Trophy className="w-4 h-4 text-amber-500" />
                {editingComp ? 'Edit Kompetisi' : 'Tambah Kompetisi Baru'}
              </h2>
              <button
                onClick={() => setShowModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveComp} className="space-y-4">
              <div>
                <label className="text-xs font-bold uppercase text-slate-700 block mb-1.5">
                  Logo Kompetisi (Opsional)
                </label>
                <div className="flex items-center gap-3">
                  <div className="w-14 h-14 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden p-1.5 shrink-0">
                    {uploadingLogo ? (
                      <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
                    ) : compForm.logoUrl ? (
                      <img
                        src={compForm.logoUrl}
                        alt="Logo kompetisi"
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <Trophy className="w-6 h-6 text-slate-400" />
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-600 text-blue-700 hover:text-white border border-blue-200 text-xs font-bold uppercase cursor-pointer inline-flex items-center gap-1.5 transition-colors">
                      <Upload className="w-3.5 h-3.5" /> Upload Logo
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleUploadCompLogo}
                        className="hidden"
                      />
                    </label>
                    {compForm.logoUrl && (
                      <button
                        type="button"
                        onClick={() => setCompForm((prev) => ({ ...prev, logoUrl: '' }))}
                        className="px-2.5 py-1.5 rounded-xl bg-rose-50 text-rose-700 hover:bg-rose-600 hover:text-white border border-rose-200 text-xs font-bold uppercase cursor-pointer transition-colors"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold uppercase text-slate-700 block mb-1">
                  Nama Kompetisi *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: BANDUNG CUP, LIGA 3, FRIENDLY"
                  value={compForm.name}
                  onChange={(e) => setCompForm({ ...compForm, name: e.target.value })}
                  className="w-full p-2.5 rounded-xl bg-white border border-slate-300 text-slate-900 font-bold uppercase focus:border-blue-500 outline-none text-xs"
                />
              </div>

              <div>
                <label className="text-xs font-bold uppercase text-slate-700 block mb-1">
                  Jenis Kompetisi
                </label>
                <select
                  value={compForm.type}
                  onChange={(e) => setCompForm({ ...compForm, type: e.target.value })}
                  className="w-full p-2.5 rounded-xl bg-white border border-slate-300 text-slate-900 font-bold focus:border-blue-500 outline-none text-xs cursor-pointer"
                >
                  <option value="Turnamen">Turnamen (Bagan / Knockout)</option>
                  <option value="Liga">Liga Reguler (Klasemen FIFA)</option>
                  <option value="Friendly">Friendly Match (Persahabatan)</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-bold uppercase text-slate-700 block mb-1">
                  Musim Terkait
                </label>
                <select
                  value={compForm.seasonName}
                  onChange={(e) => {
                    const sName = e.target.value;
                    const sObj = seasons.find((s) => s.name === sName);
                    setCompForm({
                      ...compForm,
                      seasonName: sName,
                      seasonId: sObj?.id || '',
                    });
                  }}
                  className="w-full p-2.5 rounded-xl bg-white border border-slate-300 text-slate-900 font-bold focus:border-blue-500 outline-none text-xs cursor-pointer"
                >
                  {seasons.map((s) => (
                    <option key={s.id} value={s.name}>
                      Musim {s.name} {s.isCurrent ? '(Aktif)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="isPrimary"
                  checked={compForm.isPrimary}
                  onChange={(e) => setCompForm({ ...compForm, isPrimary: e.target.checked })}
                  className="rounded border-slate-300 text-blue-600 focus:ring-0 cursor-pointer"
                />
                <label htmlFor="isPrimary" className="text-xs font-bold text-slate-700 cursor-pointer">
                  Kompetisi Utama Musim Ini
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold uppercase hover:bg-slate-200 border border-slate-200 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl blue-gradient-bg text-white font-extrabold uppercase text-xs flex items-center gap-1.5 shadow-lg cursor-pointer"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {editingComp ? 'Simpan Perubahan' : 'Buat Kompetisi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
