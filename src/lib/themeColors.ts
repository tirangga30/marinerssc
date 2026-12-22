import { prisma } from './db';

export const DEFAULT_LIGHT_BG = '#f8fafc';
export const DEFAULT_DARK_BG = '#0a162e';

export interface ThemeColorConfig {
  lightBgColor: string;
  darkBgColor: string;
}

const HEX_REGEX = /^#([0-9a-fA-F]{6})$/;

export function normalizeHexColor(val: unknown, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  if (HEX_REGEX.test(trimmed)) return trimmed.toLowerCase();
  if (/^[0-9a-fA-F]{6}$/.test(trimmed)) return `#${trimmed.toLowerCase()}`;
  return fallback;
}

let themeColorTableEnsured = false;

function isPostgresEnv(): boolean {
  const dbUrl = process.env.DATABASE_URL || '';
  return (
    dbUrl.startsWith('postgresql://') ||
    dbUrl.startsWith('postgres://') ||
    Boolean(process.env.VERCEL)
  );
}

export async function ensureThemeColorTable(): Promise<void> {
  if (themeColorTableEnsured) return;
  try {
    if (isPostgresEnv()) {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "ThemeColorConfig" (
          "id" TEXT PRIMARY KEY DEFAULT 'default',
          "lightBgColor" TEXT NOT NULL DEFAULT '${DEFAULT_LIGHT_BG}',
          "darkBgColor" TEXT NOT NULL DEFAULT '${DEFAULT_DARK_BG}',
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `);
    } else {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "ThemeColorConfig" (
          "id" TEXT PRIMARY KEY DEFAULT 'default',
          "lightBgColor" TEXT NOT NULL DEFAULT '${DEFAULT_LIGHT_BG}',
          "darkBgColor" TEXT NOT NULL DEFAULT '${DEFAULT_DARK_BG}',
          "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `);
    }
    themeColorTableEnsured = true;
  } catch (err) {
    console.warn('ensureThemeColorTable error:', err);
  }
}

export async function getThemeColors(): Promise<ThemeColorConfig> {
  await ensureThemeColorTable();
  try {
    const rows = await prisma.$queryRawUnsafe<any[]>(
      `SELECT "lightBgColor", "darkBgColor" FROM "ThemeColorConfig" WHERE "id" = 'default' LIMIT 1`
    );
    if (rows && rows.length > 0) {
      return {
        lightBgColor: normalizeHexColor(rows[0].lightBgColor, DEFAULT_LIGHT_BG),
        darkBgColor: normalizeHexColor(rows[0].darkBgColor, DEFAULT_DARK_BG),
      };
    }
  } catch (err) {
    console.warn('getThemeColors error:', err);
  }
  return {
    lightBgColor: DEFAULT_LIGHT_BG,
    darkBgColor: DEFAULT_DARK_BG,
  };
}

export async function saveThemeColors(input: {
  lightBgColor?: string;
  darkBgColor?: string;
}): Promise<ThemeColorConfig> {
  await ensureThemeColorTable();
  const current = await getThemeColors();
  const lightBgColor =
    input.lightBgColor !== undefined
      ? normalizeHexColor(input.lightBgColor, current.lightBgColor)
      : current.lightBgColor;
  const darkBgColor =
    input.darkBgColor !== undefined
      ? normalizeHexColor(input.darkBgColor, current.darkBgColor)
      : current.darkBgColor;

  if (isPostgresEnv()) {
    await prisma.$executeRawUnsafe(
      `INSERT INTO "ThemeColorConfig" ("id", "lightBgColor", "darkBgColor", "updatedAt")
       VALUES ('default', $1, $2, CURRENT_TIMESTAMP)
       ON CONFLICT ("id") DO UPDATE SET
         "lightBgColor" = EXCLUDED."lightBgColor",
         "darkBgColor" = EXCLUDED."darkBgColor",
         "updatedAt" = CURRENT_TIMESTAMP`,
      lightBgColor,
      darkBgColor
    );
  } else {
    await prisma.$executeRawUnsafe(
      `INSERT INTO "ThemeColorConfig" ("id", "lightBgColor", "darkBgColor", "updatedAt")
       VALUES ('default', ?, ?, CURRENT_TIMESTAMP)
       ON CONFLICT ("id") DO UPDATE SET
         "lightBgColor" = excluded."lightBgColor",
         "darkBgColor" = excluded."darkBgColor",
         "updatedAt" = CURRENT_TIMESTAMP`,
      lightBgColor,
      darkBgColor
    );
  }

  return { lightBgColor, darkBgColor };
}
