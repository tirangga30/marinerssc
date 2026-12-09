'use client';

import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { WIB_TIMEZONE } from '@/lib/date';
import {
  PlayerPerformanceResult,
} from '@/lib/performancePoints';

interface PlayerPerformanceExpModalProps {
  playerName: string;
  seasonName: string;
  performance: PlayerPerformanceResult;
}

export default function PlayerPerformanceExpModal({
  playerName,
  seasonName,
  performance,
}: PlayerPerformanceExpModalProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const { totalPoints, isIndiscipline, status, badgeColor, activities } = performance;
  const recentActivities = activities || [];

  const displaySeason =
    seasonName === 'SEMUA' || seasonName === 'all'
      ? 'Semua Musim'
      : `Musim ${seasonName}`;

  const formatPoints = (pts: number) => {
    if (pts > 0) return `+${pts}`;
    return `${pts}`;
  };

  const scoreTextClass =
    badgeColor.level === 'normal'
      ? 'text-emerald-600'
      : badgeColor.level === 'yellow'
      ? 'text-amber-500'
      : badgeColor.level === 'orange'
      ? 'text-orange-600'
      : 'text-rose-600';

  const formatDate = (d: Date | string) => {
    try {
      const date = new Date(d);
      if (isNaN(date.getTime())) return '';
      return date.toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: WIB_TIMEZONE,
      });
    } catch {
      return '';
    }
  };

  return (
    <>
      {/* ── Kredit Skor Circular Badge Trigger (transparan efek kaca, tanpa outline) ── */}
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        title="Klik untuk melihat rincian Kredit Skor dan kedisiplinan"
        className={`kredit-glass-badge w-11 h-11 sm:w-13 sm:h-13 rounded-full ${badgeColor.bg} flex flex-col items-center justify-center transition-transform hover:scale-105 active:scale-95 cursor-pointer select-none`}
      >
        <span className="text-[7.5px] sm:text-[8.5px] font-black uppercase tracking-wider text-white/95 leading-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)]">
          KREDIT
        </span>
        <span className="text-xs sm:text-sm font-black font-mono text-white leading-none mt-0.5 drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)]">
          {totalPoints}
        </span>
      </button>

      {/* ── Blur Backdrop Modal Dialog (Portaled to document.body) ── */}
      {isOpen && mounted && createPortal(
        <div
          onClick={() => setIsOpen(false)}
          className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-950/60 backdrop-blur-md animate-in fade-in duration-200"
        >
          {/* Light Frosted Glass Dialog Box ("box tetap terang, latar buram") */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white/85 backdrop-blur-2xl rounded-2xl sm:rounded-3xl border border-white/80 shadow-[0_25px_60px_rgba(0,0,0,0.35)] p-4 sm:p-6 max-h-[88vh] flex flex-col space-y-4 text-slate-900 animate-in zoom-in-95 duration-150"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-200/80 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm sm:text-base font-black uppercase text-slate-900 tracking-wide">
                    Kredit Skor & Kedisiplinan
                  </h3>
                  {isIndiscipline && (
                    <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[10px] font-black uppercase border border-rose-300">
                      INDISCIPLINE
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 font-medium">
                  {playerName} • {displaySeason}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1.5 rounded-xl bg-slate-100 text-slate-500 hover:text-slate-900 hover:bg-slate-200 transition-colors cursor-pointer border border-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Kredit Skor Summary (Tanpa Box) */}
            <div className="flex items-center justify-between px-0.5 pt-1">
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-400 tracking-wider block">
                  Kredit Skor Saat Ini
                </span>
                <div className="flex items-baseline gap-1.5 mt-0.5">
                  <span className={`text-3xl sm:text-4xl font-black font-mono leading-none ${scoreTextClass}`}>
                    {totalPoints}
                  </span>
                  <span className="text-xs sm:text-sm font-black font-mono text-slate-400">/ 100</span>
                </div>
                <span className="text-[10px] text-slate-500 font-medium block mt-1.5">
                  {recentActivities.length > 0 ? (
                    <>
                      Kredit Awal: <strong className="text-slate-700">100</strong> • Pengurangan:{' '}
                      <strong className="text-rose-600">{performance.disciplinePoints || 0}</strong> • Pemulihan:{' '}
                      <strong className="text-emerald-600">{formatPoints(performance.matchPoints || 0)}</strong>
                    </>
                  ) : (
                    'Kredit skor penuh — tidak ada catatan pengurangan.'
                  )}
                </span>
              </div>

              <div className="text-right self-start sm:self-center">
                <span className="text-[10px] font-bold uppercase text-slate-400 tracking-wider block">
                  Status Skuad
                </span>
                <span
                  className={`text-xs font-black uppercase px-2.5 py-1 rounded-lg inline-block mt-1 border ${
                    status?.toUpperCase() === 'INACTIVE' || isIndiscipline
                      ? 'bg-rose-50 text-rose-700 border-rose-300'
                      : status?.toUpperCase() === 'LOAN'
                      ? 'bg-amber-50 text-amber-700 border-amber-300'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-300'
                  }`}
                >
                  {status}
                </span>
              </div>
            </div>

            {/* Info Legend Note & Aturan Kredit Skor */}
            <div className="text-[10px] text-slate-500 space-y-1 px-0.5 pb-1 border-b border-slate-100">
              <div>
                <strong className="text-slate-700">Pemulihan (menuju 100):</strong> Gol (+5), Assist (+3), Tampil (+1), Tampil Tanpa Konfirmasi (0)
              </div>
              <div>
                <strong className="text-slate-700">Pelanggaran:</strong> Kartu Kuning (-1), Kartu Merah (-3), Mengabaikan Invite (-3), Batal &lt;1 Jam (-1), Konfirmasi ikut namun tidak hadir (-4), Menolak (0)
              </div>
              <div className="pt-1.5 border-t border-slate-100 space-y-0.5">
                <p className="text-rose-600 font-bold">
                  Jika Kredit Skor turun hingga 70 atau di bawahnya (berkurang 30 poin), maka otomatis akan keluar squad.
                </p>
                <p className="text-slate-500 font-medium text-[9.5px]">
                  Konfirmasi admin jika mau absen dalam waktu lama.
                </p>
              </div>
            </div>

            {/* Activity History List */}
            <div className="flex-1 overflow-y-auto space-y-2 pr-1 min-h-[160px] max-h-[380px]">
              {recentActivities.length === 0 ? (
                <div className="py-12 text-center text-slate-400 text-xs font-semibold">
                  Kredit skor penuh (100). Tidak ada catatan pengurangan atau pemulihan untuk {displaySeason}.
                </div>
              ) : (
                <>
                  {recentActivities.map((act) => {
                    const isPositive = act.points > 0;
                    const isNegative = act.points < 0;
                    const dateStr = formatDate(act.matchDate);

                    return (
                      <div
                        key={act.id}
                        className="p-3 rounded-2xl bg-white/90 hover:bg-white border border-slate-200/80 flex items-start justify-between gap-3 shadow-xs transition-colors"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-bold text-slate-900">
                              {act.title}
                            </span>
                            {act.minute && (
                              <span className="text-[10px] font-mono text-blue-600 font-bold">
                                {act.minute}&apos;
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-600 font-medium">
                            {act.reason}
                          </p>
                          <p className="text-[10px] text-slate-400 font-medium">
                            vs {act.opponentName}{act.stage ? ` (${act.stage})` : ''} {dateStr ? `• ${dateStr}` : ''}
                            {act.scoreBefore !== undefined && act.scoreAfter !== undefined
                              ? ` • Skor: ${act.scoreBefore} → ${act.scoreAfter}`
                              : ''}
                          </p>
                        </div>

                        <div className="shrink-0 self-center">
                          <span
                            className={`px-2.5 py-1 rounded-lg text-xs font-black font-mono border ${
                              isPositive
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                                : isNegative
                                ? 'bg-rose-50 text-rose-700 border-rose-300'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {formatPoints(act.points)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                  {recentActivities.length > 0 && (
                    <div className="pt-1 text-center text-[10px] text-slate-400 font-medium">
                      Menampilkan {recentActivities.length} riwayat perubahan kredit skor musim ini
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
