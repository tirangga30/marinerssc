import crypto from 'crypto';
import { prisma } from './db';
import { extractYoutubeId, normalizeYoutubeUrl } from './videoUtils';
import { parseMatchIds, serializeMatchIds } from './matchLinks';

export * from './videoUtils';

export interface MatchVideoItem {
  id: string;
  title: string;
  youtubeUrl: string;
  youtubeId: string | null;
  matchId: string | null;
  matchIds: string[];
  publishedAt: string;
  createdAt: string;
  updatedAt: string;
}

let matchVideoTableEnsured = false;

function isPostgresEnv(): boolean {
  const dbUrl = process.env.DATABASE_URL || '';
  return (
    dbUrl.startsWith('postgresql://') ||
    dbUrl.startsWith('postgres://') ||
    Boolean(process.env.VERCEL)
  );
}

export async function ensureMatchVideoTable(): Promise<void> {
  if (matchVideoTableEnsured) return;

  try {
    if (isPostgresEnv()) {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "MatchVideo" (
          "id" TEXT PRIMARY KEY,
          "title" TEXT NOT NULL,
          "youtubeUrl" TEXT NOT NULL,
          "youtubeId" TEXT,
          "matchId" TEXT,
          "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `);
    } else {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "MatchVideo" (
          "id" TEXT PRIMARY KEY,
          "title" TEXT NOT NULL,
          "youtubeUrl" TEXT NOT NULL,
          "youtubeId" TEXT,
          "matchId" TEXT,
          "publishedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `);
    }
    matchVideoTableEnsured = true;
  } catch (err) {
    console.warn('ensureMatchVideoTable error:', err);
  }
}

function mapVideoRow(r: any): MatchVideoItem {
  const ytUrl = String(r.youtubeUrl || '');
  const rawMatchId = r.matchId ? String(r.matchId) : null;
  return {
    id: String(r.id),
    title: String(r.title || ''),
    youtubeUrl: ytUrl,
    youtubeId: r.youtubeId ? String(r.youtubeId) : extractYoutubeId(ytUrl),
    matchId: rawMatchId,
    matchIds: parseMatchIds(rawMatchId),
    publishedAt: r.publishedAt ? new Date(r.publishedAt).toISOString() : new Date().toISOString(),
    createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : new Date().toISOString(),
    updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : new Date().toISOString(),
  };
}

export async function getAllMatchVideos(): Promise<MatchVideoItem[]> {
  await ensureMatchVideoTable();
  try {
    const rows = await prisma.$queryRawUnsafe<any[]>(
      `SELECT * FROM "MatchVideo" ORDER BY "publishedAt" DESC, "createdAt" DESC`
    );
    return (rows || []).map(mapVideoRow);
  } catch (err) {
    console.warn('getAllMatchVideos error:', err);
    return [];
  }
}

export async function getVideosByMatchId(matchId: string): Promise<MatchVideoItem[]> {
  if (!matchId) return [];
  await ensureMatchVideoTable();
  try {
    const rows = await prisma.$queryRawUnsafe<any[]>(
      `SELECT * FROM "MatchVideo" WHERE "matchId" IS NOT NULL ORDER BY "publishedAt" DESC, "createdAt" DESC`
    );
    return (rows || [])
      .map(mapVideoRow)
      .filter((v) => v.matchIds.includes(matchId));
  } catch (err) {
    console.warn('getVideosByMatchId error:', err);
    return [];
  }
}

export async function saveMatchVideo(input: {
  id?: string | null;
  title: string;
  youtubeUrl: string;
  matchId?: string | null;
  matchIds?: string[] | null;
  publishedAt?: string | Date | null;
}): Promise<{ video: MatchVideoItem; previousMatchIds: string[] }> {
  await ensureMatchVideoTable();
  const id = input.id && input.id.trim() ? input.id.trim() : crypto.randomUUID();
  const title = input.title.trim();
  const youtubeUrl = normalizeYoutubeUrl(input.youtubeUrl);
  const youtubeId = extractYoutubeId(youtubeUrl);
  const nextMatchIds = parseMatchIds(
    input.matchIds !== undefined ? input.matchIds : input.matchId
  );
  const matchId = serializeMatchIds(nextMatchIds);
  const pubDate = input.publishedAt ? new Date(input.publishedAt) : new Date();
  const publishedAtIso = isNaN(pubDate.getTime()) ? new Date().toISOString() : pubDate.toISOString();

  let previousMatchIds: string[] = [];
  if (input.id && input.id.trim()) {
    try {
      const prevRows = await prisma.$queryRawUnsafe<any[]>(
        `SELECT "matchId" FROM "MatchVideo" WHERE "id" = $1 LIMIT 1`,
        id
      ).catch(async () => {
        return prisma.$queryRawUnsafe<any[]>(
          `SELECT "matchId" FROM "MatchVideo" WHERE "id" = ? LIMIT 1`,
          id
        );
      });
      if (prevRows?.[0]?.matchId) {
        previousMatchIds = parseMatchIds(String(prevRows[0].matchId));
      }
    } catch {}
  }

  if (isPostgresEnv()) {
    await prisma.$executeRawUnsafe(
      `INSERT INTO "MatchVideo" ("id", "title", "youtubeUrl", "youtubeId", "matchId", "publishedAt", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, $6::timestamp, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
       ON CONFLICT ("id") DO UPDATE SET
         "title" = EXCLUDED."title",
         "youtubeUrl" = EXCLUDED."youtubeUrl",
         "youtubeId" = EXCLUDED."youtubeId",
         "matchId" = EXCLUDED."matchId",
         "publishedAt" = EXCLUDED."publishedAt",
         "updatedAt" = CURRENT_TIMESTAMP`,
      id,
      title,
      youtubeUrl,
      youtubeId,
      matchId,
      publishedAtIso
    );
  } else {
    await prisma.$executeRawUnsafe(
      `INSERT INTO "MatchVideo" ("id", "title", "youtubeUrl", "youtubeId", "matchId", "publishedAt", "createdAt", "updatedAt")
       VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
       ON CONFLICT ("id") DO UPDATE SET
         "title" = excluded."title",
         "youtubeUrl" = excluded."youtubeUrl",
         "youtubeId" = excluded."youtubeId",
         "matchId" = excluded."matchId",
         "publishedAt" = excluded."publishedAt",
         "updatedAt" = CURRENT_TIMESTAMP`,
      id,
      title,
      youtubeUrl,
      youtubeId,
      matchId,
      publishedAtIso
    );
  }

  return {
    video: {
      id,
      title,
      youtubeUrl,
      youtubeId,
      matchId,
      matchIds: nextMatchIds,
      publishedAt: publishedAtIso,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    previousMatchIds,
  };
}

export async function deleteMatchVideo(id: string): Promise<{ deletedMatchIds: string[] }> {
  await ensureMatchVideoTable();
  let deletedMatchIds: string[] = [];
  try {
    const existing = await prisma.$queryRawUnsafe<any[]>(
      `SELECT "matchId" FROM "MatchVideo" WHERE "id" = $1 LIMIT 1`,
      id
    ).catch(async () => {
      return prisma.$queryRawUnsafe<any[]>(
        `SELECT "matchId" FROM "MatchVideo" WHERE "id" = ? LIMIT 1`,
        id
      );
    });
    if (existing?.[0]?.matchId) {
      deletedMatchIds = parseMatchIds(String(existing[0].matchId));
    }
  } catch {}

  if (isPostgresEnv()) {
    await prisma.$executeRawUnsafe(`DELETE FROM "MatchVideo" WHERE "id" = $1`, id);
  } else {
    await prisma.$executeRawUnsafe(`DELETE FROM "MatchVideo" WHERE "id" = ?`, id);
  }
  return { deletedMatchIds };
}
