import { prisma } from './db';

let migrationRan = false;

export async function ensureDbColumns() {
  if (migrationRan) return;

  const dbUrl = process.env.DATABASE_URL || '';
  const isPostgres = dbUrl.startsWith('postgresql://') || dbUrl.startsWith('postgres://') || Boolean(process.env.VERCEL);

  if (isPostgres) {
    const pgMigrations = [
      `CREATE TABLE IF NOT EXISTS "SystemSetting" (
        "id" TEXT PRIMARY KEY DEFAULT 'default',
        "teamName" TEXT DEFAULT 'TEAM',
        "teamLogo" TEXT DEFAULT '/defaultteam.webp',
        "clubType" TEXT DEFAULT 'SOCCER CLUB',
        "playerDefaultPhoto" TEXT DEFAULT '/playertemplate.webp',
        "loginWallpaper" TEXT DEFAULT '/mainbackground.webp',
        "adminWallpaper" TEXT DEFAULT '/stadium_hero2.webp',
        "posterInterval" INTEGER DEFAULT 5,
        "securityPin" TEXT DEFAULT '1234',
        "isCommunityEnabled" BOOLEAN DEFAULT true,
        "playerCardBg" TEXT DEFAULT '/bgprofil2.webp',
        "matchCardBg" TEXT DEFAULT '/stadium.webp',
        "teamStatsBg" TEXT DEFAULT '',
        "themeMode" TEXT DEFAULT 'light',
        "showHeroOverlay" BOOLEAN DEFAULT false,
        "heroTagline" TEXT DEFAULT 'SOCCER CLUB',
        "heroSubtitle" TEXT DEFAULT 'Lebih dari sekadar sepak bola.',
        "heroCtaText" TEXT DEFAULT 'LIHAT TIM',
        "whatsappMode" TEXT DEFAULT 'disabled',
        "whatsappToken" TEXT,
        "whatsappConnectedPhone" TEXT,
        "whatsappBirthdayEnabled" BOOLEAN DEFAULT true,
        "whatsappBirthdayGroupId" TEXT,
        "whatsappBirthdayGroupName" TEXT,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
      `INSERT INTO "SystemSetting" ("id", "teamName", "securityPin") VALUES ('default', 'TEAM', '1234') ON CONFLICT ("id") DO NOTHING`,
      `ALTER TABLE "SystemSetting" ADD COLUMN IF NOT EXISTS "clubType" TEXT NOT NULL DEFAULT 'SOCCER CLUB'`,
      `ALTER TABLE "SystemSetting" ADD COLUMN IF NOT EXISTS "playerDefaultPhoto" TEXT NOT NULL DEFAULT '/playertemplate.webp'`,
      `ALTER TABLE "SystemSetting" ADD COLUMN IF NOT EXISTS "isCommunityEnabled" BOOLEAN NOT NULL DEFAULT true`,
      `ALTER TABLE "SystemSetting" ADD COLUMN IF NOT EXISTS "whatsappMode" TEXT DEFAULT 'disabled'`,
      `ALTER TABLE "SystemSetting" ADD COLUMN IF NOT EXISTS "whatsappConnectedPhone" TEXT`,
      `ALTER TABLE "SystemSetting" ADD COLUMN IF NOT EXISTS "whatsappToken" TEXT`,
      `ALTER TABLE "SystemSetting" ADD COLUMN IF NOT EXISTS "whatsappBirthdayEnabled" BOOLEAN DEFAULT true`,
      `ALTER TABLE "SystemSetting" ADD COLUMN IF NOT EXISTS "whatsappBirthdayGroupId" TEXT`,
      `ALTER TABLE "SystemSetting" ADD COLUMN IF NOT EXISTS "whatsappBirthdayGroupName" TEXT`,
      `ALTER TABLE "SystemSetting" ADD COLUMN IF NOT EXISTS "adminWallpaper" TEXT DEFAULT '/stadium.webp'`,
      `ALTER TABLE "SystemSetting" ADD COLUMN IF NOT EXISTS "playerCardBg" TEXT DEFAULT '/bgprofil2.webp'`,
      `ALTER TABLE "SystemSetting" ADD COLUMN IF NOT EXISTS "matchCardBg" TEXT DEFAULT '/stadium.webp'`,
      `ALTER TABLE "SystemSetting" ADD COLUMN IF NOT EXISTS "teamStatsBg" TEXT DEFAULT ''`,
      `ALTER TABLE "SystemSetting" ADD COLUMN IF NOT EXISTS "themeMode" TEXT DEFAULT 'light'`,
      `ALTER TABLE "SystemSetting" ADD COLUMN IF NOT EXISTS "showHeroOverlay" BOOLEAN DEFAULT false`,
      `ALTER TABLE "SystemSetting" ADD COLUMN IF NOT EXISTS "heroTagline" TEXT DEFAULT 'SOCCER CLUB'`,
      `ALTER TABLE "SystemSetting" ADD COLUMN IF NOT EXISTS "heroSubtitle" TEXT DEFAULT 'Lebih dari sekadar sepak bola.'`,
      `ALTER TABLE "SystemSetting" ADD COLUMN IF NOT EXISTS "heroCtaText" TEXT DEFAULT 'LIHAT TIM'`,
      `ALTER TABLE "SystemSetting" ADD COLUMN IF NOT EXISTS "clubBio" TEXT DEFAULT 'Klub Sepak Bola Profesional. Berkomitmen menjunjung tinggi keunggulan, sportivitas, dan meraih kejayaan di setiap kompetisi.'`,
      `ALTER TABLE "Player" ADD COLUMN IF NOT EXISTS "phone" TEXT`,
      `ALTER TABLE "Player" ADD COLUMN IF NOT EXISTS "joinDate" TIMESTAMP(3)`,
      `ALTER TABLE "Player" ADD COLUMN IF NOT EXISTS "seasonData" TEXT DEFAULT '{}'`,
      `ALTER TABLE "FootballMatch" ADD COLUMN IF NOT EXISTS "sendWhatsAppInvite" BOOLEAN DEFAULT true`,
      `ALTER TABLE "FootballMatch" ADD COLUMN IF NOT EXISTS "opponentUrl" TEXT`,
      `ALTER TABLE "FootballMatch" ADD COLUMN IF NOT EXISTS "inviteNotes" TEXT`,
      `ALTER TABLE "FootballMatch" ADD COLUMN IF NOT EXISTS "statusJourney" TEXT`,
      `ALTER TABLE "MatchAttendance" ADD COLUMN IF NOT EXISTS "invitedAt" TIMESTAMP(3)`,
      `ALTER TABLE "MatchAttendance" ADD COLUMN IF NOT EXISTS "isLateDecline" BOOLEAN DEFAULT false`,
      `ALTER TABLE "MatchAttendance" ADD COLUMN IF NOT EXISTS "declinedAt" TIMESTAMP(3)`,
      `ALTER TABLE "MatchAttendance" ADD COLUMN IF NOT EXISTS "isManualConfirm" BOOLEAN DEFAULT false`,
      `ALTER TABLE "Article" ADD COLUMN IF NOT EXISTS "likes" INTEGER NOT NULL DEFAULT 0`,
      `ALTER TABLE "Article" ADD COLUMN IF NOT EXISTS "shares" INTEGER NOT NULL DEFAULT 0`,
      `ALTER TABLE "Article" ADD COLUMN IF NOT EXISTS "matchId" TEXT`,
      `UPDATE "FootballMatch" SET "stage" = 'Matchday 1' WHERE LOWER("opponentName") LIKE '%manonjaya%' AND ("matchDate"::text LIKE '2025-06-29%' OR ("matchDate" >= '2025-06-28' AND "matchDate" <= '2025-06-30'))`,
      `UPDATE "FootballMatch" SET "stage" = 'Matchday 2' WHERE LOWER("opponentName") LIKE '%manonjaya%' AND ("matchDate"::text LIKE '2025-09-05%' OR ("matchDate" >= '2025-09-04' AND "matchDate" <= '2025-09-06'))`,
      `UPDATE "FootballMatch" SET "stage" = 'Matchday 3' WHERE LOWER("opponentName") LIKE '%manonjaya%' AND ("matchDate"::text LIKE '2025-10-11%' OR ("matchDate" >= '2025-10-10' AND "matchDate" <= '2025-10-12'))`,
      `DELETE FROM "MatchAttendance" WHERE LOWER("playerName") LIKE '%nathan%'`,
      `DELETE FROM "MatchAttendance" WHERE "playerId" = 'unknown-player' OR LOWER("playerName") LIKE '%tidak diketahui%'`,
      `DELETE FROM "_PlayerToSeason" WHERE "A" = 'unknown-player' OR "B" = 'unknown-player'`,
      `UPDATE "Player" SET "status" = 'Inactive', "hidePhoto" = true WHERE "id" = 'unknown-player' OR "slug" = 'tidak-diketahui'`,
      `UPDATE "MatchAttendance" SET "declineReason" = 'Tidak terdaftar' WHERE LOWER("declineReason") = 'tidak masuk skuad'`,
    ];

    for (const sql of pgMigrations) {
      try {
        await prisma.$executeRawUnsafe(sql);
      } catch (e) {
        console.warn(`[dbMigration PG warning] ${sql}:`, e);
      }
    }
  } else {
    // SQLite: ADD COLUMN without IF NOT EXISTS (ignore error if column already exists)
    const sqliteMigrations = [
      `ALTER TABLE "SystemSetting" ADD COLUMN "clubType" TEXT DEFAULT 'SOCCER CLUB'`,
      `ALTER TABLE "SystemSetting" ADD COLUMN "playerDefaultPhoto" TEXT DEFAULT '/playertemplate.webp'`,
      `ALTER TABLE "SystemSetting" ADD COLUMN "isCommunityEnabled" BOOLEAN DEFAULT 1`,
      `ALTER TABLE "SystemSetting" ADD COLUMN "whatsappMode" TEXT DEFAULT 'disabled'`,
      `ALTER TABLE "SystemSetting" ADD COLUMN "whatsappConnectedPhone" TEXT`,
      `ALTER TABLE "SystemSetting" ADD COLUMN "whatsappToken" TEXT`,
      `ALTER TABLE "SystemSetting" ADD COLUMN "whatsappBirthdayEnabled" BOOLEAN DEFAULT 1`,
      `ALTER TABLE "SystemSetting" ADD COLUMN "whatsappBirthdayGroupId" TEXT`,
      `ALTER TABLE "SystemSetting" ADD COLUMN "whatsappBirthdayGroupName" TEXT`,
      `ALTER TABLE "SystemSetting" ADD COLUMN "adminWallpaper" TEXT DEFAULT '/stadium.webp'`,
      `ALTER TABLE "SystemSetting" ADD COLUMN "playerCardBg" TEXT DEFAULT '/bgprofil2.webp'`,
      `ALTER TABLE "SystemSetting" ADD COLUMN "matchCardBg" TEXT DEFAULT '/stadium.webp'`,
      `ALTER TABLE "SystemSetting" ADD COLUMN "teamStatsBg" TEXT DEFAULT ''`,
      `ALTER TABLE "SystemSetting" ADD COLUMN "themeMode" TEXT DEFAULT 'light'`,
      `ALTER TABLE "SystemSetting" ADD COLUMN "showHeroOverlay" BOOLEAN DEFAULT 0`,
      `ALTER TABLE "SystemSetting" ADD COLUMN "heroTagline" TEXT DEFAULT 'SOCCER CLUB'`,
      `ALTER TABLE "SystemSetting" ADD COLUMN "heroSubtitle" TEXT DEFAULT 'Lebih dari sekadar sepak bola.'`,
      `ALTER TABLE "SystemSetting" ADD COLUMN "heroCtaText" TEXT DEFAULT 'LIHAT TIM'`,
      `ALTER TABLE "SystemSetting" ADD COLUMN "clubBio" TEXT DEFAULT 'Klub Sepak Bola Profesional. Berkomitmen menjunjung tinggi keunggulan, sportivitas, dan meraih kejayaan di setiap kompetisi.'`,
      `ALTER TABLE "Player" ADD COLUMN "phone" TEXT`,
      `ALTER TABLE "Player" ADD COLUMN "joinDate" DATETIME`,
      `ALTER TABLE "Player" ADD COLUMN "seasonData" TEXT DEFAULT '{}'`,
      `ALTER TABLE "FootballMatch" ADD COLUMN "sendWhatsAppInvite" BOOLEAN DEFAULT 1`,
      `ALTER TABLE "FootballMatch" ADD COLUMN "opponentUrl" TEXT`,
      `ALTER TABLE "FootballMatch" ADD COLUMN "inviteNotes" TEXT`,
      `ALTER TABLE "FootballMatch" ADD COLUMN "statusJourney" TEXT`,
      `ALTER TABLE "MatchAttendance" ADD COLUMN "invitedAt" DATETIME`,
      `ALTER TABLE "MatchAttendance" ADD COLUMN "isLateDecline" BOOLEAN DEFAULT 0`,
      `ALTER TABLE "MatchAttendance" ADD COLUMN "declinedAt" DATETIME`,
      `ALTER TABLE "MatchAttendance" ADD COLUMN "isManualConfirm" BOOLEAN DEFAULT 0`,
      `ALTER TABLE "Article" ADD COLUMN "likes" INTEGER DEFAULT 0`,
      `ALTER TABLE "Article" ADD COLUMN "shares" INTEGER DEFAULT 0`,
      `ALTER TABLE "Article" ADD COLUMN "matchId" TEXT`,
      `UPDATE "FootballMatch" SET "stage" = 'Matchday 1' WHERE LOWER("opponentName") LIKE '%manonjaya%' AND ("matchDate" LIKE '2025-06-29%' OR ("matchDate" >= '2025-06-28' AND "matchDate" <= '2025-06-30'))`,
      `UPDATE "FootballMatch" SET "stage" = 'Matchday 2' WHERE LOWER("opponentName") LIKE '%manonjaya%' AND ("matchDate" LIKE '2025-09-05%' OR ("matchDate" >= '2025-09-04' AND "matchDate" <= '2025-09-06'))`,
      `UPDATE "FootballMatch" SET "stage" = 'Matchday 3' WHERE LOWER("opponentName") LIKE '%manonjaya%' AND ("matchDate" LIKE '2025-10-11%' OR ("matchDate" >= '2025-10-10' AND "matchDate" <= '2025-10-12'))`,
      `DELETE FROM "MatchAttendance" WHERE LOWER("playerName") LIKE '%nathan%'`,
      `DELETE FROM "MatchAttendance" WHERE "playerId" = 'unknown-player' OR LOWER("playerName") LIKE '%tidak diketahui%'`,
      `DELETE FROM "_PlayerToSeason" WHERE "A" = 'unknown-player' OR "B" = 'unknown-player'`,
      `UPDATE "Player" SET "status" = 'Inactive', "hidePhoto" = true WHERE "id" = 'unknown-player' OR "slug" = 'tidak-diketahui'`,
      `UPDATE "MatchAttendance" SET "declineReason" = 'Tidak terdaftar' WHERE LOWER("declineReason") = 'tidak masuk skuad'`,
    ];

    for (const sql of sqliteMigrations) {
      try {
        await prisma.$executeRawUnsafe(sql);
      } catch {
        // Expected when column already exists in SQLite
      }
    }
  }

  // Update existing declineReason from "Tidak masuk skuad" to "Tidak terdaftar"
  try {
    await prisma.matchAttendance.updateMany({
      where: {
        declineReason: {
          in: ['Tidak masuk skuad', 'tidak masuk skuad', 'Tidak Masuk Skuad'],
        },
      },
      data: {
        declineReason: 'Tidak terdaftar',
      },
    });
  } catch {
    // ignore
  }

  // General 2025 matchday alignment (starts from Matchday 1 for earliest match Date at bottom)
  try {
    const matches2025 = await prisma.footballMatch.findMany({
      where: {
        OR: [
          { seasonName: '2025' },
          { matchDate: { gte: new Date('2025-01-01T00:00:00.000Z'), lt: new Date('2026-01-01T00:00:00.000Z') } },
        ],
      },
      orderBy: { matchDate: 'asc' },
    });

    if (matches2025.length > 0) {
      for (let i = 0; i < matches2025.length; i++) {
        const m = matches2025[i];
        const targetStage = `Matchday ${i + 1}`;
        if (m.stage !== targetStage) {
          await prisma.footballMatch.update({
            where: { id: m.id },
            data: { stage: targetStage },
          });
        }
      }
    }
  } catch (err2025) {
    console.warn('[dbMigration 2025 stage update warning]:', err2025);
  }

  // Ensure Matchday 1 2027 vs Cikuya attendance records for Adly, Agung, Ariel (-3) and Ikam (-4)
  try {
    const allMatches = await prisma.footballMatch.findMany({
      include: { attendances: true },
    });

    const cikuyaMatch = allMatches.find((m) => {
      const opp = (m.opponentName || '').toLowerCase();
      const stg = (m.stage || '').toLowerCase();
      return opp.includes('cikuya') && /\bmatchday\s*1\b/i.test(stg);
    });

    if (cikuyaMatch) {
      const allPlayers = await prisma.player.findMany();
      const adjustments = [
        { key: 'adly', status: 'INVITED' },
        { key: 'agung', status: 'INVITED' },
        { key: 'ariel', status: 'INVITED' },
        { key: 'ikam', status: 'CONFIRMED' },
      ];

      for (const adj of adjustments) {
        const player = allPlayers.find(
          (p) =>
            p.name.toLowerCase().includes(adj.key) ||
            p.slug.toLowerCase().includes(adj.key)
        );

        if (player) {
          const existing = (cikuyaMatch.attendances || []).find(
            (a) => a.playerId === player.id
          );
          const attDate = cikuyaMatch.matchDate || new Date();

          if (existing) {
            if (existing.status !== adj.status) {
              await prisma.matchAttendance.update({
                where: { id: existing.id },
                data: {
                  status: adj.status,
                  invitedAt: existing.invitedAt || attDate,
                },
              });
            }
          } else {
            await prisma.matchAttendance.create({
              data: {
                matchId: cikuyaMatch.id,
                playerId: player.id,
                playerName: player.name,
                playerType: player.isGuest ? 'LOAN' : 'SQUAD',
                status: adj.status,
                invitedAt: attDate,
              },
            });
          }
        }
      }
    }
  } catch (errCikuya) {
    console.warn('[dbMigration Cikuya sync warning]:', errCikuya);
  }

  // Repair legacy "Exempt (Diatur Admin)" rows on Endra/Rifki (and any player):
  // - Season 2025 and earlier -> remove polluted row (displays as "Tidak terdaftar")
  // - Season 2026 and later -> convert to "Inactive" (which is already exempt from Kredit Skor penalties)
  try {
    const pollutedAttendances = await prisma.matchAttendance.findMany({
      where: {
        declineReason: 'Exempt (Diatur Admin)',
      },
      select: { id: true, matchId: true },
    });

    if (pollutedAttendances.length > 0) {
      const matchIds = Array.from(
        new Set(pollutedAttendances.map((a) => a.matchId).filter((mid): mid is string => Boolean(mid)))
      );
      const relatedMatches = await prisma.footballMatch.findMany({
        where: { id: { in: matchIds } },
        select: { id: true, seasonName: true, matchDate: true },
      });
      const matchMap = new Map(relatedMatches.map((m) => [m.id, m]));

      for (const att of pollutedAttendances) {
        const m = att.matchId ? matchMap.get(att.matchId) : undefined;
        const mSeason = m?.seasonName || '';
        const yrMatch = mSeason.match(/\d{4}/)?.[0];
        const matchYear = yrMatch
          ? parseInt(yrMatch, 10)
          : m?.matchDate
          ? new Date(m.matchDate).getFullYear()
          : 2026;

        if (matchYear <= 2025) {
          await prisma.matchAttendance.update({
            where: { id: att.id },
            data: { declineReason: 'Tidak terdaftar', isLateDecline: false },
          });
        } else {
          await prisma.matchAttendance.update({
            where: { id: att.id },
            data: { status: 'DECLINED', declineReason: 'Inactive', isLateDecline: false },
          });
        }
      }
    }
  } catch (errExempt) {
    console.warn('[dbMigration Exempt->Inactive repair warning]:', errExempt);
  }

  // Clean up polluted 2026 enrolledAt values that were accidentally copied from 2027 by the old migration
  try {
    const playersWithSd = await prisma.player.findMany({
      where: { seasonData: { not: null } },
      select: { id: true, name: true, slug: true, seasonData: true },
    });

    const kaka2026EnrolledAt = '2026-12-09T11:30:00.000Z';
    const kakaCutoffMs = new Date('2026-12-10T12:00:00.000Z').getTime();

    for (const p of playersWithSd) {
      if (!p.seasonData) continue;
      let sd: any = {};
      try {
        sd = typeof p.seasonData === 'string' ? JSON.parse(p.seasonData) : p.seasonData;
      } catch {
        continue;
      }
      if (!sd || typeof sd !== 'object' || !sd['2026']?.enrolledAt) continue;

      const enrolled2026 = String(sd['2026'].enrolledAt).trim();
      const enrolled2027 = sd['2027']?.enrolledAt ? String(sd['2027'].enrolledAt).trim() : '';
      const enrolled2026Date = new Date(enrolled2026);
      const enrolled2026Ms = enrolled2026Date.getTime();

      const pName = String(p.name || '').trim().toLowerCase();
      const pSlug = String(p.slug || '').trim().toLowerCase();
      const isKaka =
        pName === 'kaka' ||
        pSlug === 'kaka' ||
        /\bkaka\b/.test(pName) ||
        /(^|-)kaka($|-)/.test(pSlug);

      const isCopiedFrom2027 = Boolean(enrolled2027 && enrolled2026 === enrolled2027);
      const isAfter2026Year = !isNaN(enrolled2026Ms) && enrolled2026Date.getUTCFullYear() >= 2027;
      const isKakaPolluted = isKaka && !isNaN(enrolled2026Ms) && enrolled2026Ms > kakaCutoffMs;

      if (isCopiedFrom2027 || isAfter2026Year || isKakaPolluted) {
        if (isKaka) {
          sd['2026'] = { ...sd['2026'], enrolledAt: kaka2026EnrolledAt };
        } else {
          const { enrolledAt: _removed, ...rest2026 } = sd['2026'];
          sd['2026'] = rest2026;
        }
        await prisma.player.update({
          where: { id: p.id },
          data: { seasonData: JSON.stringify(sd) },
        });
      }
    }
  } catch (errEnrolledFix) {
    console.warn('[dbMigration 2026 enrolledAt cleanup warning]:', errEnrolledFix);
  }

  migrationRan = true;
}
