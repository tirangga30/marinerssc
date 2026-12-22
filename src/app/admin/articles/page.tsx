'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Plus,
  Edit2,
  Trash2,
  X,
  Upload,
  Calendar,
  Layers,
  FileText,
  Loader2,
  Crop,
  RefreshCw,
  Eye,
  EyeOff,
} from 'lucide-react';
import ImageCropperModal from '@/components/ImageCropperModal';
import MatchMultiSelect from '@/components/admin/MatchMultiSelect';
import { parseMatchIds } from '@/lib/matchLinks';
import { WIB_TIMEZONE } from '@/lib/date';

interface Article {
  id: string;
  title: string;
  slug?: string;
  category: string;
  thumbnail: string;
  images?: string | null;
  content: string;
  publishedAt: string;
  isHidden?: boolean;
  matchId?: string | null;
}

interface MatchOption {
  id: string;
  opponentName: string;
  matchDate: string;
  competition: string;
  stage?: string | null;
  seasonName?: string | null;
  homeScore?: number | null;
  awayScore?: number | null;
  isHome?: boolean;
}

export default function AdminArticlesPage() {
  const [articles, setArticles] = useState<Article[]>([]);
  const [matches, setMatches] = useState<MatchOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingArticle, setEditingArticle] = useState<Article | null>(null);

  // 5 photo slots
  const [formData, setFormData] = useState({
    title: '',
    category: 'Kabar Tim',
    photos: ['', '', '', '', ''] as string[],
    content: '',
    publishedAt: '',
    matchIds: [] as string[],
  });

  // Cropper Modal state
  const [cropperOpen, setCropperOpen] = useState(false);
  const [cropperImageSrc, setCropperImageSrc] = useState<string | null>(null);
  const [cropperSlotIndex, setCropperSlotIndex] = useState<number | null>(null);
  const [uploadingIndex, setUploadingIndex] = useState<number | null>(null);

  const fileInputRefs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    fetchArticles();
    fetchMatches();
  }, []);

  const fetchMatches = async () => {
    try {
      const res = await fetch('/api/matches');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) setMatches(data);
      }
    } catch {
      console.error('Gagal mengambil daftar pertandingan');
    }
  };

  const formatMatchLabel = (m: MatchOption) => {
    const d = new Date(m.matchDate);
    const dateStr = !isNaN(d.getTime())
      ? d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: WIB_TIMEZONE })
      : '';
    const seasonTag = m.seasonName ? `[${m.seasonName}] ` : '';
    const stageStr = m.stage ? ` • ${m.stage}` : '';
    return `${seasonTag}vs ${m.opponentName}${stageStr}${dateStr ? ` (${dateStr})` : ''}`;
  };

  const fetchArticles = async () => {
    try {
      const res = await fetch('/api/articles');
      if (res.ok) {
        const data = await res.json();
        setArticles(data);
      }
    } catch {
      console.error('Gagal mengambil data artikel');
    } finally {
      setLoading(false);
    }
  };

  const getArticlePhotos = (art: Article): string[] => {
    if (art.images) {
      try {
        const parsed = JSON.parse(art.images);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch {}
    }
    if (art.thumbnail) {
      return art.thumbnail.split('|||').filter(Boolean);
    }
    return ['/LOGIN.webp'];
  };

  const getMainThumbnail = (thumbnail: string): string => {
    if (!thumbnail) return '/LOGIN.webp';
    return thumbnail.split('|||')[0] || '/LOGIN.webp';
  };

  const formatDateForInput = (dateStr: string) => {
    const d = new Date(dateStr);
    return isNaN(d.getTime()) ? new Date().toISOString().slice(0, 10) : d.toISOString().slice(0, 10);
  };

  const openAddModal = () => {
    setEditingArticle(null);
    setFormData({
      title: '',
      category: 'Kabar Tim',
      photos: ['', '', '', '', ''],
      content: '',
      publishedAt: new Date().toISOString().slice(0, 10),
      matchIds: [],
    });
    setShowModal(true);
  };

  const openEditModal = (art: Article) => {
    setEditingArticle(art);
    const existingPhotos = getArticlePhotos(art);
    const paddedPhotos = ['', '', '', '', ''];
    for (let i = 0; i < 5; i++) {
      paddedPhotos[i] = existingPhotos[i] || '';
    }

    setFormData({
      title: art.title,
      category: art.category,
      photos: paddedPhotos,
      content: art.content,
      publishedAt: formatDateForInput(art.publishedAt),
      matchIds: parseMatchIds(art.matchId),
    });
    setShowModal(true);
  };

  // Trigger file selection for slot
  const handleSelectFileForCrop = (index: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      if (event.target?.result) {
        setCropperImageSrc(event.target.result as string);
        setCropperSlotIndex(index);
        setCropperOpen(true);
      }
    };
    reader.readAsDataURL(file);

    // Reset input so re-selecting same file triggers change
    e.target.value = '';
  };

  // Re-crop an existing uploaded photo
  const handleOpenCropperForExisting = async (index: number) => {
    const existingUrl = formData.photos[index];
    if (!existingUrl) return;

    try {
      const res = await fetch(existingUrl);
      const blob = await res.blob();
      const reader = new FileReader();
      reader.onload = (event) => {
        if (event.target?.result) {
          setCropperImageSrc(event.target.result as string);
          setCropperSlotIndex(index);
          setCropperOpen(true);
        }
      };
      reader.readAsDataURL(blob);
    } catch {
      setCropperImageSrc(existingUrl);
      setCropperSlotIndex(index);
      setCropperOpen(true);
    }
  };

  // After crop is confirmed in modal -> Upload to /api/upload?folder=articles
  const handleCropComplete = async (croppedBlob: Blob) => {
    if (cropperSlotIndex === null) return;
    const targetIndex = cropperSlotIndex;

    setUploadingIndex(targetIndex);
    const body = new FormData();
    const articleSlug =
      editingArticle?.slug ||
      (formData.title
        ? formData.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
        : `article-${Date.now()}`);

    body.append('file', croppedBlob, `foto_${targetIndex + 1}.jpg`);
    body.append('folder', 'articles');
    body.append('articleSlug', articleSlug);
    body.append('slotIndex', targetIndex.toString());

    try {
      const res = await fetch('/api/upload', {
        method: 'POST',
        body,
      });

      const data = await res.json();
      if (res.ok && data.url) {
        setFormData((prev) => {
          const updated = [...prev.photos];
          updated[targetIndex] = data.url;
          return { ...prev, photos: updated };
        });
      } else {
        alert(data.error || 'Gagal mengunggah foto');
      }
    } catch {
      alert('Terjadi kesalahan saat mengunggah foto');
    } finally {
      setUploadingIndex(null);
      setCropperSlotIndex(null);
      setCropperImageSrc(null);
    }
  };

  const removePhotoSlot = (index: number) => {
    setFormData((prev) => {
      const updated = [...prev.photos];
      updated[index] = '';
      return { ...prev, photos: updated };
    });
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Yakin ingin menghapus artikel ini?')) return;
    try {
      await fetch(`/api/articles/${id}`, { method: 'DELETE' });
      fetchArticles();
    } catch {
      alert('Gagal menghapus artikel');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const url = editingArticle ? `/api/articles/${editingArticle.id}` : '/api/articles';
      const method = editingArticle ? 'PUT' : 'POST';

      const validPhotos = formData.photos.filter(Boolean);
      const payload = {
        title: formData.title,
        category: formData.category,
        thumbnail: validPhotos[0] || '/LOGIN.webp',
        images: validPhotos,
        content: formData.content,
        publishedAt: formData.publishedAt,
        matchIds: formData.matchIds,
      };

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const err = await res.json();
        alert(err.error || 'Gagal menyimpan artikel');
        return;
      }

      setShowModal(false);
      fetchArticles();
    } catch {
      alert('Terjadi kesalahan');
    }
  };

  // ── Toggle Hide / Unhide Article ──
  const [togglingHideId, setTogglingHideId] = useState<string | null>(null);

  const handleToggleHide = async (art: Article) => {
    const targetHide = !art.isHidden;
    const confirmMsg = targetHide
      ? `Sembunyikan artikel "${art.title}" dari publik?\nArtikel tidak akan tampil di halaman berita publik dan beranda.`
      : `Tampilkan kembali artikel "${art.title}" ke publik?`;

    if (!confirm(confirmMsg)) return;

    setTogglingHideId(art.id);
    try {
      const res = await fetch(`/api/articles/${art.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isHidden: targetHide }),
      });

      if (!res.ok) {
        const err = await res.json();
        alert(err.error || 'Gagal mengubah status artikel');
        return;
      }

      setArticles((prev) =>
        prev.map((a) => (a.id === art.id ? { ...a, isHidden: targetHide } : a))
      );
    } catch {
      alert('Terjadi kesalahan jaringan');
    } finally {
      setTogglingHideId(null);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-10 space-y-4 sm:space-y-8">
      
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2">
        <Link
          href="/admin/dashboard"
          className="inline-flex items-center gap-1.5 text-xs font-bold uppercase text-slate-600 hover:text-blue-700 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> <span className="hidden sm:inline">Dashboard Admin</span><span className="sm:hidden">Dashboard</span>
        </Link>
        <button
          onClick={openAddModal}
          className="px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl blue-gradient-bg text-white font-extrabold uppercase text-[11px] sm:text-xs flex items-center gap-1.5 shadow-lg cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5 text-white" /> Tulis Artikel
        </button>
      </div>

      <div className="bg-white p-3.5 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-sm space-y-4 sm:space-y-6">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 sm:pb-4">
          <h1 className="text-base sm:text-xl font-black uppercase text-slate-900">
            Manajemen Berita & Artikel ({articles.length})
          </h1>
        </div>

        {/* ── MOBILE ARTICLES CARDS (Block on mobile, hidden on tablet/desktop) ── */}
        <div className="block md:hidden space-y-2.5">
          {articles.length === 0 && !loading ? (
            <p className="text-xs text-slate-500 py-6 text-center">Belum ada artikel berita terdaftar.</p>
          ) : (
            articles.map((art) => {
              const photos = getArticlePhotos(art);
              const mainThumb = getMainThumbnail(art.thumbnail);

              return (
                <div
                  key={art.id}
                  className={`p-3 rounded-2xl bg-white border flex items-center gap-3 shadow-sm transition-all ${
                    art.isHidden ? 'border-amber-300 bg-amber-50/20' : 'border-slate-200'
                  }`}
                >
                  {/* Thumbnail 4:5 */}
                  <div className="relative w-12 aspect-[4/5] rounded-xl overflow-hidden bg-slate-100 border border-slate-200 shrink-0 shadow-xs">
                    <img src={mainThumb} alt={art.title} className="w-full h-full object-cover" />
                  </div>

                  {/* Info */}
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded-md text-[9px] font-extrabold uppercase bg-blue-50 text-blue-700 border border-blue-200">
                        {art.category}
                      </span>
                      {art.isHidden && (
                        <span className="px-2 py-0.5 rounded-md text-[9px] font-extrabold uppercase bg-amber-50 text-amber-700 border border-amber-300 flex items-center gap-1">
                          <EyeOff className="w-2.5 h-2.5" /> Tersembunyi
                        </span>
                      )}
                      <span className="text-[10px] text-slate-500">
                        {new Date(art.publishedAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', timeZone: WIB_TIMEZONE })}
                      </span>
                    </div>
                    <h3 className="text-xs font-bold text-slate-900 line-clamp-2 leading-snug">{art.title}</h3>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="text-[10px] text-slate-500 font-medium">{photos.length} Foto</p>
                      {parseMatchIds(art.matchId).map((mid) => {
                        const linked = matches.find((m) => m.id === mid);
                        return linked ? (
                          <span
                            key={mid}
                            className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 truncate max-w-[180px]"
                          >
                            Match: vs {linked.opponentName}
                          </span>
                        ) : null;
                      })}
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => handleToggleHide(art)}
                      disabled={togglingHideId === art.id}
                      className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                        art.isHidden
                          ? 'bg-amber-100 hover:bg-amber-200 text-amber-800 border border-amber-300'
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-600 border border-slate-200'
                      }`}
                      title={art.isHidden ? 'Tampilkan Artikel (Unhide)' : 'Sembunyikan Artikel (Hide)'}
                    >
                      {togglingHideId === art.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-600" />
                      ) : art.isHidden ? (
                        <EyeOff className="w-3.5 h-3.5 text-amber-700" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      onClick={() => openEditModal(art)}
                      className="p-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 transition-colors cursor-pointer"
                      title="Edit Artikel"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDelete(art.id)}
                      className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition-colors cursor-pointer"
                      title="Hapus Artikel"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* ── DESKTOP ARTICLES TABLE (Hidden on mobile) ── */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-800">
            <thead className="bg-slate-100 text-blue-700 font-bold uppercase tracking-wider border-b border-slate-200">
              <tr>
                <th className="p-3">Tanggal Terbit</th>
                <th className="p-3">Judul Artikel</th>
                <th className="p-3">Foto (Maks 5)</th>
                <th className="p-3">Kategori &amp; Status</th>
                <th className="p-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {articles.map((art) => {
                const photos = getArticlePhotos(art);
                const mainThumb = getMainThumbnail(art.thumbnail);

                return (
                  <tr
                    key={art.id}
                    className={`transition-colors ${
                      art.isHidden ? 'bg-amber-50/20 hover:bg-amber-50/40' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="p-3 font-bold text-slate-700">
                      {new Date(art.publishedAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: WIB_TIMEZONE })}
                    </td>
                    <td className="p-3 flex items-center gap-3">
                      <img src={mainThumb} alt={art.title} className="w-8 aspect-[4/5] rounded-lg object-cover border border-slate-200 shadow-xs" />
                      <div className="min-w-0">
                        <span className="font-bold text-slate-900 block">{art.title}</span>
                        {parseMatchIds(art.matchId).length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-0.5">
                            {parseMatchIds(art.matchId).map((mid) => {
                              const linked = matches.find((m) => m.id === mid);
                              return linked ? (
                                <span
                                  key={mid}
                                  className="inline-block px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200"
                                >
                                  Match: {formatMatchLabel(linked)}
                                </span>
                              ) : null;
                            })}
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="p-3">
                      <div className="flex items-center gap-1.5">
                        {photos.slice(0, 5).map((p, idx) => (
                          <img key={idx} src={p} alt={`p-${idx}`} className="w-6 h-7 rounded object-cover border border-slate-200 shadow-xs" />
                        ))}
                        <span className="text-[10px] text-slate-500 font-bold ml-1">
                          ({photos.length} Foto)
                        </span>
                      </div>
                    </td>
                    <td className="p-3">
                      <div className="flex items-center gap-1.5">
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase bg-blue-50 text-blue-700 border border-blue-200">
                          {art.category}
                        </span>
                        {art.isHidden && (
                          <span className="px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase bg-amber-50 text-amber-700 border border-amber-300 flex items-center gap-1">
                            <EyeOff className="w-3 h-3" /> Tersembunyi
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="p-3 text-right space-x-2">
                      <button
                        onClick={() => handleToggleHide(art)}
                        disabled={togglingHideId === art.id}
                        className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                          art.isHidden
                            ? 'bg-amber-100 hover:bg-amber-200 text-amber-800 border border-amber-300'
                            : 'bg-slate-100 hover:bg-slate-200 text-slate-600 border border-slate-200'
                        }`}
                        title={art.isHidden ? 'Tampilkan Artikel (Unhide)' : 'Sembunyikan Artikel (Hide)'}
                      >
                        {togglingHideId === art.id ? (
                          <Loader2 className="w-4 h-4 animate-spin text-amber-600" />
                        ) : art.isHidden ? (
                          <EyeOff className="w-4 h-4 text-amber-700" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                      <button
                        onClick={() => openEditModal(art)}
                        className="p-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 transition-colors cursor-pointer"
                        title="Edit Artikel"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(art.id)}
                        className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition-colors cursor-pointer"
                        title="Hapus Artikel"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
              {articles.length === 0 && !loading && (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-slate-500">
                    Belum ada artikel berita yang dibuat.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL FORM (ADD / EDIT) */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm overflow-y-auto">
          <div className="w-full max-w-3xl bg-white p-4 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200 space-y-4 sm:space-y-6 shadow-2xl my-4 sm:my-8 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 sm:pb-4">
              <h2 className="text-base sm:text-lg font-black uppercase text-slate-900 tracking-wide">
                {editingArticle ? 'Edit Berita / Artikel' : 'Tulis Berita / Artikel Baru'}
              </h2>
              <button
                onClick={() => setShowModal(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-5">
              <div className="space-y-1.5 sm:space-y-2">
                <label className="font-bold text-slate-700 uppercase text-xs flex items-center gap-2">
                  <FileText className="w-3.5 h-3.5 text-blue-600" /> Judul Berita
                </label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: Kemenangan Dramatis di Laga Pamungkas"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 text-slate-900 text-xs focus:outline-hidden focus:border-blue-500 transition-colors font-medium"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                <div className="space-y-1.5 sm:space-y-2">
                  <label className="font-bold text-slate-700 uppercase text-xs flex items-center gap-2">
                    <Layers className="w-3.5 h-3.5 text-blue-600" /> Kategori Berita
                  </label>
                  <select
                    value={formData.category}
                    onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 text-slate-900 text-xs focus:outline-hidden focus:border-blue-500 transition-colors font-medium cursor-pointer"
                  >
                    <option value="Kabar Tim">Kabar Tim</option>
                    <option value="Hasil Pertandingan">Hasil Pertandingan</option>
                    <option value="Wawancara">Wawancara</option>
                    <option value="Transfer">Transfer</option>
                    <option value="Akademi">Akademi</option>
                  </select>
                </div>

                <div className="space-y-1.5 sm:space-y-2">
                  <label className="font-bold text-slate-700 uppercase text-xs flex items-center gap-2">
                    <Calendar className="w-3.5 h-3.5 text-blue-600" /> Tanggal Terbit
                  </label>
                  <input
                    type="date"
                    required
                    value={formData.publishedAt}
                    onChange={(e) => setFormData({ ...formData, publishedAt: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 text-slate-900 text-xs focus:outline-hidden focus:border-blue-500 transition-colors font-medium"
                  />
                </div>
              </div>

              {/* Optional Multi-Match Link */}
              <div className="space-y-1.5 sm:space-y-2">
                <label className="font-bold text-slate-700 uppercase text-xs flex items-center gap-2">
                  <Layers className="w-3.5 h-3.5 text-blue-600" /> Tautkan ke Pertandingan (Bisa Pilih Lebih dari 1, Opsional)
                </label>
                <MatchMultiSelect
                  options={matches.map((m) => ({ id: m.id, label: formatMatchLabel(m) }))}
                  selectedIds={formData.matchIds}
                  onChange={(nextIds) => setFormData({ ...formData, matchIds: nextIds })}
                  placeholder="Cari lawan / musim / babak..."
                />
                <p className="text-[10px] text-slate-500">
                  Berita ini akan muncul di tab <strong>Berita</strong> pada semua halaman detail pertandingan yang dipilih.
                </p>
              </div>

              {/* 5 PHOTO SLOTS WITH INTEGRATED CROPPER */}
              <div className="space-y-3 p-3.5 sm:p-4 rounded-2xl bg-slate-50 border border-slate-200">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="font-bold text-slate-800 uppercase block text-xs">
                      Foto Berita (Maks 5 Foto - Rasio 4:5)
                    </label>
                    <span className="text-[10px] text-slate-500 font-normal">
                      Setiap foto dapat dipotong (crop 4:5) sebelum diunggah.
                    </span>
                  </div>
                  <span className="text-[10px] sm:text-[11px] px-2.5 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-blue-700 font-bold">
                    {formData.photos.filter(Boolean).length}/5
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2 sm:gap-3">
                  {[0, 1, 2, 3, 4].map((idx) => {
                    const photoUrl = formData.photos[idx];
                    return (
                      <div key={idx} className="space-y-1.5 flex flex-col">
                        {/* Photo Box */}
                        <div
                          onClick={() => {
                            if (!photoUrl && uploadingIndex === null) {
                              fileInputRefs.current[idx]?.click();
                            }
                          }}
                          className={`relative aspect-[4/5] rounded-xl overflow-hidden bg-white border ${
                            photoUrl ? 'border-blue-400 shadow-xs' : 'border-dashed border-slate-300 hover:border-blue-500 cursor-pointer'
                          } flex items-center justify-center transition-all group`}
                        >
                          {uploadingIndex === idx ? (
                            <div className="text-center p-2 space-y-1.5">
                              <Loader2 className="w-6 h-6 animate-spin mx-auto text-blue-600" />
                              <span className="text-[9px] text-blue-700 font-bold block">Mengunggah...</span>
                            </div>
                          ) : photoUrl ? (
                            <>
                              <img src={photoUrl} alt={`Foto ${idx + 1}`} className="w-full h-full object-cover" />
                              
                              {/* Hover quick overlay */}
                              <div className="absolute inset-0 bg-slate-900/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1.5 p-1">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenCropperForExisting(idx);
                                  }}
                                  className="p-1.5 rounded-lg bg-blue-600 text-white hover:bg-blue-500 transition-colors shadow cursor-pointer"
                                  title="Crop Ulang"
                                >
                                  <Crop className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    fileInputRefs.current[idx]?.click();
                                  }}
                                  className="p-1.5 rounded-lg bg-slate-700 text-white hover:bg-slate-600 transition-colors shadow cursor-pointer"
                                  title="Ganti Foto"
                                >
                                  <RefreshCw className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    removePhotoSlot(idx);
                                  }}
                                  className="p-1.5 rounded-lg bg-red-600 text-white hover:bg-red-500 transition-colors shadow cursor-pointer"
                                  title="Hapus"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>

                              {idx === 0 && (
                                <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-blue-600 text-white font-black text-[8px] uppercase tracking-wide pointer-events-none">
                                  Utama
                                </span>
                              )}
                            </>
                          ) : (
                            <div className="text-center p-2 space-y-1">
                              <Upload className="w-5 h-5 mx-auto text-slate-400 group-hover:text-blue-600 transition-colors" />
                              <span className="text-[10px] text-slate-600 font-bold block group-hover:text-blue-600 transition-colors">
                                {idx === 0 ? '+ Foto 1 (Utama)' : `+ Foto ${idx + 1}`}
                              </span>
                            </div>
                          )}
                        </div>

                        {/* Explicit Action Buttons Under Box */}
                        {photoUrl ? (
                          <div className="grid grid-cols-3 gap-1">
                            <button
                              type="button"
                              onClick={() => handleOpenCropperForExisting(idx)}
                              className="py-1 rounded bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 text-[9px] font-bold transition-colors cursor-pointer flex items-center justify-center gap-0.5 border border-slate-200"
                              title="Crop Ulang"
                            >
                              <Crop className="w-2.5 h-2.5" /> Crop
                            </button>
                            <button
                              type="button"
                              onClick={() => fileInputRefs.current[idx]?.click()}
                              className="py-1 rounded bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 text-[9px] font-bold transition-colors cursor-pointer flex items-center justify-center gap-0.5 border border-slate-200"
                              title="Ganti Foto"
                            >
                              <RefreshCw className="w-2.5 h-2.5" /> Ganti
                            </button>
                            <button
                              type="button"
                              onClick={() => removePhotoSlot(idx)}
                              className="py-1 rounded bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-700 text-[9px] font-bold transition-colors cursor-pointer flex items-center justify-center gap-0.5 border border-slate-200"
                              title="Hapus Foto"
                            >
                              <Trash2 className="w-2.5 h-2.5" /> Hapus
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => fileInputRefs.current[idx]?.click()}
                            disabled={uploadingIndex !== null}
                            className="w-full py-1 rounded bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 text-[10px] font-bold transition-colors cursor-pointer block text-center border border-slate-200"
                          >
                            Pilih Foto
                          </button>
                        )}

                        {/* Hidden input for this slot */}
                        <input
                          ref={(el) => {
                            fileInputRefs.current[idx] = el;
                          }}
                          type="file"
                          accept="image/*"
                          onChange={(e) => handleSelectFileForCrop(idx, e)}
                          disabled={uploadingIndex !== null}
                          className="hidden"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <label className="font-bold text-slate-700 uppercase text-xs">
                  Isi Konten Berita
                </label>
                <textarea
                  rows={8}
                  required
                  placeholder="Tuliskan isi berita lengkap di sini..."
                  value={formData.content}
                  onChange={(e) => setFormData({ ...formData, content: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-xl bg-white border border-slate-300 text-slate-900 text-xs focus:outline-hidden focus:border-blue-500 transition-colors leading-relaxed font-medium"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-colors cursor-pointer border border-slate-200"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={uploadingIndex !== null}
                  className="px-6 py-2.5 rounded-xl blue-gradient-bg text-white font-extrabold uppercase text-xs shadow-lg transition-transform active:scale-95 cursor-pointer disabled:opacity-50"
                >
                  {editingArticle ? 'Perbarui Artikel' : 'Terbitkan Artikel'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* IMAGE CROPPER MODAL */}
      <ImageCropperModal
        isOpen={cropperOpen}
        imageSrc={cropperImageSrc}
        aspectRatio={4 / 5}
        title={`Sesuaikan & Crop Foto ${cropperSlotIndex !== null ? cropperSlotIndex + 1 : ''} (Rasio 4:5)`}
        onCropComplete={handleCropComplete}
        onClose={() => {
          setCropperOpen(false);
          setCropperImageSrc(null);
          setCropperSlotIndex(null);
        }}
      />
    </div>
  );
}
