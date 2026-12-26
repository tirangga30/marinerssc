import { prisma } from '@/lib/db';

let weatherTableReady = false;

function isPostgresDb(): boolean {
  const dbUrl = process.env.DATABASE_URL || '';
  return (
    dbUrl.startsWith('postgresql://') ||
    dbUrl.startsWith('postgres://') ||
    Boolean(process.env.VERCEL)
  );
}

export interface MatchWeatherConfig {
  matchId: string;
  adm4: string;
  regionName: string;
}

export interface BmkgWeatherForecast {
  status: 'available' | 'out_of_range' | 'unavailable';
  adm4: string;
  regionName: string;
  locationLabel: string;
  weatherDesc?: string;
  temperatureC?: number | null;
  humidityPct?: number | null;
  forecastImageUrl?: string | null;
  message?: string;
}

export async function ensureMatchWeatherTable(): Promise<void> {
  if (weatherTableReady) return;
  try {
    if (isPostgresDb()) {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "MatchWeatherConfig" (
          "matchId" TEXT PRIMARY KEY,
          "adm4" TEXT NOT NULL,
          "regionName" TEXT NOT NULL DEFAULT '',
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `);
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "MatchWeatherSnapshot" (
          "matchId" TEXT PRIMARY KEY,
          "adm4" TEXT NOT NULL,
          "regionName" TEXT NOT NULL DEFAULT '',
          "locationLabel" TEXT NOT NULL DEFAULT '',
          "weatherDesc" TEXT NOT NULL DEFAULT '',
          "temperatureC" DOUBLE PRECISION,
          "humidityPct" DOUBLE PRECISION,
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `);
    } else {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "MatchWeatherConfig" (
          "matchId" TEXT PRIMARY KEY,
          "adm4" TEXT NOT NULL,
          "regionName" TEXT NOT NULL DEFAULT '',
          "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `);
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "MatchWeatherSnapshot" (
          "matchId" TEXT PRIMARY KEY,
          "adm4" TEXT NOT NULL,
          "regionName" TEXT NOT NULL DEFAULT '',
          "locationLabel" TEXT NOT NULL DEFAULT '',
          "weatherDesc" TEXT NOT NULL DEFAULT '',
          "temperatureC" REAL,
          "humidityPct" REAL,
          "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `);
    }
    weatherTableReady = true;
  } catch (err) {
    console.warn('[bmkgWeather] ensureMatchWeatherTable warning:', err);
  }
}

export async function getMatchWeatherConfig(
  matchId: string
): Promise<MatchWeatherConfig | null> {
  if (!matchId) return null;
  await ensureMatchWeatherTable();
  try {
    const rows = await prisma.$queryRaw<MatchWeatherConfig[]>`
      SELECT "matchId", "adm4", "regionName"
      FROM "MatchWeatherConfig"
      WHERE "matchId" = ${matchId}
      LIMIT 1
    `;
    const row = rows?.[0];
    if (!row || !row.adm4) return null;
    return {
      matchId: row.matchId,
      adm4: String(row.adm4).trim(),
      regionName: String(row.regionName || '').trim(),
    };
  } catch (err) {
    console.warn('[bmkgWeather] getMatchWeatherConfig warning:', err);
    return null;
  }
}

export async function getAllMatchWeatherConfigsMap(): Promise<
  Record<string, { adm4: string; regionName: string }>
> {
  await ensureMatchWeatherTable();
  try {
    const rows = await prisma.$queryRaw<MatchWeatherConfig[]>`
      SELECT "matchId", "adm4", "regionName" FROM "MatchWeatherConfig"
    `;
    const map: Record<string, { adm4: string; regionName: string }> = {};
    for (const r of rows || []) {
      if (r.matchId && r.adm4) {
        map[r.matchId] = {
          adm4: String(r.adm4).trim(),
          regionName: String(r.regionName || '').trim(),
        };
      }
    }
    return map;
  } catch (err) {
    console.warn('[bmkgWeather] getAllMatchWeatherConfigsMap warning:', err);
    return {};
  }
}

export async function saveMatchWeatherConfig(
  matchId: string,
  adm4: string | null | undefined,
  regionName: string | null | undefined
): Promise<void> {
  if (!matchId) return;
  await ensureMatchWeatherTable();

  const cleanAdm4 = (adm4 || '').trim();
  const cleanRegionName = (regionName || '').trim();

  try {
    if (!cleanAdm4) {
      await prisma.$executeRaw`
        DELETE FROM "MatchWeatherConfig" WHERE "matchId" = ${matchId}
      `;
      return;
    }

    if (isPostgresDb()) {
      await prisma.$executeRaw`
        INSERT INTO "MatchWeatherConfig" ("matchId", "adm4", "regionName", "updatedAt")
        VALUES (${matchId}, ${cleanAdm4}, ${cleanRegionName}, CURRENT_TIMESTAMP)
        ON CONFLICT ("matchId") DO UPDATE SET
          "adm4" = EXCLUDED."adm4",
          "regionName" = EXCLUDED."regionName",
          "updatedAt" = CURRENT_TIMESTAMP
      `;
    } else {
      await prisma.$executeRaw`
        INSERT INTO "MatchWeatherConfig" ("matchId", "adm4", "regionName", "updatedAt")
        VALUES (${matchId}, ${cleanAdm4}, ${cleanRegionName}, CURRENT_TIMESTAMP)
        ON CONFLICT ("matchId") DO UPDATE SET
          "adm4" = excluded."adm4",
          "regionName" = excluded."regionName",
          "updatedAt" = CURRENT_TIMESTAMP
      `;
    }
  } catch (err) {
    console.warn('[bmkgWeather] saveMatchWeatherConfig warning:', err);
  }
}

async function getMatchWeatherSnapshot(
  matchId: string
): Promise<BmkgWeatherForecast | null> {
  if (!matchId) return null;
  await ensureMatchWeatherTable();
  try {
    const rows: any[] = await prisma.$queryRaw`
      SELECT "adm4", "regionName", "locationLabel", "weatherDesc", "temperatureC", "humidityPct"
      FROM "MatchWeatherSnapshot"
      WHERE "matchId" = ${matchId}
      LIMIT 1
    `;
    const r = rows?.[0];
    if (!r || !r.weatherDesc) return null;
    return {
      status: 'available',
      adm4: String(r.adm4 || ''),
      regionName: String(r.regionName || ''),
      locationLabel: String(r.locationLabel || r.regionName || ''),
      weatherDesc: String(r.weatherDesc),
      temperatureC: r.temperatureC !== null && r.temperatureC !== undefined ? Number(r.temperatureC) : null,
      humidityPct: r.humidityPct !== null && r.humidityPct !== undefined ? Number(r.humidityPct) : null,
    };
  } catch {
    return null;
  }
}

async function saveMatchWeatherSnapshot(
  matchId: string,
  forecast: BmkgWeatherForecast
): Promise<void> {
  if (!matchId || forecast.status !== 'available' || !forecast.weatherDesc) return;
  await ensureMatchWeatherTable();
  try {
    if (isPostgresDb()) {
      await prisma.$executeRaw`
        INSERT INTO "MatchWeatherSnapshot"
          ("matchId", "adm4", "regionName", "locationLabel", "weatherDesc", "temperatureC", "humidityPct", "updatedAt")
        VALUES (
          ${matchId},
          ${forecast.adm4},
          ${forecast.regionName},
          ${forecast.locationLabel},
          ${forecast.weatherDesc},
          ${forecast.temperatureC ?? null},
          ${forecast.humidityPct ?? null},
          CURRENT_TIMESTAMP
        )
        ON CONFLICT ("matchId") DO UPDATE SET
          "adm4" = EXCLUDED."adm4",
          "regionName" = EXCLUDED."regionName",
          "locationLabel" = EXCLUDED."locationLabel",
          "weatherDesc" = EXCLUDED."weatherDesc",
          "temperatureC" = EXCLUDED."temperatureC",
          "humidityPct" = EXCLUDED."humidityPct",
          "updatedAt" = CURRENT_TIMESTAMP
      `;
    } else {
      await prisma.$executeRaw`
        INSERT INTO "MatchWeatherSnapshot"
          ("matchId", "adm4", "regionName", "locationLabel", "weatherDesc", "temperatureC", "humidityPct", "updatedAt")
        VALUES (
          ${matchId},
          ${forecast.adm4},
          ${forecast.regionName},
          ${forecast.locationLabel},
          ${forecast.weatherDesc},
          ${forecast.temperatureC ?? null},
          ${forecast.humidityPct ?? null},
          CURRENT_TIMESTAMP
        )
        ON CONFLICT ("matchId") DO UPDATE SET
          "adm4" = excluded."adm4",
          "regionName" = excluded."regionName",
          "locationLabel" = excluded."locationLabel",
          "weatherDesc" = excluded."weatherDesc",
          "temperatureC" = excluded."temperatureC",
          "humidityPct" = excluded."humidityPct",
          "updatedAt" = CURRENT_TIMESTAMP
      `;
    }
  } catch (err) {
    console.warn('[bmkgWeather] saveMatchWeatherSnapshot warning:', err);
  }
}

function parseBmkgSlotTimestampMs(slot: any, timezone?: string): number | null {
  if (slot?.datetime && typeof slot.datetime === 'string') {
    const ms = Date.parse(slot.datetime);
    if (!isNaN(ms)) return ms;
  }
  if (slot?.utc_datetime && typeof slot.utc_datetime === 'string') {
    const iso = slot.utc_datetime.replace(' ', 'T') + 'Z';
    const ms = Date.parse(iso);
    if (!isNaN(ms)) return ms;
  }
  if (slot?.local_datetime && typeof slot.local_datetime === 'string') {
    const offset =
      timezone === 'Asia/Makassar'
        ? '+08:00'
        : timezone === 'Asia/Jayapura'
          ? '+09:00'
          : '+07:00';
    const iso = slot.local_datetime.replace(' ', 'T') + offset;
    const ms = Date.parse(iso);
    if (!isNaN(ms)) return ms;
  }
  return null;
}

export async function fetchBmkgForecastForMatch(
  adm4: string,
  regionName: string,
  matchDate: Date | string
): Promise<BmkgWeatherForecast> {
  const cleanAdm4 = (adm4 || '').trim();
  const fallbackLabel = regionName || cleanAdm4;

  if (!cleanAdm4 || !/^[0-9.]+$/.test(cleanAdm4)) {
    return {
      status: 'unavailable',
      adm4: cleanAdm4,
      regionName,
      locationLabel: fallbackLabel,
      message: 'Kode wilayah BMKG belum valid.',
    };
  }

  const targetMs = new Date(matchDate).getTime();
  if (isNaN(targetMs)) {
    return {
      status: 'unavailable',
      adm4: cleanAdm4,
      regionName,
      locationLabel: fallbackLabel,
      message: 'Waktu pertandingan belum valid.',
    };
  }

  // Bulatkan jam kick-off ke awal jam (misal 19:30 -> 19:00, 19:00 -> 19:00)
  const targetFlooredMs = Math.floor(targetMs / (60 * 60 * 1000)) * (60 * 60 * 1000);

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const res = await fetch(
      `https://api.bmkg.go.id/publik/prakiraan-cuaca?adm4=${encodeURIComponent(cleanAdm4)}`,
      {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'FootballClubApp/2.3 (BMKG Weather Integration)',
        },
        signal: controller.signal,
        next: { revalidate: 1800 },
      }
    );
    clearTimeout(timer);

    if (!res.ok) {
      return {
        status: 'unavailable',
        adm4: cleanAdm4,
        regionName,
        locationLabel: fallbackLabel,
        message: 'Data prakiraan cuaca BMKG sedang tidak dapat diakses.',
      };
    }

    const json = await res.json();
    const lokasi = json?.lokasi || json?.data?.[0]?.lokasi || null;
    const timezone: string = lokasi?.timezone || 'Asia/Jakarta';

    const bmkgLocationLabel = lokasi
      ? [lokasi.desa, lokasi.kecamatan, lokasi.kotkab]
          .filter(Boolean)
          .join(', ')
      : fallbackLabel;

    const locationLabel = bmkgLocationLabel || fallbackLabel;

    const cuacaRaw = json?.data?.[0]?.cuaca;
    const slots: Array<{ slot: any; ms: number }> = [];
    if (Array.isArray(cuacaRaw)) {
      for (const item of cuacaRaw) {
        const innerList = Array.isArray(item) ? item : [item];
        for (const inner of innerList) {
          if (inner && typeof inner === 'object') {
            const ms = parseBmkgSlotTimestampMs(inner, timezone);
            if (ms !== null) slots.push({ slot: inner, ms });
          }
        }
      }
    }

    if (slots.length === 0) {
      return {
        status: 'unavailable',
        adm4: cleanAdm4,
        regionName,
        locationLabel,
        message: 'Data prakiraan cuaca BMKG untuk wilayah ini belum tersedia.',
      };
    }

    slots.sort((a, b) => a.ms - b.ms);

    // Prioritaskan slot prakiraan pada jam yang sudah dibulatkan ke bawah (<= targetFlooredMs dalam rentang 3 jam).
    // Contoh: main 19:30 -> dibulatkan 19:00 -> ambil slot 19:00; main 19:00 -> ambil slot 19:00.
    const THREE_HOURS_MS = 3 * 60 * 60 * 1000;
    let bestEntry: { slot: any; ms: number } | null = null;

    for (const entry of slots) {
      const delta = targetFlooredMs - entry.ms;
      if (delta >= 0 && delta <= THREE_HOURS_MS) {
        if (!bestEntry || entry.ms > bestEntry.ms) {
          bestEntry = entry;
        }
      }
    }

    // Fallback: jika target tepat di awal jendela prakiraan (sedikit sebelum slot pertama), ambil terdekat <= 3 jam
    if (!bestEntry) {
      let minAbsDiff = Infinity;
      for (const entry of slots) {
        const absDiff = Math.abs(entry.ms - targetFlooredMs);
        if (absDiff <= THREE_HOURS_MS && absDiff < minAbsDiff) {
          minAbsDiff = absDiff;
          bestEntry = entry;
        }
      }
    }

    if (!bestEntry) {
      return {
        status: 'out_of_range',
        adm4: cleanAdm4,
        regionName,
        locationLabel,
        message:
          'Prakiraan cuaca resmi BMKG hanya tersedia hingga 3 hari ke depan (H-3 sebelum kick-off).',
      };
    }

    const bestSlot = bestEntry.slot;
    const tempVal =
      bestSlot.t !== undefined && bestSlot.t !== null && !isNaN(Number(bestSlot.t))
        ? Number(bestSlot.t)
        : null;
    const huVal =
      bestSlot.hu !== undefined && bestSlot.hu !== null && !isNaN(Number(bestSlot.hu))
        ? Number(bestSlot.hu)
        : null;

    return {
      status: 'available',
      adm4: cleanAdm4,
      regionName,
      locationLabel,
      weatherDesc: String(bestSlot.weather_desc || bestSlot.weather_desc_en || '—').trim(),
      temperatureC: tempVal,
      humidityPct: huVal,
      forecastImageUrl:
        typeof bestSlot.image === 'string' && bestSlot.image.startsWith('http')
          ? bestSlot.image
          : null,
    };
  } catch (err) {
    console.warn('[bmkgWeather] fetchBmkgForecastForMatch warning:', err);
    return {
      status: 'unavailable',
      adm4: cleanAdm4,
      regionName,
      locationLabel: fallbackLabel,
      message: 'Gagal memuat data cuaca BMKG saat ini.',
    };
  }
}

export async function getOrFetchMatchWeather(
  matchId: string,
  adm4: string,
  regionName: string,
  matchDate: Date | string,
  matchStatus: 'scheduled' | 'live' | 'finished'
): Promise<BmkgWeatherForecast | null> {
  if (!adm4) return null;

  if (matchStatus === 'finished') {
    const saved = await getMatchWeatherSnapshot(matchId);
    if (saved) return saved;
    const liveAttempt = await fetchBmkgForecastForMatch(adm4, regionName, matchDate);
    if (liveAttempt.status === 'available') {
      await saveMatchWeatherSnapshot(matchId, liveAttempt);
      return liveAttempt;
    }
    return null;
  }

  const liveForecast = await fetchBmkgForecastForMatch(adm4, regionName, matchDate);
  if (liveForecast.status === 'available') {
    await saveMatchWeatherSnapshot(matchId, liveForecast);
    return liveForecast;
  }

  // Jika sedang live/scheduled tapi API gagal sementara, cek snapshot sebelumnya
  const fallbackSaved = await getMatchWeatherSnapshot(matchId);
  if (fallbackSaved) return fallbackSaved;

  return liveForecast;
}
