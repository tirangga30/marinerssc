import { prisma } from '@/lib/db';
import { parsePlayerSeasonData } from '@/lib/seasonPlayer';

let templateTableReady = false;

function isPostgresDb(): boolean {
  const dbUrl = process.env.DATABASE_URL || '';
  return (
    dbUrl.startsWith('postgresql://') ||
    dbUrl.startsWith('postgres://') ||
    Boolean(process.env.VERCEL)
  );
}

export async function ensureSeasonTemplateTable(): Promise<void> {
  if (templateTableReady) return;
  try {
    if (isPostgresDb()) {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "SeasonTemplatePhoto" (
          "seasonName" TEXT PRIMARY KEY,
          "templatePhotoUrl" TEXT NOT NULL,
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `);
    } else {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "SeasonTemplatePhoto" (
          "seasonName" TEXT PRIMARY KEY,
          "templatePhotoUrl" TEXT NOT NULL,
          "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `);
    }
    templateTableReady = true;
  } catch (err) {
    console.warn('[seasonTemplates] ensureSeasonTemplateTable warning:', err);
  }
}

export async function getSeasonTemplateMap(): Promise<Record<string, string>> {
  await ensureSeasonTemplateTable();
  try {
    const rows = await prisma.$queryRaw<Array<{ seasonName: string; templatePhotoUrl: string }>>`
      SELECT "seasonName", "templatePhotoUrl" FROM "SeasonTemplatePhoto"
    `;
    const map: Record<string, string> = {};
    for (const r of rows || []) {
      if (r.seasonName && r.templatePhotoUrl) {
        map[String(r.seasonName).trim()] = String(r.templatePhotoUrl).trim();
      }
    }
    return map;
  } catch (err) {
    console.warn('[seasonTemplates] getSeasonTemplateMap warning:', err);
    return {};
  }
}

export async function getAllKnownTemplateUrls(): Promise<Set<string>> {
  const urls = new Set<string>(['/playertemplate.webp', '/defaultplayer.webp']);
  try {
    const [map, setting] = await Promise.all([
      getSeasonTemplateMap(),
      (prisma as any).systemSetting.findUnique({ where: { id: 'default' } }).catch(() => null),
    ]);
    Object.values(map).forEach((u) => {
      if (u) urls.add(u.trim());
    });
    if (setting?.playerDefaultPhoto) {
      urls.add(String(setting.playerDefaultPhoto).trim());
    }
  } catch {}
  return urls;
}

export async function saveSeasonTemplate(
  seasonName: string,
  templatePhotoUrl: string,
  overwrite = false
): Promise<void> {
  const cleanSeason = (seasonName || '').trim();
  const cleanUrl = (templatePhotoUrl || '').trim();
  if (!cleanSeason || !cleanUrl) return;
  await ensureSeasonTemplateTable();

  try {
    if (isPostgresDb()) {
      if (overwrite) {
        await prisma.$executeRaw`
          INSERT INTO "SeasonTemplatePhoto" ("seasonName", "templatePhotoUrl", "updatedAt")
          VALUES (${cleanSeason}, ${cleanUrl}, CURRENT_TIMESTAMP)
          ON CONFLICT ("seasonName") DO UPDATE SET
            "templatePhotoUrl" = EXCLUDED."templatePhotoUrl",
            "updatedAt" = CURRENT_TIMESTAMP
        `;
      } else {
        await prisma.$executeRaw`
          INSERT INTO "SeasonTemplatePhoto" ("seasonName", "templatePhotoUrl", "updatedAt")
          VALUES (${cleanSeason}, ${cleanUrl}, CURRENT_TIMESTAMP)
          ON CONFLICT ("seasonName") DO NOTHING
        `;
      }
    } else {
      if (overwrite) {
        await prisma.$executeRaw`
          INSERT INTO "SeasonTemplatePhoto" ("seasonName", "templatePhotoUrl", "updatedAt")
          VALUES (${cleanSeason}, ${cleanUrl}, CURRENT_TIMESTAMP)
          ON CONFLICT ("seasonName") DO UPDATE SET
            "templatePhotoUrl" = excluded."templatePhotoUrl",
            "updatedAt" = CURRENT_TIMESTAMP
        `;
      } else {
        await prisma.$executeRaw`
          INSERT OR IGNORE INTO "SeasonTemplatePhoto" ("seasonName", "templatePhotoUrl", "updatedAt")
          VALUES (${cleanSeason}, ${cleanUrl}, CURRENT_TIMESTAMP)
        `;
      }
    }
  } catch (err) {
    console.warn('[seasonTemplates] saveSeasonTemplate warning:', err);
  }
}

function isPlaceholderTemplatePhoto(url: string | null | undefined, matchTemplate?: string): boolean {
  const clean = (url || '').trim();
  if (!clean) return true;
  if (clean === '/playertemplate.webp' || clean === '/defaultplayer.webp') return true;
  if (matchTemplate && clean === matchTemplate.trim()) return true;
  return false;
}

/**
 * Freezes a season's template photo onto every player (enrolled or played in matches of that season)
 * who is still using the template placeholder for that season.
 * Players who already have a custom uploaded face photo are never modified.
 */
export async function freezeTemplateForSeason(
  seasonName: string,
  templateUrl: string,
  currentSeasonName?: string | null
): Promise<void> {
  const cleanSeason = (seasonName || '').trim();
  const cleanTemplate = (templateUrl || '').trim();
  if (!cleanSeason || !cleanTemplate) return;

  // Record historical template for this season (do not overwrite if already locked earlier)
  await saveSeasonTemplate(cleanSeason, cleanTemplate, false);

  const seasonPlayers = await prisma.player.findMany({
    where: {
      NOT: { id: 'unknown-player' },
      OR: [
        { seasons: { some: { name: cleanSeason } } },
        { lineups: { some: { match: { seasonName: cleanSeason } } } },
      ],
    },
    select: {
      id: true,
      photoUrl: true,
      seasonData: true,
      seasons: { select: { name: true } },
    },
  });

  const targetTemplateForSeason =
    (await getSeasonTemplateMap())[cleanSeason] || cleanTemplate;

  for (const p of seasonPlayers) {
    const seasonMap = parsePlayerSeasonData(p.seasonData);
    const existingEntry = seasonMap[cleanSeason] || {};
    const existingSeasonPhoto = (existingEntry.photoUrl || '').trim();
    const globalPhoto = (p.photoUrl || '').trim();

    const seasonUsesTemplate =
      existingSeasonPhoto === '/playertemplate.webp' ||
      existingSeasonPhoto === '/defaultplayer.webp' ||
      (!existingSeasonPhoto && isPlaceholderTemplatePhoto(globalPhoto, targetTemplateForSeason));

    if (!seasonUsesTemplate) continue;

    seasonMap[cleanSeason] = {
      ...existingEntry,
      photoUrl: targetTemplateForSeason,
    };

    const isInCurrentSeason = Boolean(
      currentSeasonName &&
        p.seasons.some((s) => s.name.trim() === currentSeasonName.trim())
    );

    const updatePayload: any = {
      seasonData: JSON.stringify(seasonMap),
    };

    // If the player is NOT in the active/new season and still uses placeholder globally,
    // lock their global photoUrl too so "SEMUA" / all-season views preserve their era's template.
    if (!isInCurrentSeason && isPlaceholderTemplatePhoto(globalPhoto, targetTemplateForSeason)) {
      updatePayload.photoUrl = targetTemplateForSeason;
    }

    await prisma.player
      .update({
        where: { id: p.id },
        data: updatePayload,
      })
      .catch(() => {});
  }
}

/**
 * Called when admin changes SystemSetting.playerDefaultPhoto in Team Management.
 * - Freezes the previous template onto all previous (non-current) seasons so players
 *   in older seasons keep their old season's template.
 * - Updates the active/current season so players using the template switch to the new template.
 */
export async function handleGlobalTemplateChange(
  oldTemplateUrl: string | null | undefined,
  newTemplateUrl: string | null | undefined
): Promise<void> {
  const cleanOld = (oldTemplateUrl || '/playertemplate.webp').trim() || '/playertemplate.webp';
  const cleanNew = (newTemplateUrl || '/playertemplate.webp').trim() || '/playertemplate.webp';
  if (cleanOld === cleanNew) return;

  try {
    const seasons = await prisma.season.findMany({
      orderBy: [{ year: 'desc' }, { name: 'desc' }],
      select: { id: true, name: true, year: true, isCurrent: true },
    });

    if (seasons.length === 0) return;

    const currentSeason = seasons.find((s) => s.isCurrent) || seasons[0];
    const previousSeasons = seasons.filter((s) => s.id !== currentSeason.id);

    // 1. Freeze old template onto all previous seasons (never mutate custom player photos)
    for (const prev of previousSeasons) {
      await freezeTemplateForSeason(prev.name, cleanOld, currentSeason.name);
    }

    // 2. Save new template for the current season
    await saveSeasonTemplate(currentSeason.name, cleanNew, true);

    // 3. Ensure players in the current season who were using the old template switch to the new template
    const currentPlayers = await prisma.player.findMany({
      where: {
        NOT: { id: 'unknown-player' },
        seasons: { some: { id: currentSeason.id } },
      },
      select: {
        id: true,
        photoUrl: true,
        seasonData: true,
      },
    });

    for (const p of currentPlayers) {
      const seasonMap = parsePlayerSeasonData(p.seasonData);
      const curEntry = seasonMap[currentSeason.name] || {};
      const curSeasonPhoto = (curEntry.photoUrl || '').trim();
      const globalPhoto = (p.photoUrl || '').trim();

      let changed = false;
      const updatePayload: any = {};

      if (curSeasonPhoto === cleanOld || curSeasonPhoto === '/playertemplate.webp') {
        seasonMap[currentSeason.name] = {
          ...curEntry,
          photoUrl: '/playertemplate.webp',
        };
        updatePayload.seasonData = JSON.stringify(seasonMap);
        changed = true;
      }

      if (globalPhoto === cleanOld) {
        updatePayload.photoUrl = '/playertemplate.webp';
        changed = true;
      }

      if (changed) {
        await prisma.player
          .update({
            where: { id: p.id },
            data: updatePayload,
          })
          .catch(() => {});
      }
    }
  } catch (err) {
    console.warn('[seasonTemplates] handleGlobalTemplateChange warning:', err);
  }
}

/**
 * Called right after creating a brand-new season (e.g. 2027).
 * - Freezes the current template onto all older seasons so changing the template later
 *   for the new season will never retroactively alter older seasons.
 * - Ensures players copied into the new season who used a template point to `/playertemplate.webp`
 *   in the new season so they automatically adopt the new season's template.
 */
export async function handleNewSeasonCreated(
  newSeasonName: string,
  copiedPlayerIds: string[] = []
): Promise<void> {
  const cleanNewSeason = (newSeasonName || '').trim();
  if (!cleanNewSeason) return;

  try {
    const [setting, allSeasons] = await Promise.all([
      (prisma as any).systemSetting.findUnique({ where: { id: 'default' } }).catch(() => null),
      prisma.season.findMany({
        orderBy: [{ year: 'desc' }, { name: 'desc' }],
        select: { id: true, name: true },
      }),
    ]);

    const currentTemplate = (setting?.playerDefaultPhoto || '/playertemplate.webp').trim() || '/playertemplate.webp';
    const knownTemplates = await getAllKnownTemplateUrls();
    knownTemplates.add(currentTemplate);

    // 1. Freeze current template onto all older seasons
    const olderSeasons = allSeasons.filter((s) => s.name !== cleanNewSeason);
    for (const oldSeason of olderSeasons) {
      await freezeTemplateForSeason(oldSeason.name, currentTemplate, cleanNewSeason);
    }

    // 2. Register template entry for the new season
    await saveSeasonTemplate(cleanNewSeason, currentTemplate, true);

    // 3. Snapshot older seasons' custom photos & numbers for ALL copied players,
    // and explicitly mark template users in the new season with `/playertemplate.webp`
    if (copiedPlayerIds.length > 0) {
      const copiedPlayers = await prisma.player.findMany({
        where: { id: { in: copiedPlayerIds } },
        select: {
          id: true,
          number: true,
          photoUrl: true,
          seasonData: true,
          seasons: { select: { name: true } },
        },
      });

      for (const p of copiedPlayers) {
        const globalPhoto = (p.photoUrl || '').trim();
        const isUsingTemplate = !globalPhoto || knownTemplates.has(globalPhoto);
        const seasonMap = parsePlayerSeasonData(p.seasonData);
        let changed = false;

        // Lock every older season's photoUrl & number so future edits in the new season never touch older seasons
        for (const s of p.seasons || []) {
          if (!s.name || s.name === cleanNewSeason) continue;
          const prevEntry = seasonMap[s.name] || {};
          const nextPrev: any = { ...prevEntry };
          let prevChanged = false;

          if (!nextPrev.photoUrl && globalPhoto) {
            nextPrev.photoUrl = isUsingTemplate ? currentTemplate : globalPhoto;
            prevChanged = true;
          }
          if (typeof nextPrev.number !== 'number' && typeof p.number === 'number') {
            nextPrev.number = p.number;
            prevChanged = true;
          }
          if (prevChanged) {
            seasonMap[s.name] = nextPrev;
            changed = true;
          }
        }

        if (isUsingTemplate) {
          seasonMap[cleanNewSeason] = {
            ...(seasonMap[cleanNewSeason] || {}),
            photoUrl: '/playertemplate.webp',
          };
          changed = true;
        }

        if (!changed) continue;

        await prisma.player
          .update({
            where: { id: p.id },
            data: {
              ...(isUsingTemplate ? { photoUrl: '/playertemplate.webp' } : {}),
              seasonData: JSON.stringify(seasonMap),
            },
          })
          .catch(() => {});
      }
    }
  } catch (err) {
    console.warn('[seasonTemplates] handleNewSeasonCreated warning:', err);
  }
}
