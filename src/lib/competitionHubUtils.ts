export type NormalizedCompetitionMode = 'LEAGUE' | 'TOURNAMENT' | 'FRIENDLY';

export interface CompetitionTeam {
  id: string;
  name: string;
  logoUrl?: string | null;
  isOurClub?: boolean;
}

export interface CompetitionExternalMatch {
  id: string;
  stage: string;
  matchDate: string;
  homeTeamId?: string | null;
  homeTeamName: string;
  homeTeamLogo?: string | null;
  awayTeamId?: string | null;
  awayTeamName: string;
  awayTeamLogo?: string | null;
  status: 'scheduled' | 'finished';
  homeScore: number | null;
  awayScore: number | null;
  venue?: string | null;
  bracketOrder?: number;
}

export interface CompetitionHubData {
  competitionId: string;
  logoUrl: string | null;
  teams: CompetitionTeam[];
  externalMatches: CompetitionExternalMatch[];
  updatedAt: string;
}

export interface UnifiedCompetitionMatch {
  id: string;
  isOurMatch: boolean;
  ourMatchId?: string;
  isHomeOurTeam?: boolean;
  stage: string;
  matchDate: string;
  homeTeamName: string;
  homeTeamLogo: string;
  awayTeamName: string;
  awayTeamLogo: string;
  status: 'scheduled' | 'live' | 'finished';
  homeScore: number | null;
  awayScore: number | null;
  bracketOrder?: number;
}

export interface StandingsRow {
  rank: number;
  teamKey: string;
  teamName: string;
  logoUrl: string;
  isOurClub: boolean;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDiff: number;
  points: number;
}

export const TOURNAMENT_STAGE_PRESETS = [
  '32 Besar',
  '16 Besar',
  'Perempat Final',
  'Semi Final',
  'Perebutan Juara 3',
  'Final',
  'Fase Grup',
];

export const LEAGUE_STAGE_PRESETS = Array.from({ length: 30 }, (_, i) => `Match ${i + 1}`);

export function slugifyCompetitionName(name: string): string {
  return (
    (name || 'friendly')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || 'friendly'
  );
}

export function resolveCompetitionLogo(
  lookup: Record<string, string> | undefined | null,
  info: {
    competitionId?: string | null;
    slug?: string | null;
    name?: string | null;
    season?: string | number | null;
  }
): string | null {
  if (!lookup) return null;
  if (info.competitionId && lookup[`id:${info.competitionId}`]) {
    return lookup[`id:${info.competitionId}`];
  }
  if (info.slug && lookup[`slug:${info.slug.trim().toLowerCase()}`]) {
    return lookup[`slug:${info.slug.trim().toLowerCase()}`];
  }
  const nameSlug = slugifyCompetitionName(info.name || 'FRIENDLY');
  const yr = info.season
    ? String(info.season).match(/\d{4}/)?.[0] || String(info.season).trim()
    : '';
  if (yr && lookup[`name:${nameSlug}::${yr}`]) {
    return lookup[`name:${nameSlug}::${yr}`];
  }
  if (lookup[`name:${nameSlug}`]) {
    return lookup[`name:${nameSlug}`];
  }
  return null;
}

export function normalizeCompetitionMode(
  type?: string | null,
  name?: string | null
): NormalizedCompetitionMode {
  const cleanType = (type || '').trim().toLowerCase();
  const cleanName = (name || '').trim().toLowerCase();

  if (cleanType.includes('friendly') || cleanType.includes('persahabatan') || cleanName === 'friendly') {
    return 'FRIENDLY';
  }
  if (cleanType.includes('liga') || cleanType.includes('league')) {
    return 'LEAGUE';
  }
  if (
    cleanType.includes('turnamen') ||
    cleanType.includes('tournament') ||
    cleanType.includes('cup') ||
    cleanType.includes('piala')
  ) {
    return 'TOURNAMENT';
  }
  return 'TOURNAMENT';
}

export function normalizeTeamKey(name: string): string {
  return (name || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function normalizeStageLabel(
  stage: string | null | undefined,
  mode: NormalizedCompetitionMode,
  matchday?: number | null
): string {
  const raw = (stage || '').trim();
  if (!raw) {
    if (mode === 'LEAGUE') return `MATCH ${matchday || 1}`;
    if (mode === 'FRIENDLY') return `MATCHDAY ${matchday || 1}`;
    return 'PERTANDINGAN';
  }

  const upper = raw.toUpperCase().replace(/\s+/g, ' ');
  if (mode === 'LEAGUE') {
    const mdMatch = upper.match(/^(?:MATCHDAY|MATCH|PEKAN|WEEK|MD)\s*#?\s*(\d+)$/);
    if (mdMatch) {
      return `MATCH ${parseInt(mdMatch[1], 10)}`;
    }
  }

  if (mode === 'TOURNAMENT') {
    if (upper.includes('32')) return '32 BESAR';
    if (upper.includes('16')) return '16 BESAR';
    if (upper.includes('PEREMPAT') || upper.includes('QUARTER') || upper === '8 BESAR' || upper === 'QF')
      return 'PEREMPAT FINAL';
    if (upper.includes('SEMI') || upper === 'SF') return 'SEMI FINAL';
    if (
      upper.includes('JUARA 3') ||
      upper.includes('3RD') ||
      upper.includes('TEMPAT KETIGA') ||
      upper.includes('PEREBUTAN')
    )
      return 'PEREBUTAN JUARA 3';
    if (upper === 'FINAL' || upper === 'GRAND FINAL') return 'FINAL';
  }

  return upper;
}

export function getStageSortOrder(stage: string, mode: NormalizedCompetitionMode): number {
  const upper = (stage || '').trim().toUpperCase();

  if (mode === 'TOURNAMENT') {
    if (upper.includes('GRUP') || upper.includes('GROUP') || upper.includes('PENYISIHAN')) return 5;
    if (upper.includes('64')) return 10;
    if (upper.includes('32')) return 20;
    if (upper.includes('16')) return 30;
    if (upper.includes('PEREMPAT') || upper.includes('QUARTER') || upper === '8 BESAR' || upper === 'QF')
      return 40;
    if (upper.includes('SEMI') || upper === 'SF') return 50;
    if (upper.includes('JUARA 3') || upper.includes('3RD') || upper.includes('TEMPAT KETIGA')) return 55;
    if (upper === 'FINAL' || upper === 'GRAND FINAL') return 60;
    const numMatch = upper.match(/(\d+)/);
    return numMatch ? 100 + parseInt(numMatch[1], 10) : 99;
  }

  const numMatch = upper.match(/(\d+)/);
  if (numMatch) {
    return parseInt(numMatch[1], 10);
  }
  return 9999;
}

/**
 * FIFA Standard Standings Calculator
 * 1. Points (Win=3, Draw=1, Loss=0)
 * 2. Head-to-Head (H2H) results among the tied teams in this competition (H2H Pts -> H2H GD -> H2H GF)
 * 3. Overall Goal Difference (GA = GF - GC)
 * 4. Overall Goals Scored (Productivity / GF)
 * 5. Alphabetical Team Name
 */
export function calculateFifaStandings(
  registeredTeams: CompetitionTeam[],
  allMatches: UnifiedCompetitionMatch[],
  ourTeamName: string,
  ourTeamLogo: string
): StandingsRow[] {
  const ourKey = normalizeTeamKey(ourTeamName);
  const teamMap = new Map<string, StandingsRow>();

  const ensureTeam = (name: string, logo?: string | null, isOurClubFlag?: boolean) => {
    const cleanName = (name || '').trim();
    if (!cleanName) return;
    const key = normalizeTeamKey(cleanName);
    const isOurs = Boolean(isOurClubFlag || (ourKey && key === ourKey));
    const existing = teamMap.get(key);
    if (!existing) {
      teamMap.set(key, {
        rank: 0,
        teamKey: key,
        teamName: isOurs ? ourTeamName : cleanName,
        logoUrl: (isOurs ? ourTeamLogo : logo) || '/defaultteam.webp',
        isOurClub: isOurs,
        played: 0,
        won: 0,
        drawn: 0,
        lost: 0,
        goalsFor: 0,
        goalsAgainst: 0,
        goalDiff: 0,
        points: 0,
      });
    } else {
      if (isOurs) {
        existing.isOurClub = true;
        existing.teamName = ourTeamName;
        if (ourTeamLogo) existing.logoUrl = ourTeamLogo;
      } else if (logo && logo !== '/defaultteam.webp' && existing.logoUrl === '/defaultteam.webp') {
        existing.logoUrl = logo;
      }
    }
  };

  if (ourTeamName) ensureTeam(ourTeamName, ourTeamLogo, true);
  for (const t of registeredTeams || []) {
    ensureTeam(t.name, t.logoUrl, t.isOurClub);
  }

  const finishedMatches = (allMatches || []).filter(
    (m) =>
      m.status === 'finished' &&
      m.homeScore !== null &&
      m.awayScore !== null &&
      !isNaN(Number(m.homeScore)) &&
      !isNaN(Number(m.awayScore))
  );

  for (const m of allMatches || []) {
    ensureTeam(m.homeTeamName, m.homeTeamLogo, m.isOurMatch && m.isHomeOurTeam === true);
    ensureTeam(m.awayTeamName, m.awayTeamLogo, m.isOurMatch && m.isHomeOurTeam === false);
  }

  for (const m of finishedMatches) {
    const hKey = normalizeTeamKey(m.homeTeamName);
    const aKey = normalizeTeamKey(m.awayTeamName);
    const home = teamMap.get(hKey);
    const away = teamMap.get(aKey);
    if (!home || !away || hKey === aKey) continue;

    const hs = Number(m.homeScore);
    const as = Number(m.awayScore);

    home.played += 1;
    away.played += 1;
    home.goalsFor += hs;
    home.goalsAgainst += as;
    away.goalsFor += as;
    away.goalsAgainst += hs;

    if (hs > as) {
      home.won += 1;
      home.points += 3;
      away.lost += 1;
    } else if (hs < as) {
      away.won += 1;
      away.points += 3;
      home.lost += 1;
    } else {
      home.drawn += 1;
      away.drawn += 1;
      home.points += 1;
      away.points += 1;
    }
  }

  for (const row of teamMap.values()) {
    row.goalDiff = row.goalsFor - row.goalsAgainst;
  }

  const allRows = Array.from(teamMap.values());

  const computeH2HStats = (keys: Set<string>) => {
    const stats = new Map<string, { pts: number; gd: number; gf: number; played: number }>();
    for (const k of keys) {
      stats.set(k, { pts: 0, gd: 0, gf: 0, played: 0 });
    }
    for (const m of finishedMatches) {
      const hKey = normalizeTeamKey(m.homeTeamName);
      const aKey = normalizeTeamKey(m.awayTeamName);
      if (!keys.has(hKey) || !keys.has(aKey) || hKey === aKey) continue;
      const hs = Number(m.homeScore);
      const as = Number(m.awayScore);
      const h = stats.get(hKey)!;
      const a = stats.get(aKey)!;
      h.played += 1;
      a.played += 1;
      h.gf += hs;
      h.gd += hs - as;
      a.gf += as;
      a.gd += as - hs;
      if (hs > as) h.pts += 3;
      else if (hs < as) a.pts += 3;
      else {
        h.pts += 1;
        a.pts += 1;
      }
    }
    return stats;
  };

  const resolveTieGroup = (group: StandingsRow[], depth = 0): StandingsRow[] => {
    if (group.length <= 1) return group;

    const keySet = new Set(group.map((g) => g.teamKey));
    const h2h = computeH2HStats(keySet);

    let hasAnyH2H = false;
    for (const st of h2h.values()) {
      if (st.played > 0) {
        hasAnyH2H = true;
        break;
      }
    }

    if (hasAnyH2H && depth < 3) {
      const buckets = new Map<string, StandingsRow[]>();
      for (const row of group) {
        const s = h2h.get(row.teamKey)!;
        const sig = `${s.pts}|${s.gd}|${s.gf}`;
        const list = buckets.get(sig) || [];
        list.push(row);
        buckets.set(sig, list);
      }

      if (buckets.size > 1) {
        const sortedBuckets = Array.from(buckets.entries()).sort(([sigA], [sigB]) => {
          const [pA, gdA, gfA] = sigA.split('|').map(Number);
          const [pB, gdB, gfB] = sigB.split('|').map(Number);
          if (pB !== pA) return pB - pA;
          if (gdB !== gdA) return gdB - gdA;
          return gfB - gfA;
        });

        const resolved: StandingsRow[] = [];
        for (const [, subGroup] of sortedBuckets) {
          resolved.push(...resolveTieGroup(subGroup, depth + 1));
        }
        return resolved;
      }
    }

    return [...group].sort((a, b) => {
      if (b.goalDiff !== a.goalDiff) return b.goalDiff - a.goalDiff;
      if (b.goalsFor !== a.goalsFor) return b.goalsFor - a.goalsFor;
      return a.teamName.localeCompare(b.teamName);
    });
  };

  const pointsMap = new Map<number, StandingsRow[]>();
  for (const row of allRows) {
    const arr = pointsMap.get(row.points) || [];
    arr.push(row);
    pointsMap.set(row.points, arr);
  }

  const sortedPointValues = Array.from(pointsMap.keys()).sort((a, b) => b - a);
  const finalSorted: StandingsRow[] = [];

  for (const pts of sortedPointValues) {
    finalSorted.push(...resolveTieGroup(pointsMap.get(pts) || [], 0));
  }

  return finalSorted.map((row, idx) => ({
    ...row,
    rank: idx + 1,
  }));
}
