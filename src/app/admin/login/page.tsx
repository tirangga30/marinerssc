'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Lock, Mail, AlertCircle, ArrowRight } from 'lucide-react';
import { useSystemSetting } from '@/context/SystemSettingContext';

function formatCountdown(secs: number): string {
  const s = Math.max(0, secs);
  if (s < 60) return `${s} detik`;
  if (s < 3600) {
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return rem > 0 ? `${m} menit ${rem} detik` : `${m} menit`;
  }
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return m > 0 ? `${h} jam ${m} menit` : `${h} jam`;
}

export default function AdminLoginPage() {
  const router = useRouter();
  const { teamName, teamLogo, loginWallpaper } = useSystemSetting();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [lockoutSeconds, setLockoutSeconds] = useState(0);

  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const prevHtmlOverflow = html.style.overflow;
    const prevBodyOverflow = body.style.overflow;
    const prevHtmlOverscroll = html.style.overscrollBehavior;
    const prevBodyOverscroll = body.style.overscrollBehavior;

    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';
    html.style.overscrollBehavior = 'none';
    body.style.overscrollBehavior = 'none';

    return () => {
      html.style.overflow = prevHtmlOverflow;
      body.style.overflow = prevBodyOverflow;
      html.style.overscrollBehavior = prevHtmlOverscroll;
      body.style.overscrollBehavior = prevBodyOverscroll;
    };
  }, []);

  useEffect(() => {
    if (lockoutSeconds <= 0) return;
    const timer = setInterval(() => {
      setLockoutSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [lockoutSeconds]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockoutSeconds > 0) return;
    setError('');
    setLoading(true);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json();

      if (!res.ok) {
        if (typeof data.retryAfterSeconds === 'number' && data.retryAfterSeconds > 0) {
          setLockoutSeconds(Math.ceil(data.retryAfterSeconds));
        }
        setError(data.error || 'Gagal masuk ke portal admin');
      } else {
        setLockoutSeconds(0);
        router.push('/admin/dashboard');
        router.refresh();
      }
    } catch {
      setError('Terjadi kesalahan jaringan');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative h-full w-full flex items-center justify-center px-4 py-3 overflow-hidden overscroll-none">

      {/* Frosted Glass Login Card (Fit Selayar Tanpa Scroll/Geser) */}
      <div className="relative z-10 w-full max-w-md max-h-full flex flex-col justify-center">

        <div
          className="rounded-3xl border border-white/20 shadow-2xl shadow-black/80 overflow-hidden backdrop-blur-2xl"
          style={{
            background: 'linear-gradient(135deg, rgba(15, 23, 42, 0.45) 0%, rgba(10, 18, 35, 0.55) 100%)',
            boxShadow: '0 20px 50px rgba(0, 0, 0, 0.6), 0 0 30px rgba(56, 189, 248, 0.1)',
          }}
        >
          {/* Card Header */}
          <div className="px-6 pt-5 pb-4 sm:px-8 sm:pt-7 sm:pb-5 text-center border-b border-white/10">
            <div className="flex justify-center mb-2.5 sm:mb-3.5">
              <img
                src={teamLogo || "/defaultteam.webp"}
                alt={teamName || "TEAM"}
                className="h-12 sm:h-15 w-auto object-contain drop-shadow-2xl"
              />
            </div>
            <h1 className="text-xl sm:text-2xl font-black uppercase tracking-wide text-white drop-shadow-md">
              Portal <span className="text-sky-400">Admin</span>
            </h1>
            <p className="text-[11px] sm:text-xs text-slate-300 mt-0.5 font-medium drop-shadow-sm">{teamName || "TEAM"} — Akses Pengelola Klub</p>
          </div>

          {/* Card Body */}
          <div className="px-6 py-5 sm:px-8 sm:py-6 space-y-4">

            {(error || lockoutSeconds > 0) && (
              <div className="p-3 rounded-xl bg-red-500/20 border border-red-500/40 text-red-200 text-xs font-semibold flex items-center gap-2 backdrop-blur-md">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
                <span>
                  {lockoutSeconds > 0
                    ? `Terlalu banyak percobaan salah. Silakan tunggu ${formatCountdown(lockoutSeconds)} lagi.`
                    : error}
                </span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {/* Email field */}
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-widest text-slate-300 drop-shadow-xs">Email</label>
                <div className="relative group">
                  <Mail className="w-4 h-4 text-slate-400 group-focus-within:text-sky-400 absolute left-3.5 top-1/2 -translate-y-1/2 transition-colors" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    className="w-full pl-10 pr-4 py-2.5 sm:py-3 rounded-xl bg-slate-950/40 border border-white/15 focus:border-sky-400 focus:bg-slate-950/60 text-base sm:text-sm text-white placeholder-slate-400 outline-hidden transition-all backdrop-blur-xs"
                    placeholder="email@marinersfc.com"
                  />
                </div>
              </div>

              {/* Password field */}
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-widest text-slate-300 drop-shadow-xs">Kata Sandi</label>
                <div className="relative group">
                  <Lock className="w-4 h-4 text-slate-400 group-focus-within:text-sky-400 absolute left-3.5 top-1/2 -translate-y-1/2 transition-colors" />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    className="w-full pl-10 pr-4 py-2.5 sm:py-3 rounded-xl bg-slate-950/40 border border-white/15 focus:border-sky-400 focus:bg-slate-950/60 text-base sm:text-sm text-white placeholder-slate-400 outline-hidden transition-all backdrop-blur-xs"
                    placeholder="••••••••••••"
                  />
                </div>
              </div>

              {/* Submit button */}
              <button
                type="submit"
                disabled={loading || lockoutSeconds > 0}
                className="w-full py-3 mt-1.5 rounded-xl font-extrabold uppercase tracking-widest text-xs transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer active:scale-[0.98]"
                style={{
                  background: loading
                    ? 'rgba(59,130,246,0.4)'
                    : 'linear-gradient(135deg, #38bdf8 0%, #1d4ed8 100%)',
                  boxShadow: loading ? 'none' : '0 4px 24px rgba(56, 189, 248, 0.4)',
                  color: '#fff',
                }}
              >
                {loading ? (
                  <>
                    <span className="inline-block w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    Memverifikasi...
                  </>
                ) : (
                  <>
                    Masuk Dashboard
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          </div>
        </div>

        {/* Footer note */}
        <p className="text-center text-[10px] sm:text-[11px] text-slate-300/80 mt-3 sm:mt-4 font-medium drop-shadow-sm shrink-0">
          © {new Date().getFullYear()} {teamName || "TEAM"} · Akses terbatas untuk pengelola resmi klub
        </p>
      </div>
    </div>
  );
}
