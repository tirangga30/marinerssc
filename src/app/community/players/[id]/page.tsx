import React from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/db';
import { ArrowLeft, Shield, Sparkles } from 'lucide-react';
import { Oswald } from 'next/font/google';
import CommunityPlayerMatchHistory from '@/components/community/CommunityPlayerMatchHistory';
import ScrollReveal from '@/components/ScrollReveal';

const oswald = Oswald({ subsets: ['latin'], weight: ['400', '500', '600', '700'] });

/* FontAwesome soccer ball icon */
const BallIcon = ({ size = 16 }: { size?: number }) => (
  <i className="fa-regular fa-futbol text-amber-400 shrink-0 inline-block align-middle" style={{ fontSize: `${size}px` }} />
);

export const dynamic = 'force-dynamic';

function getPositionLabel(pos: string) {
  const p = pos?.toUpperCase();
  if (p === 'GK' || p === 'GOALKEEPER') return 'GOALKEEPER';
  if (p === 'DF' || p === 'DEFENDER') return 'DEFENDER';
  if (p === 'MF' || p === 'MIDFIELDER') return 'MIDFIELDER';
  if (p === 'FW' || p === 'FORWARD') return 'FORWARD';
  return p || 'MIDFIELDER';
}

function formatDisplayName(fullName: string): string {
  if (!fullName) return '';
  const parts = fullName.trim().split(/\s+/);
  if (parts.length <= 1) return fullName;
  if (parts.length === 2) {
    if (fullName.length > 20) return parts[0];
    return fullName;
  }
  const firstTwo = `${parts[0]} ${parts[1]}`;
  if (firstTwo.length > 18) {
    return parts[0];
  }
  return firstTwo;
}

export default async function CommunityPlayerProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const member = await prisma.member.findUnique({
    where: { id },
    include: {
      matchAttendances: {
        where: { status: 'CONFIRMED' },
        include: {
          funMatch: {
            include: { events: true },
          },
          footballMatch: true,
        },
        orderBy: { createdAt: 'desc' },
      },
      funMatchEvents: {
        include: { funMatch: true },
        orderBy: { minute: 'asc' },
      },
      player: {
        include: {
          events: true,
          assistedEvents: true,
          lineups: {
            include: {
              match: {
                include: {
                  events: true,
                },
              },
            },
          },
        },
      },
    },
  });

  if (!member) {
    notFound();
  }

  // Filter only matches that have ACTUALLY BEEN PLAYED / FINISHED
  const nowMs = Date.now();
  const playedAttendances = member.matchAttendances.filter((att) => {
    if (att.status !== 'CONFIRMED') return false;
    if (att.funMatch) {
      const fm = att.funMatch;
      if (fm.status === 'scheduled') {
        const matchStartMs = new Date(fm.matchDate).getTime();
        if (isNaN(matchStartMs) || nowMs < matchStartMs) {
          return false; // Belum bermain (future scheduled match)
        }
      }
      const isPlayed =
        fm.status === 'finished' ||
        fm.status === 'live' ||
        (fm.teamAScore !== null && fm.teamBScore !== null) ||
        nowMs >= new Date(fm.matchDate).getTime();
      return isPlayed && (att.assignedTeam === 'TEAM_A' || att.assignedTeam === 'TEAM_B');
    }
    if (att.footballMatch) {
      const m = att.footballMatch;
      if (m.status === 'scheduled') {
        const matchStartMs = new Date(m.matchDate).getTime();
        if (isNaN(matchStartMs) || nowMs < matchStartMs) {
          return false;
        }
      }
      return (
        m.status === 'finished' ||
        m.status === 'live' ||
        (m.homeScore !== null && m.awayScore !== null) ||
        nowMs >= new Date(m.matchDate).getTime()
      );
    }
    return false;
  });

  // Calculate dynamic stats (Fun Match only - Hanya yang sudah bermain)
  const funMatchesPlayed = playedAttendances.filter((a) => a.funMatchId).length;
  const funGoals = member.funMatchEvents.filter((e) => e.type === 'goal' || e.type === 'penalty').length;
  const funAssists = member.funMatchEvents.filter((e) => e.type === 'assist').length;
  const funYellowCards = member.funMatchEvents.filter((e) => e.type === 'yellow_card').length;
  const funRedCards = member.funMatchEvents.filter((e) => e.type === 'red_card' || e.type === 'second_yellow').length;

  const totalGoals = Math.max(member.goals || 0, funGoals);
  const totalAssists = Math.max(member.assists || 0, funAssists);
  const totalAppearances = Math.max(member.funAppearances || 0, funMatchesPlayed);
  const totalYellowCards = Math.max(member.yellowCards || 0, funYellowCards);
  const totalRedCards = Math.max(member.redCards || 0, funRedCards);

  const panelBg = { background: '#0d1628', border: '1px solid rgba(255,255,255,0.08)' };

  const specs = [
    { label: 'Asal Domisili', value: member.origin || 'Indonesia' },
    {
      label: 'Masa Aktif',
      value: member.isPermanent
        ? 'Permanen (Lifetime)'
        : member.expiresAt
        ? (() => {
            const diff = new Date(member.expiresAt).getTime() - Date.now();
            const dateStr = new Date(member.expiresAt).toLocaleDateString('id-ID', {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            });
            if (diff <= 0) return `Expired (s.d ${dateStr})`;
            const days = Math.floor(diff / (1000 * 60 * 60 * 24));
            return `${days} Hari Lagi (s.d ${dateStr})`;
          })()
        : 'Aktif',
    },
    {
      label: 'Tanggal Gabung',
      value: member.joinedAt
        ? new Date(member.joinedAt).toLocaleDateString('id-ID', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
          })
        : new Date(member.createdAt).toLocaleDateString('id-ID', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
          }),
    },
    { label: 'Status Akun', value: member.status === 'ACTIVE' ? 'Aktif' : 'Non-Aktif' },
  ];


  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-4 sm:space-y-6">



      {/* ═══════════════════════════════════════════════════ */}
      {/* PROFILE HEADER & STATS (IDENTIK DENGAN TIM UTAMA)   */}
      {/* ═══════════════════════════════════════════════════ */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 md:gap-6 items-start">
        
        {/* LEFT COLUMN: Player Photo Card (Aspect Ratio 4:5) */}
        <div className="md:col-span-5 lg:col-span-5">
          <ScrollReveal>
            <div className="rounded-2xl sm:rounded-3xl overflow-hidden border border-amber-400/20 shadow-2xl bg-gradient-to-b from-[#18130a] via-[#090b14] to-[#060b14] flex flex-col">
          {/* Top Photo Box (Aspect Ratio 4:5) */}
          <div className="group relative aspect-[4/5] w-full overflow-hidden flex flex-col justify-end">
            <img
              src={member.photoUrl || '/playertemplate.webp'}
              alt={member.fullName}
              className="absolute inset-0 w-full h-full object-cover object-top"
            />

            {/* Top-Right Tag: "MEMBER" (tanpa jenis member) */}
            <div className="absolute top-3.5 right-3.5 sm:top-4 sm:right-4 z-20">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400 text-slate-950 font-black text-[10px] sm:text-xs uppercase tracking-wider shadow-lg shadow-black/60 border border-amber-300">
                <Sparkles className="w-3 h-3 text-slate-950 fill-slate-950" />
                MEMBER
              </span>
            </div>
            
            {/* Compact Black Gradient Overlay at Bottom */}
            <div className="absolute inset-x-0 bottom-0 h-[45%] bg-gradient-to-t from-[#060b14] via-[#060b14]/70 to-transparent pointer-events-none" />

            {/* Bottom Info: Extra Large Number alongside Name & Position */}
            <div className="relative z-10 p-5 sm:p-8 md:p-6 flex items-center gap-4 sm:gap-6 md:gap-5">
              <span className="text-5xl sm:text-7xl md:text-7xl lg:text-8xl font-black font-mono text-amber-400 leading-none shrink-0 drop-shadow-[0_4px_16px_rgba(0,0,0,0.9)]">
                {member.jerseyNumber}
              </span>
              <div className="min-w-0 space-y-1 sm:space-y-1.5">
                <h1 className="text-2xl sm:text-4xl md:text-3xl lg:text-4xl font-black text-white uppercase leading-tight drop-shadow-lg tracking-tight">
                  {member.nickname || formatDisplayName(member.fullName)}
                </h1>
                <p className="text-xs sm:text-base md:text-sm text-amber-400 font-extrabold uppercase tracking-widest leading-none drop-shadow">
                  {getPositionLabel(member.position)}
                </p>
              </div>
            </div>
          </div>

          {/* MOBILE ONLY: Physical Specs integrated in same box */}
          <div className="block md:hidden p-4 bg-gradient-to-b from-[#060b14] via-[#15120a]/80 to-[#0a1526]">
            <div className="grid grid-cols-2 gap-2.5">
              {specs.map((item) => (
                <div key={item.label} className="rounded-xl p-3 bg-slate-900/80 border border-slate-800/80 shadow-inner">
                  <span className="block text-[9px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                    {item.label}
                  </span>
                  <span className="text-xs font-extrabold text-white">{item.value}</span>
                </div>
              ))}
            </div>
          </div>
            </div>
          </ScrollReveal>
        </div>

        {/* RIGHT COLUMN (DESKTOP): Biodata & Akumulasi Musim Ini */}
        <div className="md:col-span-7 lg:col-span-7 space-y-4 md:space-y-6">
          
          {/* DESKTOP ONLY: Physical Specs / Biodata Panel */}
          <ScrollReveal delay={80}>
            <div className="hidden md:block rounded-3xl p-6 border border-amber-400/20 shadow-2xl bg-gradient-to-b from-[#18130a] via-[#090b14] to-[#060b14] space-y-4">
              <div className="flex items-center gap-2 border-b border-amber-400/20 pb-3">
                <Shield className="w-5 h-5 text-amber-400" />
                <h2 className="text-base font-black text-white uppercase tracking-wider">Biodata Member</h2>
              </div>
              <div className="grid grid-cols-2 gap-4">
                {specs.map((item) => (
                  <div key={item.label} className="rounded-xl p-4 bg-slate-900/80 border border-slate-800/80 shadow-inner">
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                      {item.label}
                    </span>
                    <span className="text-base font-extrabold text-white">{item.value}</span>
                  </div>
                ))}
              </div>
            </div>
          </ScrollReveal>

          {/* STATS PANEL (Single Combined Wide Box - Clean & Uniform) */}
          <ScrollReveal delay={160}>
            <div className="grid grid-cols-5 divide-x divide-slate-800/80 bg-gradient-to-b from-[#18130a] via-[#090b14] to-[#060b14] rounded-2xl sm:rounded-3xl border border-amber-400/20 shadow-2xl overflow-hidden py-4 sm:py-5">
              {[
                { label: 'MAIN', value: totalAppearances },
                { label: 'GOL', value: totalGoals },
                { label: 'ASSIST', value: totalAssists },
                { label: 'KUNING', value: totalYellowCards },
                { label: 'MERAH', value: totalRedCards },
              ].map((s) => (
                <div key={s.label} className="flex flex-col items-center justify-center px-1 sm:px-3 text-center">
                  <span className="text-2xl sm:text-4xl font-black font-mono text-white tracking-tight">
                    {s.value}
                  </span>
                  <span className="text-[9px] sm:text-[11px] font-extrabold uppercase tracking-widest text-slate-400 mt-1">
                    {s.label}
                  </span>
                </div>
              ))}
            </div>
          </ScrollReveal>

        </div>

      </div>

      {/* ═══════════════════════════════════════════════════ */}
      {/* LAST MATCHES (IDENTIK 100% DENGAN TIM UTAMA)        */}
      {/* ═══════════════════════════════════════════════════ */}
      <ScrollReveal delay={80}>
        <CommunityPlayerMatchHistory
          attendances={playedAttendances}
          member={member}
        />
      </ScrollReveal>

    </div>
  );
}
