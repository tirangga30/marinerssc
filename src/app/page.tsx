import React from 'react';
import { prisma } from '@/lib/db';
import HomeClientView from '@/components/HomeClientView';
import { getAllVenues, buildVenueMapsLookup } from '@/lib/venues';
import { getCompetitionLogosLookup } from '@/lib/competitionHub';
import {
  getAllManualMatchClocks,
  ManualMatchClock,
  computeManualClockSnapshot,
} from '@/lib/manualMatchClock';

export const revalidate = 60;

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

export default async function HomePage() {
  let matches: any[] = [];
  let articles: any[] = [];
  let featuredPlayers: any[] = [];

  // Community data
  let funMatches: any[] = [];
  let communityMembers: any[] = [];
  let allFunMatchEvents: any[] = [];

  let seasons: any[] = [];
  let heroPosters: any[] = [];
  let systemSetting: any = null;
  let venueMaps: Record<string, string> = {};
  let competitionLogos: Record<string, string> = {};
  let manualClocks: Record<string, ManualMatchClock> = {};

  try {
    const [
      rawMatches,
      fetchedArticles,
      starredPlayers,
      rawFunMatches,
      activeMembers,
      events,
      rawSeasons,
      rawPosters,
      rawSetting,
      rawVenues,
      fetchedCompLogos,
      fetchedManualClocks,
    ] = await Promise.all([
      prisma.footballMatch.findMany({
        select: {
          id: true,
          matchDate: true,
          competition: true,
          seasonName: true,
          seasonId: true,
          isHome: true,
          homeScore: true,
          awayScore: true,
          opponentName: true,
          opponentLogo: true,
          venue: true,
          stage: true,
          isLiveEnabled: true,
          duration: true,
          status: true,
          events: {
            select: {
              type: true,
              minute: true,
              createdAt: true,
            },
          },
        },
        orderBy: { matchDate: 'asc' },
      }),
      prisma.article.findMany({
        where: { isHidden: false },
        orderBy: { publishedAt: 'desc' },
        take: 10,
        select: {
          id: true,
          title: true,
          slug: true,
          category: true,
          thumbnail: true,
          publishedAt: true,
        },
      }),
      prisma.player.findMany({
        where: {
          isGuest: false,
          member: null,
          NOT: [
            { id: 'unknown-player' },
            { slug: 'tidak-diketahui' },
            { name: 'Tidak Diketahui' },
          ],
        },
        select: {
          id: true,
          name: true,
          slug: true,
          number: true,
          position: true,
          photoUrl: true,
          isCaptain: true,
          isFeatured: true,
          status: true,
          goals: true,
          assists: true,
          appearances: true,
          yellowCards: true,
          redCards: true,
          seasonData: true,
          seasons: { select: { id: true, name: true } },
          events: {
            select: {
              type: true,
              match: { select: { status: true, seasonName: true } },
            },
          },
          assistedEvents: {
            select: {
              type: true,
              match: { select: { status: true, seasonName: true } },
            },
          },
          lineups: {
            select: {
              isStarter: true,
              match: {
                select: {
                  status: true,
                  seasonName: true,
                  events: { select: { type: true, playerId: true } },
                },
              },
            },
          },
        },
        orderBy: [{ number: 'asc' }, { appearances: 'desc' }],
      }),
      prisma.funMatch.findMany({
        include: { events: true },
        orderBy: { matchDate: 'asc' },
      }),
      prisma.member.findMany({
        where: { status: 'ACTIVE' },
        orderBy: { jerseyNumber: 'asc' },
        select: {
          id: true,
          fullName: true,
          nickname: true,
          jerseyNumber: true,
          position: true,
          photoUrl: true,
          status: true,
          goals: true,
        },
      }),
      prisma.funMatchEvent.findMany({
        where: { type: 'goal' },
        include: {
          member: {
            select: {
              id: true,
              fullName: true,
              nickname: true,
              jerseyNumber: true,
              photoUrl: true,
            },
          },
        },
      }),
      prisma.season.findMany({
        orderBy: [{ year: 'desc' }, { name: 'desc' }],
        select: { id: true, name: true, year: true, isCurrent: true, featuredPlayerIds: true },
      }),
      prisma.heroPoster.findMany({
        where: { isActive: true },
        orderBy: { order: 'asc' },
        take: 5,
      }).catch(() => []),
      prisma.systemSetting.findUnique({
        where: { id: 'default' },
      }).catch(() => null),
      getAllVenues().catch(() => []),
      getCompetitionLogosLookup().catch(() => ({} as Record<string, string>)),
      getAllManualMatchClocks().catch(() => ({} as Record<string, ManualMatchClock>)),
    ]);
    competitionLogos = fetchedCompLogos || {};
    manualClocks = fetchedManualClocks || {};

    let friendlyCounter = 0;
    matches = rawMatches.map((m: any) => {
      const isFriendly = (m.competition || 'FRIENDLY').toUpperCase() === 'FRIENDLY';
      if (isFriendly) friendlyCounter++;
      const stageMatch = m.stage?.match(/matchday\s*(\d+)/i);
      const stageNum = stageMatch ? parseInt(stageMatch[1], 10) : null;
      return {
        ...m,
        matchday: stageNum || (isFriendly ? friendlyCounter : 1),
      };
    });

    articles = fetchedArticles;
    featuredPlayers = starredPlayers;
    seasons = rawSeasons.map((s: any) => ({
      ...s,
      isCurrent: Boolean(s.isCurrent),
      featuredPlayerIds: typeof s.featuredPlayerIds === 'string'
        ? (() => { try { return JSON.parse(s.featuredPlayerIds); } catch { return []; } })()
        : (Array.isArray(s.featuredPlayerIds) ? s.featuredPlayerIds : []),
    }));
    heroPosters = rawPosters || [];
    systemSetting = rawSetting || null;
    venueMaps = buildVenueMapsLookup(rawVenues || []);

    funMatches = rawFunMatches;
    communityMembers = activeMembers;
    allFunMatchEvents = events;
  } catch (error) {
    console.error('Error fetching home page data:', error);
  }

  // 1. Process Main Squad Data
  const matchesWithStatus = matches.map((m: any) => ({
    ...m,
    manualClock: manualClocks[m.id] || null,
    computedStatus: getDynamicMatchStatus(m, manualClocks[m.id] || null),
  }));

  const liveMatch = matchesWithStatus.find((m: any) => m.computedStatus === 'live');
  const upcomingMatch = matchesWithStatus
    .filter((m: any) => m.computedStatus === 'scheduled')
    .sort((a: any, b: any) => new Date(a.matchDate).getTime() - new Date(b.matchDate).getTime())[0];
  const lastFinishedMatch = matchesWithStatus
    .filter((m: any) => m.computedStatus === 'finished')
    .sort((a: any, b: any) => new Date(b.matchDate).getTime() - new Date(a.matchDate).getTime())[0];

  const nextMatch = liveMatch || upcomingMatch || lastFinishedMatch || matchesWithStatus[0];
  const featuredStatus = nextMatch ? getDynamicMatchStatus(nextMatch, nextMatch.manualClock) : 'scheduled';

  const finishedMatches = matchesWithStatus.filter((m: any) => m.computedStatus === 'finished');
  const totalFinished = finishedMatches.length;

  let wins = 0;
  let draws = 0;
  let losses = 0;
  let totalGoals = 0;
  let concededGoals = 0;

  finishedMatches.forEach((m: any) => {
    const marinersScore = m.isHome ? m.homeScore : m.awayScore;
    const opponentScore = m.isHome ? m.awayScore : m.homeScore;

    if (marinersScore !== null && opponentScore !== null) {
      totalGoals += marinersScore;
      concededGoals += opponentScore;

      if (marinersScore > opponentScore) {
        wins++;
      } else if (marinersScore === opponentScore) {
        draws++;
      } else {
        losses++;
      }
    }
  });

  const winRate = totalFinished > 0 ? Math.round((wins / totalFinished) * 100) : 0;

  // 2. Process Soccer Community Data
  const allSortedFunMatches = [...funMatches].sort(
    (a: any, b: any) => new Date(a.matchDate).getTime() - new Date(b.matchDate).getTime()
  );
  const funMatchesWithMatchday = funMatches.map((fm: any) => ({
    ...fm,
    computedStatus: getDynamicFunMatchStatus(fm),
    matchday: allSortedFunMatches.findIndex((m: any) => m.id === fm.id) + 1,
  }));

  const liveFunMatch = funMatchesWithMatchday.find((fm: any) => fm.computedStatus === 'live');
  const upcomingFunMatch = funMatchesWithMatchday
    .filter((fm: any) => fm.computedStatus === 'scheduled')
    .sort((a: any, b: any) => new Date(a.matchDate).getTime() - new Date(b.matchDate).getTime())[0];
  const lastFinishedFunMatch = funMatchesWithMatchday
    .filter((fm: any) => fm.computedStatus === 'finished')
    .sort((a: any, b: any) => new Date(b.matchDate).getTime() - new Date(a.matchDate).getTime())[0];

  const nextFunMatch = liveFunMatch || upcomingFunMatch || lastFinishedFunMatch || funMatchesWithMatchday[0] || null;

  const finishedFunMatches = funMatchesWithMatchday
    .filter((fm: any) => fm.computedStatus === 'finished')
    .sort((a: any, b: any) => new Date(b.matchDate).getTime() - new Date(a.matchDate).getTime());

  const recentFunMatches = finishedFunMatches.slice(0, 3);

  // Calculate Community Goals & Top Scorer
  const totalCommunityGoals = funMatches.reduce((acc, fm) => acc + (fm.teamAScore || 0) + (fm.teamBScore || 0), 0);

  // Member goal counter
  const memberGoalCounts: Record<string, { name: string; count: number }> = {};
  communityMembers.forEach((m) => {
    memberGoalCounts[m.id] = { name: m.nickname || m.fullName, count: m.goals || 0 };
  });

  allFunMatchEvents.forEach((e) => {
    if (e.memberId && memberGoalCounts[e.memberId]) {
      memberGoalCounts[e.memberId].count += 1;
    }
  });

  let topScorerName = 'Belum Ada';
  let topScorerGoals = 0;
  Object.values(memberGoalCounts).forEach((item) => {
    if (item.count > topScorerGoals) {
      topScorerGoals = item.count;
      topScorerName = item.name;
    }
  });

  const activeSeason = seasons.find((s: any) => Boolean(s.isCurrent))?.name || (seasons.length > 0 ? seasons[0]?.name : '');

  const mainSquadData = {
    nextMatch,
    featuredStatus,
    finishedMatches,
    winRate,
    totalFinished,
    wins,
    draws,
    losses,
    totalGoals,
    concededGoals,
    featuredPlayers,
    articles,
    seasons,
    allMatches: matchesWithStatus,
    allPlayers: featuredPlayers,
    defaultSelectedSeason: activeSeason,
    venueMaps,
    competitionLogos,
  };

  const communityData = {
    nextFunMatch,
    recentFunMatches,
    communityMembers,
    totalMembers: communityMembers.length,
    totalFunMatches: funMatches.length,
    totalCommunityGoals,
    topScorerName,
    topScorerGoals,
  };

  return (
    <HomeClientView
      mainSquadData={mainSquadData}
      communityData={communityData}
      heroPosters={heroPosters}
      systemSetting={systemSetting}
    />
  );
}
