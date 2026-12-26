import crypto from 'crypto';
import { prisma } from './db';

export interface VenueRecord {
  id: string;
  name: string;
  mapsUrl: string | null;
  weatherAdm4: string | null;
  weatherRegionName: string | null;
}

let venueSetupDone = false;

export function normalizeMapsUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-z0-9.-]+\.[a-z]{2,}/i.test(trimmed)) return `https://${trimmed}`;
  return null;
}

export async function ensureVenuesTableAndSeed(): Promise<void> {
  if (venueSetupDone) return;

  const dbUrl = process.env.DATABASE_URL || '';
  const isPostgres =
    dbUrl.startsWith('postgresql://') ||
    dbUrl.startsWith('postgres://') ||
    Boolean(process.env.VERCEL);

  try {
    if (isPostgres) {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "Venue" (
          "id" TEXT PRIMARY KEY,
          "name" TEXT NOT NULL UNIQUE,
          "mapsUrl" TEXT,
          "weatherAdm4" TEXT,
          "weatherRegionName" TEXT,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `);
      await prisma.$executeRawUnsafe(`ALTER TABLE "Venue" ADD COLUMN IF NOT EXISTS "weatherAdm4" TEXT`).catch(() => {});
      await prisma.$executeRawUnsafe(`ALTER TABLE "Venue" ADD COLUMN IF NOT EXISTS "weatherRegionName" TEXT`).catch(() => {});
    } else {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "Venue" (
          "id" TEXT PRIMARY KEY,
          "name" TEXT NOT NULL UNIQUE,
          "mapsUrl" TEXT,
          "weatherAdm4" TEXT,
          "weatherRegionName" TEXT,
          "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `);
      await prisma.$executeRawUnsafe(`ALTER TABLE "Venue" ADD COLUMN "weatherAdm4" TEXT`).catch(() => {});
      await prisma.$executeRawUnsafe(`ALTER TABLE "Venue" ADD COLUMN "weatherRegionName" TEXT`).catch(() => {});
    }

    // Seed once if Venue table is empty using ONLY venues played in Season 2026
    const countRows: any[] = await prisma.$queryRawUnsafe(`SELECT COUNT(*) as cnt FROM "Venue"`);
    const existingCount = Number(countRows?.[0]?.cnt ?? 0);

    if (existingCount === 0) {
      const matches2026 = await prisma.footballMatch.findMany({
        select: { venue: true, seasonName: true, matchDate: true },
      });

      const uniqueNames = new Map<string, string>();
      for (const m of matches2026) {
        const sYear =
          m.seasonName?.match(/\d{4}/)?.[0] ||
          (m.matchDate ? new Date(m.matchDate).getFullYear().toString() : '');
        if (sYear !== '2026') continue;
        const cleanVenue = (m.venue || '').trim();
        if (!cleanVenue || cleanVenue === '-' || cleanVenue === '—') continue;
        const key = cleanVenue.toLowerCase();
        if (!uniqueNames.has(key)) {
          uniqueNames.set(key, cleanVenue);
        }
      }

      for (const venueName of uniqueNames.values()) {
        const id = crypto.randomUUID();
        try {
          if (isPostgres) {
            await prisma.$executeRaw`
              INSERT INTO "Venue" ("id", "name", "mapsUrl", "createdAt", "updatedAt")
              VALUES (${id}, ${venueName}, ${null}, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
              ON CONFLICT ("name") DO NOTHING
            `;
          } else {
            await prisma.$executeRaw`
              INSERT OR IGNORE INTO "Venue" ("id", "name", "mapsUrl", "createdAt", "updatedAt")
              VALUES (${id}, ${venueName}, ${null}, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
            `;
          }
        } catch {
          // Ignore duplicates
        }
      }
    }

    venueSetupDone = true;
  } catch (err) {
    console.warn('[venues] ensureVenuesTableAndSeed warning:', err);
  }
}

export async function getAllVenues(): Promise<VenueRecord[]> {
  try {
    await ensureVenuesTableAndSeed();
    const rows: any[] = await prisma.$queryRawUnsafe(
      `SELECT "id", "name", "mapsUrl", "weatherAdm4", "weatherRegionName" FROM "Venue" ORDER BY LOWER("name") ASC`
    );
    return (rows || []).map((r) => ({
      id: String(r.id),
      name: String(r.name),
      mapsUrl: r.mapsUrl ? String(r.mapsUrl) : null,
      weatherAdm4: r.weatherAdm4 ? String(r.weatherAdm4).trim() : null,
      weatherRegionName: r.weatherRegionName ? String(r.weatherRegionName).trim() : null,
    }));
  } catch (err) {
    console.warn('[venues] getAllVenues fallback:', err);
    return [];
  }
}

export function buildVenueMapsLookup(venues: VenueRecord[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const v of venues) {
    const cleanName = (v.name || '').trim().toLowerCase();
    const cleanUrl = normalizeMapsUrl(v.mapsUrl);
    if (cleanName && cleanUrl) {
      map[cleanName] = cleanUrl;
    }
  }
  return map;
}

export function buildVenueWeatherLookup(
  venues: VenueRecord[]
): Record<string, { adm4: string; regionName: string }> {
  const map: Record<string, { adm4: string; regionName: string }> = {};
  for (const v of venues) {
    const cleanName = (v.name || '').trim().toLowerCase();
    const cleanAdm4 = (v.weatherAdm4 || '').trim();
    if (cleanName && cleanAdm4) {
      map[cleanName] = {
        adm4: cleanAdm4,
        regionName: (v.weatherRegionName || '').trim(),
      };
    }
  }
  return map;
}
