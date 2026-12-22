import crypto from 'crypto';
import { prisma } from './db';
import {
  CompetitionTeam,
  CompetitionExternalMatch,
  CompetitionHubData,
  slugifyCompetitionName,
} from './competitionHubUtils';

export * from './competitionHubUtils';

let compHubTableEnsured = false;

function isPostgresEnv(): boolean {
  const dbUrl = process.env.DATABASE_URL || '';
  return (
    dbUrl.startsWith('postgresql://') ||
    dbUrl.startsWith('postgres://') ||
    Boolean(process.env.VERCEL)
  );
}

export async function ensureCompetitionHubTable(): Promise<void> {
  if (compHubTableEnsured) return;

  try {
    if (isPostgresEnv()) {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "CompetitionHubData" (
          "competitionId" TEXT PRIMARY KEY,
          "logoUrl" TEXT,
          "teamsJson" TEXT NOT NULL DEFAULT '[]',
          "externalMatchesJson" TEXT NOT NULL DEFAULT '[]',
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `);
    } else {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "CompetitionHubData" (
          "competitionId" TEXT PRIMARY KEY,
          "logoUrl" TEXT,
          "teamsJson" TEXT NOT NULL DEFAULT '[]',
          "externalMatchesJson" TEXT NOT NULL DEFAULT '[]',
          "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `);
    }
    compHubTableEnsured = true;
  } catch (err) {
    console.warn('ensureCompetitionHubTable error:', err);
  }
}

function safeParseJson<T>(raw: any, fallback: T): T {
  if (!raw) return fallback;
  if (typeof raw !== 'string') return raw as T;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function getCompetitionHubData(competitionId: string): Promise<CompetitionHubData> {
  await ensureCompetitionHubTable();
  try {
    const rows = await prisma
      .$queryRawUnsafe<any[]>(
        `SELECT * FROM "CompetitionHubData" WHERE "competitionId" = $1 LIMIT 1`,
        competitionId
      )
      .catch(async () => {
        return prisma.$queryRawUnsafe<any[]>(
          `SELECT * FROM "CompetitionHubData" WHERE "competitionId" = ? LIMIT 1`,
          competitionId
        );
      });

    if (rows && rows.length > 0) {
      const r = rows[0];
      return {
        competitionId: String(r.competitionId),
        logoUrl: r.logoUrl ? String(r.logoUrl) : null,
        teams: safeParseJson<CompetitionTeam[]>(r.teamsJson, []),
        externalMatches: safeParseJson<CompetitionExternalMatch[]>(r.externalMatchesJson, []),
        updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : new Date().toISOString(),
      };
    }
  } catch (err) {
    console.warn('getCompetitionHubData error:', err);
  }

  return {
    competitionId,
    logoUrl: null,
    teams: [],
    externalMatches: [],
    updatedAt: new Date().toISOString(),
  };
}

export async function getAllCompetitionHubLogos(): Promise<
  Record<string, { logoUrl: string | null; externalMatchCount: number; teamCount: number }>
> {
  await ensureCompetitionHubTable();
  const map: Record<
    string,
    { logoUrl: string | null; externalMatchCount: number; teamCount: number }
  > = {};
  try {
    const rows = await prisma.$queryRawUnsafe<any[]>(
      `SELECT "competitionId", "logoUrl", "teamsJson", "externalMatchesJson" FROM "CompetitionHubData"`
    );
    for (const r of rows || []) {
      const teams = safeParseJson<CompetitionTeam[]>(r.teamsJson, []);
      const extMatches = safeParseJson<CompetitionExternalMatch[]>(r.externalMatchesJson, []);
      map[String(r.competitionId)] = {
        logoUrl: r.logoUrl ? String(r.logoUrl) : null,
        externalMatchCount: extMatches.length,
        teamCount: teams.length,
      };
    }
  } catch (err) {
    console.warn('getAllCompetitionHubLogos error:', err);
  }
  return map;
}

export async function getCompetitionLogosLookup(): Promise<Record<string, string>> {
  const lookup: Record<string, string> = {};
  try {
    const [comps, hubMap] = await Promise.all([
      prisma.competition.findMany({
        select: { id: true, name: true, slug: true, season: true },
        orderBy: [{ season: 'desc' }, { createdAt: 'desc' }],
      }),
      getAllCompetitionHubLogos(),
    ]);

    for (const c of comps) {
      const logo = hubMap[c.id]?.logoUrl;
      if (!logo) continue;
      lookup[`id:${c.id}`] = logo;
      if (c.slug) lookup[`slug:${c.slug.trim().toLowerCase()}`] = logo;
      const nameSlug = slugifyCompetitionName(c.name);
      const yr = c.season ? c.season.match(/\d{4}/)?.[0] || c.season.trim() : '';
      if (yr && !lookup[`name:${nameSlug}::${yr}`]) {
        lookup[`name:${nameSlug}::${yr}`] = logo;
      }
      if (!lookup[`name:${nameSlug}`]) {
        lookup[`name:${nameSlug}`] = logo;
      }
    }
  } catch (err) {
    console.warn('getCompetitionLogosLookup error:', err);
  }
  return lookup;
}

export async function saveCompetitionHubData(
  competitionId: string,
  payload: {
    logoUrl?: string | null;
    teams?: CompetitionTeam[];
    externalMatches?: CompetitionExternalMatch[];
  }
): Promise<CompetitionHubData> {
  await ensureCompetitionHubTable();
  const existing = await getCompetitionHubData(competitionId);
  const logoUrl = payload.logoUrl !== undefined ? payload.logoUrl || null : existing.logoUrl;
  const teams = (payload.teams !== undefined ? payload.teams : existing.teams)
    .map((t) => ({
      id: t.id || crypto.randomUUID(),
      name: String(t.name || '').trim(),
      logoUrl: t.logoUrl ? String(t.logoUrl).trim() : null,
      isOurClub: Boolean(t.isOurClub),
    }))
    .filter((t) => t.name.length > 0);

  const externalMatches = (
    payload.externalMatches !== undefined ? payload.externalMatches : existing.externalMatches
  )
    .map((m, idx) => ({
      id: m.id || crypto.randomUUID(),
      stage: String(m.stage || '').trim() || 'MATCH 1',
      matchDate: String(m.matchDate || new Date().toISOString()),
      homeTeamId: m.homeTeamId || null,
      homeTeamName: String(m.homeTeamName || '').trim(),
      homeTeamLogo: m.homeTeamLogo ? String(m.homeTeamLogo).trim() : null,
      awayTeamId: m.awayTeamId || null,
      awayTeamName: String(m.awayTeamName || '').trim(),
      awayTeamLogo: m.awayTeamLogo ? String(m.awayTeamLogo).trim() : null,
      status: (m.status === 'finished' ? 'finished' : 'scheduled') as 'scheduled' | 'finished',
      homeScore:
        m.homeScore !== null && m.homeScore !== undefined && String(m.homeScore) !== ''
          ? Number(m.homeScore)
          : null,
      awayScore:
        m.awayScore !== null && m.awayScore !== undefined && String(m.awayScore) !== ''
          ? Number(m.awayScore)
          : null,
      venue: m.venue ? String(m.venue).trim() : null,
      bracketOrder: typeof m.bracketOrder === 'number' ? m.bracketOrder : idx,
    }))
    .filter((m) => m.homeTeamName && m.awayTeamName);

  const teamsJson = JSON.stringify(teams);
  const externalMatchesJson = JSON.stringify(externalMatches);
  const nowIso = new Date().toISOString();

  if (isPostgresEnv()) {
    await prisma.$executeRawUnsafe(
      `INSERT INTO "CompetitionHubData" ("competitionId", "logoUrl", "teamsJson", "externalMatchesJson", "updatedAt")
       VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)
       ON CONFLICT ("competitionId") DO UPDATE SET
         "logoUrl" = EXCLUDED."logoUrl",
         "teamsJson" = EXCLUDED."teamsJson",
         "externalMatchesJson" = EXCLUDED."externalMatchesJson",
         "updatedAt" = CURRENT_TIMESTAMP`,
      competitionId,
      logoUrl,
      teamsJson,
      externalMatchesJson
    );
  } else {
    await prisma.$executeRawUnsafe(
      `INSERT INTO "CompetitionHubData" ("competitionId", "logoUrl", "teamsJson", "externalMatchesJson", "updatedAt")
       VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
       ON CONFLICT ("competitionId") DO UPDATE SET
         "logoUrl" = excluded."logoUrl",
         "teamsJson" = excluded."teamsJson",
         "externalMatchesJson" = excluded."externalMatchesJson",
         "updatedAt" = CURRENT_TIMESTAMP`,
      competitionId,
      logoUrl,
      teamsJson,
      externalMatchesJson
    );
  }

  return {
    competitionId,
    logoUrl,
    teams,
    externalMatches,
    updatedAt: nowIso,
  };
}
