import React from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/db';
import MatchTabs from '@/components/MatchTabs';
import MatchTimer from '@/components/MatchTimer';
import LiveScoreDisplay from '@/components/LiveScoreDisplay';
import MatchAttendanceConfirm from '@/components/MatchAttendanceConfirm';
import { Calendar, MapPin, Trophy, ArrowLeft, Clock } from 'lucide-react';

import { formatWibDate, formatWibTime } from '@/lib/date';
import { resolvePlayerForSeason } from '@/lib/seasonPlayer';
import MatchShareButton from '@/components/MatchShareButton';
import MatchSwipeNavigator from '@/components/MatchSwipeNavigator';
import { ensureDbColumns } from '@/lib/dbMigrations';
import { normalizeExternalUrl } from '@/lib/url';
import { getAllVenues, buildVenueMapsLookup, buildVenueWeatherLookup } from '@/lib/venues';
import VenueLink from '@/components/VenueLink';
import CompetitionLink from '@/components/CompetitionLink';
import { getVideosByMatchId } from '@/lib/videos';
import { parseMatchIds } from '@/lib/matchLinks';
import {
  getManualMatchClock,
  ManualMatchClock,
  computeManualClockSnapshot,
} from '@/lib/manualMatchClock';
import {
  getMatchWeatherConfig,
  getOrFetchMatchWeather,
  BmkgWeatherForecast,
} from '@/lib/bmkgWeather';
import {
  getCompetitionHubData,
  getCompetitionLogosLookup,
  normalizeCompetitionMode,
  normalizeStageLabel,
  calculateFifaStandings,
  resolveCompetitionLogo,
  slugifyCompetitionName,
  UnifiedCompetitionMatch,
  StandingsRow,
} from '@/lib/competitionHub';

export const dynamic = 'force-dynamic';
export const revalidate = 60;

function MatchTeamHeaderSlot({
  name,
  logo,
  href,
  align,
}: {
  name: string;
  logo: string;
  href: string | null;
  align: 'home' | 'away';
}) {
  const isHomeSlot = align === 'home';
  const nameEl = (
    <h2
      className={`text-xs sm:text-base md:text-lg font-black uppercase text-slate-900 min-w-0 truncate ${
        isHomeSlot ? 'text-right' : 'text-left'
      } ${href ? 'group-hover:text-blue-700 group-hover:underline decoration-blue-400/70 underline-offset-4 transition-colors' : 'flex-1'}`}
    >
      {name.toUpperCase()}
    </h2>
  );
  const logoEl = (
    <div className="shrink-0 w-9 h-9 sm:w-14 sm:h-14 md:w-16 md:h-16 flex items-center justify-center">
      <img
        src={logo}
        alt={name}
        className={`w-full h-full object-contain drop-shadow-md ${
          href ? 'group-hover:scale-105 transition-transform duration-200' : ''
        }`}
      />
    </div>
  );

  const orderedChildren = isHomeSlot ? (
    <>
      {nameEl}
      {logoEl}
    </>
  ) : (
    <>
      {logoEl}
      {nameEl}
    </>
  );

  return (
    <div className={`flex items-center ${isHomeSlot ? 'justify-end' : 'justify-start'} gap-1.5 sm:gap-3 min-w-0`}>
      {href ? (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          title={`Kunjungi website ${name}`}
          className="group inline-flex items-center gap-1.5 sm:gap-3 max-w-full min-w-0 rounded-xl px-1.5 py-1 -mx-1.5 -my-1 hover:bg-slate-100/80 transition-colors"
        >
          {orderedChildren}
        </a>
      ) : (
        orderedChildren
      )}
    </div>
  );
}

function getDynamicMatchStatus(m: any, manualClock?: ManualMatchClock | null): 'scheduled' | 'live' | 'finished' {
  if (!m) return 'scheduled';
  if (m.status === 'finished') return 'finished';
  const hasFulltime = Array.isArray(m.events) && m.events.some((e: any) => e.type === 'fulltime');
  if (hasFulltime) return 'finished';

  if (manualClock && manualClock.mode === 'manual') {
    return computeManualClockSnapshot(manualClock).effectiveStatus;
  }

  const now = new Date();
  const start = new Date(m.matchDate);
  if (isNaN(start.getTime())) return 'scheduled';

  if (m.isLiveEnabled !== false) {
    if (now >= start) return 'live';
    return 'scheduled';
  } else {
    const durationMinutes = m.duration || 60;
    const end = new Date(start.getTime() + durationMinutes * 60 * 1000);
    if (now < start) return 'scheduled';
    if (now >= start && now <= end) return 'live';
    return 'finished';
  }
}

export default async function MatchDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ season?: string; tab?: string; [key: string]: any }>;
}) {
  const { id } = await params;
  const sParams = searchParams ? await searchParams : undefined;
  const cookieStore = await cookies();
  const cookieSeason = cookieStore.get('public_season')?.value;

  let match: any = null;
  let systemSetting: any = null;
  let venueMaps: Record<string, string> = {};
  let venueWeatherMap: Record<string, { adm4: string; regionName: string }> = {};
  let manualClock: ManualMatchClock | null = null;
  let weatherConfig: { adm4: string; regionName: string } | null = null;
  try {
    await ensureDbColumns().catch(() => {});
    const [fetchedMatch, fetchedSetting, fetchedVenues, fetchedClock, fetchedWeatherCfg] = await Promise.all([
      prisma.footballMatch.findUnique({
        where: { id },
        include: {
          lineups: {
            include: {
              player: {
                include: {
                  seasons: { select: { id: true, name: true, year: true } },
                },
              },
            },
          },
          events: {
            include: { player: true, assistPlayer: true },
            orderBy: { minute: 'asc' },
          },
          attendances: {
            include: {
              player: {
                include: {
                  seasons: { select: { id: true, name: true, year: true } },
                },
              },
            },
            orderBy: { createdAt: 'asc' },
          },
          competitionRef: {
            select: { id: true, slug: true, name: true, season: true, type: true },
          },
        },
      }),
      (prisma as any).systemSetting.findUnique({
        where: { id: 'default' },
      }).catch(() => null),
      getAllVenues().catch(() => []),
      getManualMatchClock(id).catch(() => null),
      getMatchWeatherConfig(id).catch(() => null),
    ]);
    match = fetchedMatch;
    systemSetting = fetchedSetting;
    venueMaps = buildVenueMapsLookup(fetchedVenues || []);
    venueWeatherMap = buildVenueWeatherLookup(fetchedVenues || []);
    manualClock = fetchedClock;
    weatherConfig = fetchedWeatherCfg ? { adm4: fetchedWeatherCfg.adm4, regionName: fetchedWeatherCfg.regionName } : null;
  } catch (error) {
    console.error('Database error in MatchDetailPage:', error);
  }

  if (!match) {
    notFound();
  }

  const teamName = systemSetting?.teamName || 'TEAM';
  const teamLogo = systemSetting?.teamLogo || '/defaultteam.webp';
  const matchCardBg = systemSetting?.matchCardBg || '/stadium.webp';

  const isFriendly = (match.competition || 'FRIENDLY').toUpperCase() === 'FRIENDLY';
  const status = getDynamicMatchStatus(match, manualClock);

  const venueKey = match.venue ? String(match.venue).trim().toLowerCase() : '';
  const resolvedWeatherCfg = (venueKey ? venueWeatherMap[venueKey] : null) || weatherConfig;

  let weatherForecast: BmkgWeatherForecast | null = null;
  if (resolvedWeatherCfg?.adm4) {
    weatherForecast = await getOrFetchMatchWeather(
      match.id,
      resolvedWeatherCfg.adm4,
      resolvedWeatherCfg.regionName,
      match.matchDate,
      status
    ).catch(() => null);
  }
  const our = match.isHome ? (match.homeScore ?? 0) : (match.awayScore ?? 0);
  const their = match.isHome ? (match.awayScore ?? 0) : (match.homeScore ?? 0);
  const result = status === 'finished' && match.homeScore !== null && match.awayScore !== null
    ? (our > their ? 'WIN' : our < their ? 'LOSE' : 'DRAW')
    : null;
  const resultColor = result === 'WIN' ? '#16a34a' : result === 'LOSE' ? '#dc2626' : '#d97706';
  const resultBg = result === 'WIN' ? 'rgba(22,163,74,0.1)' : result === 'LOSE' ? 'rgba(220,38,38,0.1)' : 'rgba(217,119,6,0.1)';
  const displayStage = match.stage || (isFriendly ? `Matchday ${match.matchday || 1}` : null);
  const seasonYear = match.seasonName ? (match.seasonName.replace(/[^0-9]/g, '') || match.seasonName) : '';

  // Target season: prioritize searchParams if explicitly passed, otherwise match's seasonName, then cookieSeason
  const targetSeason = sParams?.season || match.seasonName || cookieSeason || '';

  const resolvedMatch = {
    ...match,
    seasonName: targetSeason,
    lineups: match.lineups.map((l: any) => ({
      ...l,
      player: resolvePlayerForSeason(l.player, targetSeason),
    })),
    events: match.events.map((e: any) => ({
      ...e,
      player: e.player ? resolvePlayerForSeason(e.player, targetSeason) : e.player,
      assistPlayer: e.assistPlayer ? resolvePlayerForSeason(e.assistPlayer, targetSeason) : e.assistPlayer,
    })),
    attendances: (match.attendances || []).map((att: any) => ({
      ...att,
      player: att.player ? resolvePlayerForSeason(att.player, targetSeason) : att.player,
    })),
  };

  // Query Head-to-Head (H2H) matches against the exact same opponent name
  let h2hMatches: any[] = [];
  try {
    const rawMatches = await prisma.footballMatch.findMany({
      where: {
        id: { not: match.id },
      },
      orderBy: { matchDate: 'desc' },
      select: {
        id: true,
        opponentName: true,
        opponentLogo: true,
        matchDate: true,
        competition: true,
        stage: true,
        seasonName: true,
        venue: true,
        isHome: true,
        status: true,
        homeScore: true,
        awayScore: true,
      },
    });

    const cleanOpponent = (match.opponentName || '').trim().toLowerCase();
    const otherMatches = rawMatches.filter(
      (m) => (m.opponentName || '').trim().toLowerCase() === cleanOpponent
    );

    // If there is match history against this opponent, include this current match
    if (otherMatches.length > 0) {
      const currentMatchItem = {
        id: match.id,
        opponentName: match.opponentName,
        opponentLogo: match.opponentLogo,
        matchDate: match.matchDate,
        competition: match.competition,
        stage: match.stage,
        seasonName: match.seasonName,
        venue: match.venue,
        isHome: match.isHome,
        status: match.status,
        homeScore: match.homeScore,
        awayScore: match.awayScore,
        isCurrent: true,
      };

      h2hMatches = [currentMatchItem, ...otherMatches].sort(
        (a, b) => new Date(b.matchDate).getTime() - new Date(a.matchDate).getTime()
      );
    }
  } catch (h2hErr) {
    console.warn('Error fetching H2H matches:', h2hErr);
  }

  // Query Articles & Videos linked to this match (if any)
  let matchArticles: any[] = [];
  let matchVideos: any[] = [];
  try {
    await ensureDbColumns().catch(() => {});
    const [fetchedArticles, fetchedVideos] = await Promise.all([
      (prisma.article as any).findMany({
        where: {
          matchId: { contains: match.id },
          isHidden: false,
        },
        orderBy: { publishedAt: 'desc' },
        select: {
          id: true,
          title: true,
          slug: true,
          category: true,
          thumbnail: true,
          content: true,
          publishedAt: true,
          matchId: true,
        },
      }),
      getVideosByMatchId(match.id).catch(() => []),
    ]);
    matchArticles = (fetchedArticles || []).filter((art: any) =>
      parseMatchIds(art.matchId).includes(match.id)
    );
    matchVideos = fetchedVideos || [];
  } catch (artErr) {
    console.warn('Error fetching match articles/videos:', artErr);
  }

  // Resolve Competition Hub Data (Logo + Klasemen/Bagan tab for League / Tournament)
  let competitionLogoUrl: string | null = null;
  let competitionLogos: Record<string, string> = {};
  let competitionTabData: {
    mode: 'LEAGUE' | 'TOURNAMENT';
    competitionName: string;
    standings: StandingsRow[];
    matches: UnifiedCompetitionMatch[];
  } | null = null;

  try {
    competitionLogos = await getCompetitionLogosLookup().catch(() => ({}));
    let compRecord: { id: string; slug: string; name: string; season: string; type: string } | null =
      match.competitionRef || null;

    if (!compRecord && match.competition) {
      const targetSlug = slugifyCompetitionName(match.competition);
      const allComps = await prisma.competition.findMany({
        select: { id: true, slug: true, name: true, season: true, type: true },
      });
      const sameName = allComps.filter((c) => slugifyCompetitionName(c.name) === targetSlug);
      compRecord =
        (seasonYear
          ? sameName.find((c) => (c.season || '').includes(seasonYear))
          : null) ||
        sameName[0] ||
        null;
    }

    const compMode = normalizeCompetitionMode(compRecord?.type, match.competition);
    const hubData = compRecord ? await getCompetitionHubData(compRecord.id) : null;
    competitionLogoUrl =
      hubData?.logoUrl ||
      resolveCompetitionLogo(competitionLogos, {
        competitionId: compRecord?.id,
        slug: compRecord?.slug,
        name: compRecord?.name || match.competition || 'FRIENDLY',
        season: seasonYear,
      });

    if (compMode === 'LEAGUE' || compMode === 'TOURNAMENT') {
      const targetNameSlug = slugifyCompetitionName(compRecord?.name || match.competition || '');
      const allOurRaw = await prisma.footballMatch.findMany({
        include: { events: { select: { type: true } } },
        orderBy: { matchDate: 'asc' },
      });

      const ourCompMatches = allOurRaw.filter((m) => {
        if (compRecord && m.competitionId === compRecord.id) return true;
        if (slugifyCompetitionName(m.competition || '') !== targetNameSlug) return false;
        const mYear = m.seasonName
          ? m.seasonName.match(/\d{4}/)?.[0] || m.seasonName
          : new Date(m.matchDate).getFullYear().toString();
        const refYear = compRecord?.season
          ? compRecord.season.match(/\d{4}/)?.[0] || compRecord.season
          : seasonYear;
        return !refYear || mYear === refYear;
      });

      const unifiedOur: UnifiedCompetitionMatch[] = ourCompMatches.map((m, idx) => ({
        id: `our-${m.id}`,
        isOurMatch: true,
        ourMatchId: m.id,
        isHomeOurTeam: m.isHome,
        stage: normalizeStageLabel(m.stage, compMode, idx + 1),
        matchDate: new Date(m.matchDate).toISOString(),
        homeTeamName: m.isHome ? teamName : m.opponentName,
        homeTeamLogo: m.isHome ? teamLogo : (m.opponentLogo || '/defaultteam.webp'),
        awayTeamName: !m.isHome ? teamName : m.opponentName,
        awayTeamLogo: !m.isHome ? teamLogo : (m.opponentLogo || '/defaultteam.webp'),
        status: getDynamicMatchStatus(m),
        homeScore: m.homeScore !== null && m.homeScore !== undefined ? Number(m.homeScore) : null,
        awayScore: m.awayScore !== null && m.awayScore !== undefined ? Number(m.awayScore) : null,
      }));

      const unifiedExt: UnifiedCompetitionMatch[] = (hubData?.externalMatches || []).map((em) => ({
        id: em.id,
        isOurMatch: false,
        stage: normalizeStageLabel(em.stage, compMode),
        matchDate: em.matchDate,
        homeTeamName: em.homeTeamName,
        homeTeamLogo: em.homeTeamLogo || '/defaultteam.webp',
        awayTeamName: em.awayTeamName,
        awayTeamLogo: em.awayTeamLogo || '/defaultteam.webp',
        status: em.status === 'finished' ? 'finished' : 'scheduled',
        homeScore: em.homeScore !== null && em.homeScore !== undefined ? Number(em.homeScore) : null,
        awayScore: em.awayScore !== null && em.awayScore !== undefined ? Number(em.awayScore) : null,
        bracketOrder: em.bracketOrder,
      }));

      const allUnified = [...unifiedOur, ...unifiedExt];
      const standings =
        compMode === 'LEAGUE'
          ? calculateFifaStandings(hubData?.teams || [], allUnified, teamName, teamLogo)
          : [];

      competitionTabData = {
        mode: compMode,
        competitionName: (compRecord?.name || match.competition || '').toUpperCase(),
        standings,
        matches: allUnified,
      };
    }
  } catch (compErr) {
    console.warn('Error loading competition hub data for match detail:', compErr);
  }

  // Query adjacent matches (chronological) for swipe left/right navigation
  let prevMatch: { id: string; opponentName: string; stage?: string | null } | null = null;
  let nextMatch: { id: string; opponentName: string; stage?: string | null } | null = null;
  try {
    const seasonFilter = match.seasonName ? { seasonName: match.seasonName } : {};
    const orderedMatches = await prisma.footballMatch.findMany({
      where: seasonFilter,
      orderBy: [{ matchDate: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        opponentName: true,
        stage: true,
      },
    });
    const currentIdx = orderedMatches.findIndex((m) => m.id === match.id);
    if (currentIdx > 0) prevMatch = orderedMatches[currentIdx - 1];
    if (currentIdx >= 0 && currentIdx < orderedMatches.length - 1) {
      nextMatch = orderedMatches[currentIdx + 1];
    }
  } catch (navErr) {
    console.warn('Error fetching adjacent matches:', navErr);
  }

  return (
    <MatchSwipeNavigator prevMatch={prevMatch} nextMatch={nextMatch}>
    <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-4 sm:space-y-5">

      {/* Main Score Board Header - Menempel ke navbar & sisi kiri kanan pada mobile, PAKAI BOX KHUSUS DESKTOP */}
      <div className="relative -mx-3 sm:-mx-6 lg:mx-auto -mt-4 sm:-mt-6 lg:mt-0 pt-3.5 px-3.5 pb-2.5 sm:pt-5 sm:px-6 sm:pb-3.5 lg:px-8 lg:pt-6 lg:pb-5 rounded-none lg:rounded-2xl sm:lg:rounded-3xl overflow-hidden text-center shadow-none border-0 border-b border-slate-300 lg:border lg:border-slate-200/90 lg:bg-white">
        {/* Stadium Background */}
        <div
          className="absolute inset-0 bg-cover bg-no-repeat pointer-events-none"
          style={{
            backgroundImage: `url('${matchCardBg}')`,
            backgroundPosition: 'center bottom',
          }}
        />
        {/* Subtle light overlay to ensure flawless contrast */}
        <div className="absolute inset-0 bg-white/10 pointer-events-none" />

        <div className="relative z-10 space-y-2.5 sm:space-y-3.5 max-w-5xl mx-auto">
        {/* Top Bar Header */}
        <div className="flex items-center justify-between border-b border-slate-300/80 pb-2 sm:pb-2.5 text-[10px] sm:text-xs font-bold uppercase">
          {/* Ujung Kiri: Kompetisi, Tahun, dan Stage */}
          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap min-w-0 pr-2">
            {competitionLogoUrl ? (
              <img
                src={competitionLogoUrl}
                alt={match.competition || 'Kompetisi'}
                className="w-4 h-4 sm:w-5 sm:h-5 object-contain shrink-0"
              />
            ) : (
              <Trophy className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-black shrink-0" strokeWidth={2.4} />
            )}
            <CompetitionLink
              name={match.competition || 'FRIENDLY'}
              slug={match.competitionRef?.slug}
              season={seasonYear}
              className="text-[10px] sm:text-sm font-black uppercase text-slate-900 tracking-wider"
            />
            {seasonYear && (
              <span className="text-[10px] sm:text-sm font-bold text-slate-500 uppercase tracking-wider">
                {seasonYear}
              </span>
            )}
            {displayStage && (
              <>
                <span className="text-slate-300 font-normal select-none">|</span>
                <span className="text-[10px] sm:text-sm font-bold text-slate-700 uppercase tracking-wider">
                  {displayStage}
                </span>
              </>
            )}
          </div>

          {/* Ujung Kanan: Status Hasil / Live & Share Button */}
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
            ) : null}
            <MatchShareButton match={resolvedMatch} teamName={teamName} />
          </div>
        </div>

        <div className="grid grid-cols-[1fr_auto_1fr] gap-1.5 sm:gap-4 items-center text-center max-w-4xl mx-auto">
          {/* Home Team */}
          <MatchTeamHeaderSlot
            name={match.isHome ? teamName : match.opponentName}
            logo={match.isHome ? teamLogo : (match.opponentLogo || '/defaultteam.webp')}
            href={match.isHome ? null : normalizeExternalUrl(match.opponentUrl)}
            align="home"
          />

          {/* Center Score / Status (Sejajar dengan Logo & Nama Tim) */}
          <div className="flex flex-col items-center justify-center min-w-[80px] sm:min-w-[130px] px-1 sm:px-3 py-0.5">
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
                manualClock={manualClock}
              />
            ) : status === 'finished' ? (
              <>
                <div className="h-5 sm:h-6 flex items-center justify-center shrink-0">
                  <span className="text-[10px] sm:text-xs font-black uppercase text-emerald-600 tracking-wider">
                    FULL TIME
                  </span>
                </div>
                <div className="text-2xl sm:text-5xl md:text-6xl font-black font-mono blue-gradient-text match-score-value tracking-widest leading-none flex items-center justify-center my-0.5 sm:my-1">
                  {match.homeScore ?? 0} : {match.awayScore ?? 0}
                </div>
                <div className="h-5 sm:h-6 shrink-0" aria-hidden="true" />
              </>
            ) : (
              <>
                <div className="h-5 sm:h-6 flex items-center justify-center shrink-0">
                  <span className="text-[10px] sm:text-xs text-blue-600 font-bold uppercase tracking-wider">
                    Mendatang
                  </span>
                </div>
                <div className="flex items-center justify-center my-0.5 sm:my-1">
                  <span className="text-2xl sm:text-5xl md:text-6xl font-black font-mono text-slate-400 tracking-widest leading-none">
                    VS
                  </span>
                </div>
                <div className="h-5 sm:h-6 shrink-0" aria-hidden="true" />
              </>
            )}
          </div>

          {/* Away Team */}
          <MatchTeamHeaderSlot
            name={!match.isHome ? teamName : match.opponentName}
            logo={!match.isHome ? teamLogo : (match.opponentLogo || '/defaultteam.webp')}
            href={!match.isHome ? null : normalizeExternalUrl(match.opponentUrl)}
            align="away"
          />
        </div>

        {/* Footer Row: Waktu di Ujung Kiri Bawah, Lokasi di Ujung Kanan Bawah */}
        <div className="flex items-center justify-between pt-2 sm:pt-2.5 border-t border-slate-200/90 text-[9px] sm:text-xs text-slate-500">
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
            insideLinkCard={false}
            iconClassName="w-3.5 h-3.5"
          />
        </div>
        </div>
      </div>

      {/* Match Attendance Confirmation Banner for Players (?p=...) */}
      <React.Suspense fallback={null}>
        <MatchAttendanceConfirm
          matchId={match.id}
          opponentName={match.opponentName}
          matchDate={match.matchDate}
          matchStatus={status}
          matchDateText={`${formatWibDate(match.matchDate, {
            weekday: 'long',
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          })} • ${formatWibTime(match.matchDate)}`}
          venueText={match.venue}
          initialAttendances={resolvedMatch.attendances}
          inviteNotes={(resolvedMatch as any).inviteNotes || (match as any).inviteNotes}
          statusJourney={(resolvedMatch as any).statusJourney || (match as any).statusJourney}
          seasonName={targetSeason || match.seasonName || '2026'}
        />
      </React.Suspense>

      {/* Match Content Tabs (Summary & Timeline / Lineup & Formasi / Klasemen / Bagan / H2H / Berita / Video) */}
      <React.Suspense fallback={null}>
        <MatchTabs
          match={resolvedMatch}
          h2hMatches={h2hMatches}
          matchArticles={matchArticles}
          matchVideos={matchVideos}
          competitionTabData={competitionTabData}
          competitionLogos={competitionLogos}
          manualClock={manualClock}
          weatherForecast={weatherForecast}
        />
      </React.Suspense>

    </div>
    </MatchSwipeNavigator>
  );
}
