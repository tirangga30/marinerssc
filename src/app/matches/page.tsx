import React from 'react';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/db';
import { unstable_cache } from 'next/cache';
import LiveScoreDisplay from '@/components/LiveScoreDisplay';
import { formatWibDate, formatWibTime } from '@/lib/date';
import { Calendar, Clock, MapPin, Trophy } from 'lucide-react';
import { ensureDbColumns } from '@/lib/dbMigrations';
import SeasonSubNav from '@/components/SeasonSubNav';
import ScrollReveal from '@/components/ScrollReveal';
import { getAllVenues, buildVenueMapsLookup } from '@/lib/venues';
import VenueLink from '@/components/VenueLink';
import CompetitionLink from '@/components/CompetitionLink';
import { getCompetitionLogosLookup, resolveCompetitionLogo } from '@/lib/competitionHub';
import {
  getAllManualMatchClocks,
  ManualMatchClock,
  computeManualClockSnapshot,
} from '@/lib/manualMatchClock';

export const dynamic = 'force-dynamic';
export const revalidate = 30;

const getCachedMatchesData = unstable_cache(
  async () => {
    try {
      await ensureDbColumns().catch(() => {});
      const [seasons, allMatchesRaw, systemSetting, rawVenues, competitionLogos, manualClocks] = await Promise.all([
        prisma.season.findMany({
          orderBy: { year: 'desc' },
          select: { id: true, name: true, year: true, isCurrent: true },
        }),
        prisma.footballMatch.findMany({
          include: {
            events: true,
            competitionRef: { select: { slug: true } },
          },
          orderBy: { matchDate: 'asc' },
        }),
        (prisma as any).systemSetting.findUnique({
          where: { id: 'default' },
        }).catch(() => null),
        getAllVenues().catch(() => []),
        getCompetitionLogosLookup().catch(() => ({} as Record<string, string>)),
        getAllManualMatchClocks().catch(() => ({} as Record<string, ManualMatchClock>)),
      ]);
      return { seasons, allMatchesRaw, systemSetting, venueMaps: buildVenueMapsLookup(rawVenues || []), competitionLogos, manualClocks };
    } catch (e) {
      console.warn('Database unreachable in getCachedMatchesData, fallback to empty arrays:', e);
      return { seasons: [], allMatchesRaw: [], systemSetting: null, venueMaps: {} as Record<string, string>, competitionLogos: {} as Record<string, string>, manualClocks: {} as Record<string, ManualMatchClock> };
    }
  },
  ['mariners-matches-page-cache'],
  { revalidate: 3600, tags: ['matches', 'seasons'] }
);

function getDynamicMatchStatus(m: any, manualClock?: ManualMatchClock | null): 'scheduled' | 'live' | 'finished' | 'score_pending' {
  if (!m) return 'scheduled';

  const hasScore = m.homeScore !== null && m.awayScore !== null && m.homeScore !== undefined && m.awayScore !== undefined;
  const hasFulltime = Array.isArray(m.events) && m.events.some((e: any) => e.type === 'fulltime');
  const isExplicitlyFinished = m.status === 'finished' || hasFulltime;

  if (manualClock && manualClock.mode === 'manual') {
    const snap = computeManualClockSnapshot(manualClock);
    if (isExplicitlyFinished || snap.effectiveStatus === 'finished') {
      return hasScore ? 'finished' : 'score_pending';
    }
    return snap.effectiveStatus;
  }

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

function MatchCard({
  match,
  teamName = 'TEAM',
  teamLogo = '/defaultteam.webp',
  matchCardBg = '/stadium.webp',
  venueMaps = {},
}: {
  match: any;
  teamName?: string;
  teamLogo?: string;
  matchCardBg?: string;
  venueMaps?: Record<string, string>;
}) {
  const status = getDynamicMatchStatus(match, match.manualClock);
  const our = match.isHome ? (match.homeScore ?? 0) : (match.awayScore ?? 0);
  const their = match.isHome ? (match.awayScore ?? 0) : (match.homeScore ?? 0);
  const result = status === 'finished' && match.homeScore !== null && match.awayScore !== null
    ? (our > their ? 'WIN' : our < their ? 'LOSE' : 'DRAW')
    : null;
  const resultColor = result === 'WIN' ? '#16a34a' : result === 'LOSE' ? '#dc2626' : '#d97706';
  const resultBg = result === 'WIN' ? 'rgba(22,163,74,0.1)' : result === 'LOSE' ? 'rgba(220,38,38,0.1)' : 'rgba(217,119,6,0.1)';
  const isFriendly = (match.competition || 'FRIENDLY').toUpperCase() === 'FRIENDLY';
  const stageLabel = match.stage || (isFriendly ? `Matchday ${match.matchday || 1}` : null);

  return (
    <Link
      href={`/matches/${match.id}`}
      className="relative block group overflow-hidden p-3 sm:p-8 rounded-xl sm:rounded-2xl border border-slate-200/90 hover:border-blue-400/60 transition-all duration-300 cursor-pointer bg-white"
    >
      {/* Stadium Background */}
      <div
        className="absolute inset-0 bg-cover bg-center transition-transform duration-700 ease-out group-hover:scale-105 pointer-events-none"
        style={{ backgroundImage: `url('${matchCardBg || '/stadium.webp'}')` }}
      />
      {/* Subtle light overlay to ensure flawless contrast */}
      <div className="absolute inset-0 bg-white/20 pointer-events-none" />

      <div className="relative z-10">
      {/* Top Bar Header */}
      <div className="flex items-center justify-between border-b border-slate-400/80 pb-2 sm:pb-4 mb-3 sm:mb-6">
        {/* UJUNG KIRI: LANGSUNG MATCHDAY / BABAK / STAGE TANPA NAMA KOMPETISI */}
        <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap min-w-0 pr-2">
          {stageLabel && (
            <span className="text-[10px] sm:text-xs font-bold text-slate-700 uppercase tracking-wider">
              {stageLabel}
            </span>
          )}
        </div>

        {/* UJUNG KANAN: STATUS HASIL ATAU MENDATANG / LIVE */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {status === 'live' ? (
            <span className="px-2.5 py-0.5 rounded-full bg-red-500 text-white text-[10px] sm:text-xs font-black uppercase tracking-wider animate-pulse flex items-center gap-1.5 shadow-sm">
              <span className="w-2 h-2 rounded-full bg-white animate-ping" /> LIVE
            </span>
          ) : result ? (
            <span
              className="text-[10px] sm:text-sm font-black uppercase tracking-widest px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-lg border font-mono"
              style={{ color: resultColor, background: resultBg, borderColor: `${resultColor}40` }}
            >
              {result}
            </span>
          ) : (
            <span className="text-[10px] sm:text-xs font-bold text-blue-600 bg-blue-50 px-2.5 py-0.5 rounded-lg border border-blue-200 font-mono">
              MENDATANG
            </span>
          )}
        </div>
      </div>

      {/* Main Scoreboard Content */}
      <div className="grid grid-cols-[1fr_auto_1fr] gap-1.5 sm:gap-4 items-center text-center">
        {/* Home Team (Nama di sisi luar, Logo mendekat ke tengah) */}
        <div className="flex items-center justify-end gap-1.5 sm:gap-3 min-w-0">
          <div className="text-right min-w-0 flex-1">
            <h4 className="text-xs sm:text-base md:text-lg font-black uppercase text-slate-900 group-hover:text-blue-600 transition-colors truncate">
              {(match.isHome ? teamName : match.opponentName).toUpperCase()}
            </h4>
          </div>
          <div className="shrink-0 flex items-center justify-center">
            <img
              src={match.isHome ? teamLogo : (match.opponentLogo || '/defaultteam.webp')}
              alt={match.isHome ? teamName : match.opponentName}
              className="w-9 h-9 sm:w-14 sm:h-14 md:w-16 md:h-16 object-contain drop-shadow-md group-hover:scale-105 transition-transform duration-300"
            />
          </div>
        </div>

        {/* Score / VS Badge (Sejajar dengan Logo & Nama) */}
        <div className="flex flex-col items-center justify-center min-w-[76px] sm:min-w-[120px] px-1 py-0.5">
          {status === 'live' ? (
            <LiveScoreDisplay
              matchId={match.id}
              targetDate={match.matchDate}
              duration={match.duration}
              homeScore={match.homeScore ?? 0}
              awayScore={match.awayScore ?? 0}
              isLiveEnabled={match.isLiveEnabled !== false}
              events={match.events}
              status={status}
              manualClock={match.manualClock}
            />
          ) : status === 'score_pending' ? (
            <>
              <div className="h-4 sm:h-5 flex items-center justify-center shrink-0">
                <span className="text-[9px] sm:text-[11px] font-bold uppercase text-slate-500">
                  FULL TIME
                </span>
              </div>
              <div className="flex items-center justify-center my-0.5 sm:my-1">
                <span className="text-xl sm:text-4xl font-black font-mono text-slate-400 tracking-wider">
                  VS
                </span>
              </div>
              <div className="h-4 sm:h-5 shrink-0" aria-hidden="true" />
            </>
          ) : status === 'finished' ? (
            <>
              <div className="h-4 sm:h-5 flex items-center justify-center shrink-0">
                <span className="text-[9px] sm:text-[11px] font-black uppercase text-emerald-600 tracking-wider">
                  FULL TIME
                </span>
              </div>
              <div className="text-2xl sm:text-5xl font-black font-mono blue-gradient-text match-score-value tracking-widest leading-none flex items-center justify-center my-0.5 sm:my-1">
                {match.homeScore ?? 0} : {match.awayScore ?? 0}
              </div>
              <div className="h-4 sm:h-5 shrink-0" aria-hidden="true" />
            </>
          ) : (
            <>
              <div className="h-4 sm:h-5 shrink-0" aria-hidden="true" />
              <div className="flex items-center justify-center my-0.5 sm:my-1">
                <span className="text-xl sm:text-4xl font-black font-mono text-slate-400 tracking-wider">
                  VS
                </span>
              </div>
              <div className="h-4 sm:h-5 shrink-0" aria-hidden="true" />
            </>
          )}
        </div>

        {/* Away Team (Logo mendekat ke tengah, Nama di sisi luar) */}
        <div className="flex items-center justify-start gap-1.5 sm:gap-3 min-w-0">
          <div className="shrink-0 flex items-center justify-center">
            <img
              src={!match.isHome ? teamLogo : (match.opponentLogo || '/defaultteam.webp')}
              alt={!match.isHome ? teamName : match.opponentName}
              className="w-9 h-9 sm:w-14 sm:h-14 md:w-16 md:h-16 object-contain drop-shadow-md group-hover:scale-105 transition-transform duration-300"
            />
          </div>
          <div className="text-left min-w-0 flex-1">
            <h4 className="text-xs sm:text-base md:text-lg font-black uppercase text-slate-900 group-hover:text-blue-600 transition-colors truncate">
              {(!match.isHome ? teamName : match.opponentName).toUpperCase()}
            </h4>
          </div>
        </div>
      </div>

      {/* Footer Row: Waktu di Ujung Kiri Bawah, Lokasi di Ujung Kanan Bawah */}
      <div className="flex items-center justify-between pt-2.5 sm:pt-3 mt-2.5 sm:mt-3 border-t border-slate-400/80 text-[9px] sm:text-xs text-slate-500">
        {/* Ujung kiri bawah: Hari, Tanggal, Bulan, Tahun, Jam */}
        <span className="font-semibold text-slate-600 flex items-center gap-1.5 shrink-0">
          <span>
            {formatWibDate(match.matchDate, { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })} • {formatWibTime(match.matchDate)}
          </span>
        </span>

        {/* Ujung kanan bawah: Lokasi */}
        <VenueLink
          venue={match.venue}
          mapsUrl={match.venue ? venueMaps[String(match.venue).trim().toLowerCase()] || null : null}
          insideLinkCard={true}
        />
      </div>
      </div>
    </Link>
  );
}

function MatchListGroupedByCompetition({
  matches,
  teamName,
  teamLogo,
  matchCardBg,
  venueMaps = {},
  competitionLogos = {},
}: {
  matches: any[];
  teamName?: string;
  teamLogo?: string;
  matchCardBg?: string;
  venueMaps?: Record<string, string>;
  competitionLogos?: Record<string, string>;
}) {
  if (matches.length === 0) {
    return <p className="text-center text-slate-500 text-xs py-8">Tidak ada pertandingan.</p>;
  }

  return (
    <div className="space-y-3">
      {matches.map((m, idx) => {
        const prevMatch = idx > 0 ? matches[idx - 1] : null;
        const currentComp = (m.competition || 'FRIENDLY').toUpperCase();
        const prevComp = prevMatch ? (prevMatch.competition || 'FRIENDLY').toUpperCase() : null;
        const isNewComp = idx === 0 || currentComp !== prevComp;

        return (
          <React.Fragment key={m.id}>
            {isNewComp && (
              <ScrollReveal>
                <div className="flex items-center gap-2 pt-4 pb-2 border-b border-slate-200 mt-4 first:mt-0">
                  {(() => {
                    const cLogo = resolveCompetitionLogo(competitionLogos, {
                      competitionId: m.competitionId,
                      slug: m.competitionRef?.slug,
                      name: m.competition || 'FRIENDLY',
                      season: m.seasonName,
                    });
                    return cLogo ? (
                      <img
                        src={cLogo}
                        alt={m.competition || 'Kompetisi'}
                        className="w-4 h-4 sm:w-5 sm:h-5 object-contain shrink-0"
                      />
                    ) : (
                      <Trophy className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-black shrink-0" strokeWidth={2.4} />
                    );
                  })()}
                  <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-slate-900 flex items-center gap-1.5">
                    <CompetitionLink
                      name={m.competition || 'FRIENDLY'}
                      slug={m.competitionRef?.slug}
                      season={m.seasonName}
                      className="text-slate-900 font-black"
                    />
                    {m.seasonName && (
                      <span className="text-slate-500 font-mono text-[11px] font-bold">
                        {m.seasonName.replace(/[^0-9]/g, '') || m.seasonName}
                      </span>
                    )}
                  </h3>
                </div>
              </ScrollReveal>
            )}
            <ScrollReveal delay={idx < 3 ? idx * 60 : 0}>
              <MatchCard match={m} teamName={teamName} teamLogo={teamLogo} matchCardBg={matchCardBg} venueMaps={venueMaps} />
            </ScrollReveal>
          </React.Fragment>
        );
      })}
    </div>
  );
}

export default async function MatchesPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string; season?: string }>;
}) {
  const params = await searchParams;
  const cookieStore = await cookies();
  const cookieSeason = cookieStore.get('public_season')?.value;

  const { seasons, allMatchesRaw: allRaw, systemSetting, venueMaps = {}, competitionLogos = {}, manualClocks = {} } = await getCachedMatchesData();
  const displayTeamName = systemSetting?.teamName || 'TEAM';
  const displayTeamLogo = systemSetting?.teamLogo || '/defaultteam.webp';
  const displayMatchCardBg = systemSetting?.matchCardBg || '/stadium.webp';

  const defaultSeason = seasons.find((s) => Boolean(s.isCurrent))?.name || (seasons.length > 0 ? seasons[0].name : '');
  const filter = params.filter || 'all';
  const selectedSeason = params.season || (cookieSeason && seasons.some((s) => s.name === cookieSeason) ? cookieSeason : defaultSeason);

  const allMatchesRaw = selectedSeason !== 'all'
    ? allRaw.filter((m: any) => m.seasonName === selectedSeason)
    : allRaw;

  // Computed Dynamic Status
  const matchesWithStatus = allMatchesRaw.map((m) => ({
    ...m,
    manualClock: manualClocks[m.id] || null,
    computedStatus: getDynamicMatchStatus(m, manualClocks[m.id] || null),
  }));

  // Upcoming / Live: terdekat dulu (ASC)
  const upcomingMatches = matchesWithStatus
    .filter((m) => m.computedStatus === 'scheduled' || m.computedStatus === 'live')
    .sort((a, b) => new Date(a.matchDate).getTime() - new Date(b.matchDate).getTime());

  // Finished / History: terbaru dulu (DESC)
  const finishedMatches = matchesWithStatus
    .filter((m) => m.computedStatus === 'finished' || m.computedStatus === 'score_pending')
    .sort((a, b) => new Date(b.matchDate).getTime() - new Date(a.matchDate).getTime());

  const filteredMatches =
    filter === 'upcoming' ? upcomingMatches :
    filter === 'finished' ? finishedMatches : [];

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-6 sm:space-y-8">

      {/* Filter Tabs (Navbar Underline Style) */}
      <div className="flex items-center justify-start gap-4 sm:gap-6 border-b border-slate-200 overflow-x-auto no-scrollbar">
        <Link
          href={`/matches?filter=all${selectedSeason && selectedSeason !== 'all' ? `&season=${encodeURIComponent(selectedSeason)}` : ''}`}
          className={`pb-2.5 sm:pb-3 text-xs sm:text-sm font-bold uppercase tracking-wider transition-all duration-200 border-b-2 shrink-0 ${
            filter === 'all'
              ? 'text-blue-600 border-blue-600 font-black'
              : 'text-slate-500 border-transparent hover:text-slate-900 hover:border-slate-300'
          }`}
        >
          Semua ({allMatchesRaw.length})
        </Link>
        <Link
          href={`/matches?filter=upcoming${selectedSeason && selectedSeason !== 'all' ? `&season=${encodeURIComponent(selectedSeason)}` : ''}`}
          className={`pb-2.5 sm:pb-3 text-xs sm:text-sm font-bold uppercase tracking-wider transition-all duration-200 border-b-2 shrink-0 ${
            filter === 'upcoming'
              ? 'text-blue-600 border-blue-600 font-black'
              : 'text-slate-500 border-transparent hover:text-slate-900 hover:border-slate-300'
          }`}
        >
          Mendatang ({upcomingMatches.length})
        </Link>
        <Link
          href={`/matches?filter=finished${selectedSeason && selectedSeason !== 'all' ? `&season=${encodeURIComponent(selectedSeason)}` : ''}`}
          className={`pb-2.5 sm:pb-3 text-xs sm:text-sm font-bold uppercase tracking-wider transition-all duration-200 border-b-2 shrink-0 ${
            filter === 'finished'
              ? 'text-blue-600 border-blue-600 font-black'
              : 'text-slate-500 border-transparent hover:text-slate-900 hover:border-slate-300'
          }`}
        >
          Selesai ({finishedMatches.length})
        </Link>
      </div>

      {/* Navigasi Musim (Di Bawah Navigasi Halaman, Latar Sama Persis) */}
      <SeasonSubNav
        seasons={seasons}
        selectedSeason={selectedSeason}
        basePath="/matches"
        searchParams={params}
      />

      {/* Matches List */}
      {filter === 'all' ? (
        <div className="space-y-10">
          {/* ── Laga Mendatang ── */}
          {upcomingMatches.length > 0 && (
            <div>
              <ScrollReveal>
                <div className="flex items-center gap-2 mb-3">
                  <h2 className="text-xs sm:text-sm font-black uppercase tracking-widest text-slate-900">
                    Laga Mendatang
                  </h2>
                  <span className="text-[10px] font-bold text-slate-500">({upcomingMatches.length})</span>
                </div>
              </ScrollReveal>
              <MatchListGroupedByCompetition matches={upcomingMatches} teamName={displayTeamName} teamLogo={displayTeamLogo} matchCardBg={displayMatchCardBg} venueMaps={venueMaps} competitionLogos={competitionLogos} />
            </div>
          )}

          {/* ── Riwayat Pertandingan ── */}
          {finishedMatches.length > 0 && (
            <div>
              <ScrollReveal>
                <div className="flex items-center gap-2 mb-3">
                  <h2 className="text-xs sm:text-sm font-black uppercase tracking-widest text-slate-900">
                    Riwayat Pertandingan
                  </h2>
                  <span className="text-[10px] font-bold text-slate-500">({finishedMatches.length})</span>
                </div>
              </ScrollReveal>
              <MatchListGroupedByCompetition matches={finishedMatches} teamName={displayTeamName} teamLogo={displayTeamLogo} matchCardBg={displayMatchCardBg} venueMaps={venueMaps} competitionLogos={competitionLogos} />
            </div>
          )}
        </div>
      ) : (
        <div>
          <MatchListGroupedByCompetition matches={filteredMatches} teamName={displayTeamName} teamLogo={displayTeamLogo} matchCardBg={displayMatchCardBg} venueMaps={venueMaps} competitionLogos={competitionLogos} />
        </div>
      )}
    </div>
  );
}
