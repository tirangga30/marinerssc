'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Youtube,
  Plus,
  Edit,
  Trash2,
  Loader2,
  ExternalLink,
  X,
  Play,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { formatWibDate } from '@/lib/date';
import { extractYoutubeId, getYoutubeThumbnailUrl } from '@/lib/videoUtils';

interface VideoRecord {
  id: string;
  title: string;
  youtubeUrl: string;
  youtubeId: string | null;
  matchId: string | null;
  publishedAt: string;
}

interface MatchOption {
  id: string;
  opponentName: string;
  matchDate: string;
  competition: string;
  stage?: string | null;
  seasonName?: string;
  isHome: boolean;
  homeScore: number | null;
  awayScore: number | null;
  status: string;
}

function toDateInputWib(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  if (isNaN(d.getTime())) return '';
  const wib = new Date(d.getTime() + 7 * 60 * 60 * 1000);
  return wib.toISOString().slice(0, 10);
}

export default function AdminVideosPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [videos, setVideos] = useState<VideoRecord[]>([]);
  const [matches, setMatches] = useState<MatchOption[]>([]);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: '',
    publishedDate: toDateInputWib(),
    youtubeUrl: '',
    matchId: '',
  });

  const showToast = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 4000);
  };

  const fetchData = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/videos');
      if (res.status === 401) {
        router.push('/admin/login');
        return;
      }
      const data = await res.json();
      if (res.ok) {
        setVideos(Array.isArray(data.videos) ? data.videos : []);
        setMatches(Array.isArray(data.matches) ? data.matches : []);
      }
    } catch (err: any) {
      showToast('error', err.message || 'Gagal memuat video');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const openAddModal = () => {
    setEditingId(null);
    setForm({
      title: '',
      publishedDate: toDateInputWib(),
      youtubeUrl: '',
      matchId: '',
    });
    setShowModal(true);
  };

  const openEditModal = (v: VideoRecord) => {
    setEditingId(v.id);
    setForm({
      title: v.title,
      publishedDate: toDateInputWib(v.publishedAt),
      youtubeUrl: v.youtubeUrl,
      matchId: v.matchId || '',
    });
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || !form.youtubeUrl.trim()) {
      showToast('error', 'Judul dan Link YouTube wajib diisi');
      return;
    }

    setSaving(true);
    try {
      const pubIso = form.publishedDate
        ? new Date(`${form.publishedDate}T12:00:00+07:00`).toISOString()
        : new Date().toISOString();

      const res = await fetch('/api/admin/videos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingId,
          title: form.title.trim(),
          publishedAt: pubIso,
          youtubeUrl: form.youtubeUrl.trim(),
          matchId: form.matchId || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('error', data.error || 'Gagal menyimpan video');
        return;
      }
      setShowModal(false);
      showToast('success', editingId ? 'Video diperbarui!' : 'Video berhasil ditambahkan!');
      await fetchData();
    } catch (err: any) {
      showToast('error', err.message || 'Terjadi kesalahan');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (v: VideoRecord) => {
    if (!confirm(`Hapus video "${v.title}"?`)) return;
    try {
      const res = await fetch(`/api/admin/videos?id=${encodeURIComponent(v.id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const data = await res.json();
        showToast('error', data.error || 'Gagal menghapus video');
        return;
      }
      showToast('success', 'Video berhasil dihapus');
      await fetchData();
    } catch (err: any) {
      showToast('error', err.message || 'Terjadi kesalahan');
    }
  };

  const getMatchLabel = (matchId: string | null) => {
    if (!matchId) return null;
    const m = matches.find((item) => item.id === matchId);
    if (!m) return null;
    const d = formatWibDate(m.matchDate, { day: '2-digit', month: 'short', year: 'numeric' });
    const score = m.homeScore !== null && m.awayScore !== null ? ` (${m.homeScore}-${m.awayScore})` : '';
    return `${d} • vs ${m.opponentName}${score} [${m.competition}]`;
  };

  const previewYtId = extractYoutubeId(form.youtubeUrl);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-20">
      <div className="max-w-5xl mx-auto px-3 sm:px-6 py-5 sm:py-8 space-y-5">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <Link
              href="/admin/dashboard"
              className="inline-flex items-center gap-1.5 text-xs font-bold uppercase text-slate-500 hover:text-blue-600"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Dashboard
            </Link>
            <h1 className="text-xl sm:text-2xl font-black uppercase text-slate-900 flex items-center gap-2">
              <Youtube className="w-6 h-6 text-red-600" /> Kelola Video Pertandingan
            </h1>
            <p className="text-xs text-slate-500">
              Tambahkan link video YouTube untuk memunculkan tab <b>Video</b> di halaman detail pertandingan terkait.
            </p>
          </div>

          <button
            type="button"
            onClick={openAddModal}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-700 hover:to-rose-700 text-white text-xs font-extrabold uppercase flex items-center justify-center gap-1.5 shadow-md cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" /> Tambah Video
          </button>
        </div>

        {/* Notice */}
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

        {/* List */}
        {loading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 flex justify-center">
            <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
          </div>
        ) : videos.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-3 shadow-xs">
            <Youtube className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="text-sm font-bold text-slate-600">Belum ada video yang ditambahkan.</p>
            <button
              type="button"
              onClick={openAddModal}
              className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-bold uppercase cursor-pointer"
            >
              + Tambah Video Pertama
            </button>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100 overflow-hidden shadow-xs">
            {videos.map((v) => {
              const thumb = getYoutubeThumbnailUrl(v.youtubeUrl, v.youtubeId);
              const matchLabel = getMatchLabel(v.matchId);
              return (
                <div
                  key={v.id}
                  className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="flex items-center gap-3 sm:gap-4 min-w-0 flex-1">
                    <a
                      href={v.youtubeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="relative w-24 h-16 sm:w-28 sm:h-16 rounded-lg overflow-hidden bg-slate-900 shrink-0 group"
                    >
                      <img
                        src={thumb}
                        alt={v.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                      <div className="absolute inset-0 bg-black/25 flex items-center justify-center">
                        <span className="w-7 h-7 rounded-full bg-red-600/90 text-white flex items-center justify-center shadow">
                          <Play className="w-3.5 h-3.5 fill-white ml-0.5" />
                        </span>
                      </div>
                    </a>

                    <div className="min-w-0 flex-1 space-y-1">
                      <a
                        href={v.youtubeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs sm:text-sm font-bold text-slate-900 hover:text-red-600 line-clamp-2 inline-flex items-center gap-1"
                      >
                        {v.title}
                        <ExternalLink className="w-3 h-3 shrink-0 text-slate-400" />
                      </a>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                        <span>
                          {formatWibDate(v.publishedAt, {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </span>
                        {matchLabel && (
                          <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-bold">
                            {matchLabel}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditModal(v)}
                      className="px-2.5 py-1.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-600 hover:text-white border border-blue-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Edit className="w-3.5 h-3.5" /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(v)}
                      className="px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-600 hover:text-white border border-rose-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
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

      {/* Modal Form: HANYA Judul, Tanggal, Link YT, Pilihan Pertandingan */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white w-full max-w-md p-6 rounded-3xl border border-slate-200 shadow-2xl space-y-4 my-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-black uppercase text-slate-900 flex items-center gap-2">
                <Youtube className="w-5 h-5 text-red-600" />
                {editingId ? 'Edit Video' : 'Tambah Video Baru'}
              </h2>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              {/* 1. Judul */}
              <div>
                <label className="text-xs font-bold uppercase text-slate-700 block mb-1">
                  Judul *
                </label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="Contoh: Highlight Pertandingan vs ..."
                  className="w-full p-2.5 rounded-xl bg-white border border-slate-300 text-slate-900 font-bold text-sm outline-none focus:border-blue-500"
                />
              </div>

              {/* 2. Tanggal */}
              <div>
                <label className="text-xs font-bold uppercase text-slate-700 block mb-1">
                  Tanggal *
                </label>
                <input
                  type="date"
                  required
                  value={form.publishedDate}
                  onChange={(e) => setForm({ ...form, publishedDate: e.target.value })}
                  className="w-full p-2.5 rounded-xl bg-white border border-slate-300 text-slate-900 font-bold text-sm outline-none focus:border-blue-500"
                />
              </div>

              {/* 3. Link YT */}
              <div>
                <label className="text-xs font-bold uppercase text-slate-700 block mb-1">
                  Link YouTube *
                </label>
                <input
                  type="url"
                  required
                  value={form.youtubeUrl}
                  onChange={(e) => setForm({ ...form, youtubeUrl: e.target.value })}
                  placeholder="https://www.youtube.com/watch?v=... atau https://youtu.be/..."
                  className="w-full p-2.5 rounded-xl bg-white border border-slate-300 text-slate-900 text-sm outline-none focus:border-blue-500"
                />
                {previewYtId && (
                  <div className="mt-2 rounded-xl overflow-hidden border border-slate-200 aspect-video bg-slate-900 relative">
                    <img
                      src={`https://img.youtube.com/vi/${previewYtId}/hqdefault.jpg`}
                      alt="Preview YouTube"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 flex items-center justify-center bg-black/20">
                      <span className="w-10 h-10 rounded-full bg-red-600 text-white flex items-center justify-center shadow-lg">
                        <Play className="w-5 h-5 fill-white ml-0.5" />
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* 4. Pilihan Pertandingan */}
              <div>
                <label className="text-xs font-bold uppercase text-slate-700 block mb-1">
                  Pilihan Pertandingan
                </label>
                <select
                  value={form.matchId}
                  onChange={(e) => setForm({ ...form, matchId: e.target.value })}
                  className="w-full p-2.5 rounded-xl bg-white border border-slate-300 text-slate-900 font-bold text-sm outline-none focus:border-blue-500 cursor-pointer"
                >
                  <option value="">-- Tidak Ditautkan ke Pertandingan --</option>
                  {matches.map((m) => {
                    const d = formatWibDate(m.matchDate, {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                    });
                    const score =
                      m.homeScore !== null && m.awayScore !== null
                        ? ` (${m.homeScore}-${m.awayScore})`
                        : '';
                    return (
                      <option key={m.id} value={m.id}>
                        {d} • vs {m.opponentName}
                        {score} [{m.competition}]
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold uppercase cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold uppercase flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {editingId ? 'Simpan Perubahan' : 'Simpan Video'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
