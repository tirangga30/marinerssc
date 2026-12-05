import React from 'react';
import Link from 'next/link';
import { prisma } from '@/lib/db';
import { formatWibDate, formatWibTime } from '@/lib/date';
import { unstable_cache } from 'next/cache';
import MatchTimer from '@/components/MatchTimer';
import { Calendar, Sparkles, MapPin, Clock, ArrowRight, Shield } from 'lucide-react';
import ScrollReveal from '@/components/ScrollReveal';

export const dynamic = 'force-dynamic';
export const revalidate = 60;

const getCachedFunMatches = unstable_cache(
  async () => {
    try {
      return await prisma.funMatch.findMany({
        include: {
          events: true,
        },
        orderBy: { matchDate: 'asc' },
      });
    } catch (e) {
      console.error('Error fetching fun matches:', e);
      return [];
    }
  },
  ['mariners-community-matches-cache'],
  { revalidate: 3600, tags: ['fun-matches'] }
);

function getDynamicFunMatchStatus(fm: any): 'scheduled' | 'live' | 'finished' {
  if (!fm) return 'scheduled';
  if (fm.status === 'finished') return 'finished';
  if (fm.teamAScore !== null && fm.teamBScore !== null && fm.teamAScore !== undefined && fm.teamBScore !== undefined) {
    return 'finished';
  }

  const now = new Date();
  const start = new Date(fm.matchDate);
  if (isNaN(start.getTime())) return 'scheduled';

  const durationMinutes = fm.duration || 60;
  const end = new Date(start.getTime() + durationMinutes * 60 * 1000);

  if (fm.status === 'live' || (now >= start && now < end)) {
    return 'live';
  }

  if (now >= end) {
    return 'finished';
  }

  return 'scheduled';
}

function FunMatchCard({ match }: { match: any }) {
  const compStatus = match.computedStatus || getDynamicFunMatchStatus(match);
  const isLive = compStatus === 'live';
  const isFinished = compStatus === 'finished';

  return (
    <Link
      href={`/community/matches/${match.id}`}
      className="block group glass-panel p-3 sm:p-8 rounded-xl sm:rounded-2xl border border-amber-400/30 hover:border-amber-400/60 shadow-2xl shadow-slate-950 hover:shadow-amber-500/10 transition-all duration-300 cursor-pointer"
    >
      {/* Top Bar Header */}
      <div className="flex items-center justify-between border-b border-slate-800 pb-2 sm:pb-4 mb-3 sm:mb-6">
        {isLive ? (
          <span className="px-2.5 py-0.5 rounded-full bg-red-600/30 text-red-400 border border-red-500/50 text-[10px] sm:text-xs font-black uppercase tracking-wider animate-pulse flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" /> LIVE FUN MATCH
          </span>
        ) : isFinished ? (
          <span className="text-[10px] sm:text-sm font-black uppercase tracking-widest px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-lg border bg-emerald-500/15 text-emerald-400 border-emerald-500/40">
            SELESAI
          </span>
        ) : (
          <span className="text-[10px] sm:text-sm font-black uppercase tracking-widest px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-lg border bg-amber-500/15 text-amber-300 border-amber-500/40">
            MENDATANG
          </span>
        )}

        <span className="flex items-center gap-1.5 sm:gap-2">
          <span className="text-[9px] sm:text-xs font-medium text-slate-400">
            {formatWibDate(match.matchDate, { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })}
          </span>
          <span className="text-[9px] sm:text-xs font-bold px-2 py-0.5 sm:py-1 rounded-full bg-amber-950/80 text-amber-300 border border-amber-400/30">
            Matchday {match.matchday || 1}
          </span>
        </span>
      </div>

      {/* Main Scoreboard Content */}
      <div className="grid grid-cols-3 gap-1 sm:gap-6 items-center text-center">

        {/* Team A */}
        <div className="flex flex-col sm:flex-row items-center justify-center sm:justify-end gap-1 sm:gap-4">
          <div className="order-2 sm:order-1 text-center sm:text-right">
            <h4 className="text-[10px] sm:text-xl font-black text-white uppercase group-hover:text-amber-200 transition-colors">
              {match.teamAName}
            </h4>
          </div>
          <div className="order-1 sm:order-2 w-8 h-8 sm:w-16 sm:h-16 rounded-2xl bg-blue-950/80 border border-sky-400/40 flex items-center justify-center text-sky-400 font-black text-sm sm:text-2xl shadow-lg">
            A
          </div>
        </div>

        {/* Score / VS */}
        <div className="space-y-0.5 sm:space-y-2">
          {match.teamAScore !== null && match.teamBScore !== null ? (
            <>
              <p className="text-[9px] sm:text-[11px] text-slate-400 font-medium uppercase">
                {isFinished ? 'FULL TIME' : isLive ? 'LIVE' : 'SKOR'}
              </p>
              <div className="text-xl sm:text-5xl font-black font-mono text-amber-400 tracking-widest">
                {match.teamAScore} : {match.teamBScore}
              </div>
            </>
          ) : (
            <>
              <p className="text-[9px] sm:text-[11px] text-slate-400 font-medium">
                {formatWibTime(match.matchDate)}
              </p>
              <div className="inline-block px-2.5 sm:px-5 py-0.5 sm:py-2 rounded-lg sm:rounded-xl bg-amber-600/30 text-amber-300 font-black text-xs sm:text-2xl border border-amber-400/50">
                VS
              </div>
            </>
          )}
          <p className="text-[8px] sm:text-[10px] text-slate-400 truncate max-w-xs mx-auto">{match.venue}</p>
        </div>

        {/* Team B */}
        <div className="flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-1 sm:gap-4">
          <div className="w-8 h-8 sm:w-16 sm:h-16 rounded-2xl bg-amber-950/80 border border-amber-400/40 flex items-center justify-center text-amber-400 font-black text-sm sm:text-2xl shadow-lg">
            B
          </div>
          <div className="text-center sm:text-left">
            <h4 className="text-[10px] sm:text-xl font-black text-white uppercase group-hover:text-amber-200 transition-colors">
              {match.teamBName}
            </h4>
          </div>
        </div>

      </div>

      {!isFinished && (
        <MatchTimer
          targetDate={match.matchDate}
          status={match.status}
          duration={match.duration || 60}
          isLiveEnabled={true}
        />
      )}
    </Link>
  );
}

export default async function CommunityMatchesPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>;
}) {
  const params = await searchParams;
  const filter = params.filter || 'all';

  const allMatches = await getCachedFunMatches();

  const matchesWithDay = allMatches.map((m, idx) => ({
    ...m,
    computedStatus: getDynamicFunMatchStatus(m),
    matchday: idx + 1,
  }));

  // Upcoming / Live: terdekat dulu (ASC)
  const upcomingMatches = matchesWithDay
    .filter((m) => m.computedStatus === 'scheduled' || m.computedStatus === 'live')
    .sort((a, b) => new Date(a.matchDate).getTime() - new Date(b.matchDate).getTime());

  // Finished: terbaru dulu (DESC)
  const finishedMatches = matchesWithDay
    .filter((m) => m.computedStatus === 'finished')
    .sort((a, b) => new Date(b.matchDate).getTime() - new Date(a.matchDate).getTime());

  const filteredMatches =
    filter === 'upcoming' ? upcomingMatches :
    filter === 'finished' ? finishedMatches : [];

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-6 sm:space-y-8">


      {/* Filter Tabs (Navbar Underline Style) */}
      <div className="flex items-center justify-start gap-4 sm:gap-6 border-b border-amber-400/30 overflow-x-auto no-scrollbar">
        <Link
          href="/community/matches?filter=all"
          className={`pb-2.5 sm:pb-3 text-xs sm:text-sm font-bold uppercase tracking-wider transition-all duration-200 border-b-2 shrink-0 ${
            filter === 'all'
              ? 'text-amber-400 border-amber-400 font-black'
              : 'text-slate-400 border-transparent hover:text-amber-300 hover:border-amber-400/50'
          }`}
        >
          Semua ({allMatches.length})
        </Link>
        <Link
          href="/community/matches?filter=upcoming"
          className={`pb-2.5 sm:pb-3 text-xs sm:text-sm font-bold uppercase tracking-wider transition-all duration-200 border-b-2 shrink-0 ${
            filter === 'upcoming'
              ? 'text-amber-400 border-amber-400 font-black'
              : 'text-slate-400 border-transparent hover:text-amber-300 hover:border-amber-400/50'
          }`}
        >
          Mendatang ({upcomingMatches.length})
        </Link>
        <Link
          href="/community/matches?filter=finished"
          className={`pb-2.5 sm:pb-3 text-xs sm:text-sm font-bold uppercase tracking-wider transition-all duration-200 border-b-2 shrink-0 ${
            filter === 'finished'
              ? 'text-amber-400 border-amber-400 font-black'
              : 'text-slate-400 border-transparent hover:text-amber-300 hover:border-amber-400/50'
          }`}
        >
          Selesai ({finishedMatches.length})
        </Link>
      </div>

      {/* Matches List */}
      {filter === 'all' ? (
        <div className="space-y-10">

          {/* ── Laga Mendatang ── */}
          {upcomingMatches.length > 0 && (
            <div>
              <ScrollReveal>
                <div className="flex items-center gap-2 mb-3">
                  <span className="w-1 h-5 rounded-full bg-amber-400 inline-block" />
                  <h2 className="text-xs sm:text-sm font-black uppercase tracking-widest text-white">Laga Mendatang</h2>
                  <span className="text-[10px] font-bold text-slate-500">({upcomingMatches.length})</span>
                </div>
              </ScrollReveal>
              <div className="space-y-2">
                {upcomingMatches.map((m, idx) => (
                  <ScrollReveal key={m.id} delay={idx < 3 ? idx * 60 : 0}>
                    <FunMatchCard match={m} />
                  </ScrollReveal>
                ))}
              </div>
            </div>
          )}

          {/* ── Riwayat Pertandingan ── */}
          {finishedMatches.length > 0 && (
            <div>
              <ScrollReveal>
                <div className="flex items-center gap-2 mb-3">
                  <span className="w-1 h-5 rounded-full bg-emerald-400 inline-block" />
                  <h2 className="text-xs sm:text-sm font-black uppercase tracking-widest text-white">Riwayat Pertandingan</h2>
                  <span className="text-[10px] font-bold text-slate-500">({finishedMatches.length})</span>
                </div>
              </ScrollReveal>
              <div className="space-y-2">
                {finishedMatches.map((m, idx) => (
                  <ScrollReveal key={m.id} delay={idx < 3 ? idx * 60 : 0}>
                    <FunMatchCard match={m} />
                  </ScrollReveal>
                ))}
              </div>
            </div>
          )}

        </div>
      ) : (
        <div className="space-y-2">
          {filteredMatches.length === 0 ? (
            <p className="text-center text-slate-500 text-sm py-12">Tidak ada pertandingan.</p>
          ) : (
            filteredMatches.map((m, idx) => (
              <ScrollReveal key={m.id} delay={idx < 3 ? idx * 60 : 0}>
                <FunMatchCard match={m} />
              </ScrollReveal>
            ))
          )}
        </div>
      )}

    </div>
  );
}
