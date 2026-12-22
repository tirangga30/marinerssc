import React from 'react';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/db';
import { ensureDbColumns } from '@/lib/dbMigrations';
import {
  UnifiedCompetitionMatch,
  calculateFifaStandings,
  getCompetitionHubData,
  getCompetitionLogosLookup,
  normalizeCompetitionMode,
  normalizeStageLabel,
  resolveCompetitionLogo,
  slugifyCompetitionName,
} from '@/lib/competitionHub';
import CompetitionHubClient from '@/components/CompetitionHubClient';

export const dynamic = 'force-dynamic';
export const revalidate = 30;

function extractSeasonYear(seasonName?: string | null, matchDate?: Date | string | null): string {
  if (seasonName) {
    const m = seasonName.match(/\d{4}/);
    if (m) return m[0];
    return seasonName.trim();
  }
  if (matchDate) {
    const d = new Date(matchDate);
    if (!isNaN(d.getTime())) return String(d.getFullYear());
  }
  return String(new Date().getFullYear());
}

function getMatchComputedStatus(m: any): 'scheduled' | 'live' | 'finished' {
  if (!m) return 'scheduled';
  if (m.status === 'finished') return 'finished';
  const hasFulltime = Array.isArray(m.events) && m.events.some((e: any) => e.type === 'fulltime');
  if (hasFulltime) return 'finished';
  const hasScore =
    m.homeScore !== null &&
    m.awayScore !== null &&
    m.homeScore !== undefined &&
    m.awayScore !== undefined;
  const now = new Date();
  const start = new Date(m.matchDate);
  if (isNaN(start.getTime())) return hasScore ? 'finished' : 'scheduled';

  if (m.isLiveEnabled !== false) {
    if (now >= start) return 'live';
    return 'scheduled';
  }
  const durationMinutes = m.duration || 60;
  const end = new Date(start.getTime() + durationMinutes * 60 * 1000);
  if (now < start) return 'scheduled';
  if (now >= start && now <= end) return 'live';
  return 'finished';
}

export default async function CompetitionDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams?: Promise<{ season?: string }>;
}) {
  const { slug: rawSlug } = await params;
  const sp = searchParams ? await searchParams : undefined;
  const requestedSeason = (sp?.season || '').trim();
  const decodedSlug = decodeURIComponent(rawSlug || '').trim().toLowerCase();

  await ensureDbColumns().catch(() => {});

  const [allCompetitions, allOurMatches, systemSetting] = await Promise.all([
    prisma.competition.findMany({
      orderBy: [{ season: 'desc' }, { createdAt: 'desc' }],
    }),
    prisma.footballMatch.findMany({
      include: { events: { select: { type: true } } },
      orderBy: { matchDate: 'asc' },
    }),
    (prisma as any).systemSetting.findUnique({ where: { id: 'default' } }).catch(() => null),
  ]);

  const ourTeamName = systemSetting?.teamName || 'TEAM';
  const ourTeamLogo = systemSetting?.teamLogo || '/defaultteam.webp';

  // 1. Try exact slug match in Competition table
  let targetComp = allCompetitions.find(
    (c) => (c.slug || '').trim().toLowerCase() === decodedSlug
  );

  // 2. Try matching by slugified competition name (respecting requestedSeason if provided)
  if (!targetComp) {
    const byName = allCompetitions.filter(
      (c) => slugifyCompetitionName(c.name) === decodedSlug
    );
    if (byName.length > 0) {
      targetComp =
        (requestedSeason
          ? byName.find(
              (c) =>
                (c.season || '').trim() === requestedSeason ||
                extractSeasonYear(c.season) === requestedSeason
            )
          : null) || byName[0];
    }
  }

  // 3. Fallback: Match competition name directly from FootballMatch (e.g., FRIENDLY without Competition record)
  const matchingRawMatches = allOurMatches.filter((m) => {
    const compName = (m.competition || 'FRIENDLY').trim();
    return slugifyCompetitionName(compName) === decodedSlug;
  });

  if (!targetComp && matchingRawMatches.length === 0 && decodedSlug !== 'friendly') {
    notFound();
  }

  // Determine canonical competition name
  const competitionName = (
    targetComp?.name ||
    matchingRawMatches[0]?.competition ||
    (decodedSlug === 'friendly' ? 'FRIENDLY' : decodedSlug.replace(/-/g, ' '))
  ).toUpperCase();

  const compNameSlug = slugifyCompetitionName(competitionName);

  // Gather ALL sibling Competition rows sharing the same competition name across seasons
  const siblingComps = allCompetitions.filter(
    (c) => slugifyCompetitionName(c.name) === compNameSlug
  );

  // Gather ALL distinct seasons/years where this competition exists (either in Competition table or FootballMatch)
  const seasonOptionMap = new Map<string, { season: string; href: string; comp?: (typeof allCompetitions)[number] }>();

  for (const c of siblingComps) {
    const yr = extractSeasonYear(c.season);
    if (!seasonOptionMap.has(yr)) {
      seasonOptionMap.set(yr, {
        season: yr,
        href: `/competitions/${encodeURIComponent(c.slug)}`,
        comp: c,
      });
    }
  }

  for (const m of allOurMatches) {
    if (slugifyCompetitionName(m.competition || 'FRIENDLY') !== compNameSlug) continue;
    const yr = extractSeasonYear(m.seasonName, m.matchDate);
    if (!seasonOptionMap.has(yr)) {
      seasonOptionMap.set(yr, {
        season: yr,
        href: `/competitions/${encodeURIComponent(compNameSlug)}?season=${encodeURIComponent(yr)}`,
      });
    }
  }

  const seasonOptionsSorted = Array.from(seasonOptionMap.values()).sort((a, b) =>
    b.season.localeCompare(a.season)
  );

  // Active season
  const activeSeason = requestedSeason
    ? extractSeasonYear(requestedSeason)
    : targetComp
    ? extractSeasonYear(targetComp.season)
    : seasonOptionsSorted[0]?.season || String(new Date().getFullYear());

  // If user requested a season that maps to a specific Competition record, use that record
  const activeCompRecord =
    siblingComps.find((c) => extractSeasonYear(c.season) === activeSeason) || targetComp || null;

  const mode = normalizeCompetitionMode(activeCompRecord?.type, competitionName);
  const [hubData, compLogosLookup] = await Promise.all([
    activeCompRecord ? getCompetitionHubData(activeCompRecord.id) : Promise.resolve(null),
    getCompetitionLogosLookup().catch(() => ({} as Record<string, string>)),
  ]);
  const resolvedCompLogo =
    hubData?.logoUrl ||
    resolveCompetitionLogo(compLogosLookup, {
      competitionId: activeCompRecord?.id,
      slug: activeCompRecord?.slug,
      name: competitionName,
      season: activeSeason,
    });

  // Filter our club's official matches for this competition + active season
  const ourSeasonMatches = allOurMatches.filter((m) => {
    if (activeCompRecord && m.competitionId === activeCompRecord.id) return true;
    const sameName = slugifyCompetitionName(m.competition || 'FRIENDLY') === compNameSlug;
    if (!sameName) return false;
    const mYear = extractSeasonYear(m.seasonName, m.matchDate);
    return mYear === activeSeason;
  });

  // Merge our official matches + external matches saved in CompetitionHubData
  const unifiedOur: UnifiedCompetitionMatch[] = ourSeasonMatches.map((m, idx) => {
    const computedStatus = getMatchComputedStatus(m);
    return {
      id: `our-${m.id}`,
      isOurMatch: true,
      ourMatchId: m.id,
      isHomeOurTeam: m.isHome,
      stage: normalizeStageLabel(m.stage, mode, idx + 1),
      matchDate: new Date(m.matchDate).toISOString(),
      homeTeamName: m.isHome ? ourTeamName : m.opponentName,
      homeTeamLogo: m.isHome ? ourTeamLogo : (m.opponentLogo || '/defaultteam.webp'),
      awayTeamName: !m.isHome ? ourTeamName : m.opponentName,
      awayTeamLogo: !m.isHome ? ourTeamLogo : (m.opponentLogo || '/defaultteam.webp'),
      status: computedStatus,
      homeScore: m.homeScore !== null && m.homeScore !== undefined ? Number(m.homeScore) : null,
      awayScore: m.awayScore !== null && m.awayScore !== undefined ? Number(m.awayScore) : null,
    };
  });

  const unifiedExternal: UnifiedCompetitionMatch[] =
    mode === 'FRIENDLY'
      ? []
      : (hubData?.externalMatches || []).map((em) => ({
          id: em.id,
          isOurMatch: false,
          stage: normalizeStageLabel(em.stage, mode),
          matchDate: em.matchDate,
          homeTeamName: em.homeTeamName,
          homeTeamLogo: em.homeTeamLogo || '/defaultteam.webp',
          awayTeamName: em.awayTeamName,
          awayTeamLogo: em.awayTeamLogo || '/defaultteam.webp',
          status: em.status === 'finished' ? 'finished' : 'scheduled',
          homeScore:
            em.homeScore !== null && em.homeScore !== undefined ? Number(em.homeScore) : null,
          awayScore:
            em.awayScore !== null && em.awayScore !== undefined ? Number(em.awayScore) : null,
          bracketOrder: em.bracketOrder,
        }));

  const allUnifiedMatches = [...unifiedOur, ...unifiedExternal];

  const standings =
    mode === 'LEAGUE'
      ? calculateFifaStandings(hubData?.teams || [], allUnifiedMatches, ourTeamName, ourTeamLogo)
      : [];

  return (
    <CompetitionHubClient
      competitionName={competitionName}
      seasonLabel={activeSeason}
      logoUrl={resolvedCompLogo}
      mode={mode}
      seasonOptions={seasonOptionsSorted.map((s) => ({ season: s.season, href: s.href }))}
      matches={allUnifiedMatches}
      standings={standings}
      ourTeamName={ourTeamName}
    />
  );
}
