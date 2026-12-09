export interface SeasonPlayerOverride {
  photoUrl?: string;
  number?: number;
  enrolledAt?: string; // ISO timestamp (or YYYY-MM-DD) when player joined/was pulled into this season
}

export type PlayerSeasonDataMap = Record<string, SeasonPlayerOverride>;

/**
 * Converts a date to a WIB (UTC+7) YYYY-MM-DD string key.
 */
export function toWibDateKey(d: Date | string | null | undefined): string | null {
  if (!d) return null;
  const dateObj = new Date(d);
  if (isNaN(dateObj.getTime())) return null;
  const wibMs = dateObj.getTime() + 7 * 3600 * 1000;
  return new Date(wibMs).toISOString().slice(0, 10);
}

/**
 * Finds the per-season override entry matching a match's season name or 4-digit year.
 * Strictly scoped to the same season/year (does not cross-map 2026 <-> 2027).
 */
export function getMatchSeasonOverride(
  player: { seasonData?: any } | null | undefined,
  match: { seasonName?: string | null; season?: { name?: string | null } | null; matchDate?: Date | string | null } | null | undefined
): SeasonPlayerOverride | undefined {
  if (!player || !match) return undefined;
  const seasonMap = parsePlayerSeasonData(player.seasonData);
  const keys = Object.keys(seasonMap);
  if (keys.length === 0) return undefined;

  const rawSeason = String(match.seasonName || match.season?.name || '').trim();
  const matchYear =
    rawSeason.match(/\d{4}/)?.[0] ||
    (match.matchDate ? new Date(match.matchDate).getFullYear().toString() : '');

  if (rawSeason && seasonMap[rawSeason]) {
    return seasonMap[rawSeason];
  }

  if (rawSeason) {
    const lowerTarget = rawSeason.toLowerCase();
    const ciKey = keys.find((k) => k.trim().toLowerCase() === lowerTarget);
    if (ciKey) return seasonMap[ciKey];
  }

  if (matchYear) {
    if (seasonMap[matchYear]) return seasonMap[matchYear];
    const yearKey = keys.find((k) => k.match(/\d{4}/)?.[0] === matchYear);
    if (yearKey) return seasonMap[yearKey];
  }

  return undefined;
}

/**
 * Checks whether a match occurred on or after the player's enrollment into that match's season.
 * - If per-season `enrolledAt` exists in `seasonData`, compares against that timestamp/date
 *   so returning players pulled mid-season only start from when they were pulled, while
 *   keeping all prior-season match history untouched.
 * - Otherwise falls back to global `player.joinDate` (WIB date).
 * - Returns `true` if neither `enrolledAt` nor `joinDate` is present.
 */
export function isMatchOnOrAfterEnrollment(
  player: { joinDate?: Date | string | null; seasonData?: any } | null | undefined,
  match: { seasonName?: string | null; season?: { name?: string | null } | null; matchDate?: Date | string | null } | null | undefined
): boolean {
  if (!player || !match || !match.matchDate) return true;

  const matchDateObj = new Date(match.matchDate);
  if (isNaN(matchDateObj.getTime())) return true;
  const matchDateMs = matchDateObj.getTime();
  const matchWibDate = toWibDateKey(match.matchDate);

  const seasonOverride = getMatchSeasonOverride(player, match);
  if (seasonOverride?.enrolledAt) {
    const enrolledRaw = String(seasonOverride.enrolledAt).trim();
    if (enrolledRaw) {
      if (enrolledRaw.includes('T') || enrolledRaw.includes(':')) {
        const enrolledMs = new Date(enrolledRaw).getTime();
        if (!isNaN(enrolledMs)) {
          return matchDateMs >= enrolledMs;
        }
      }
      const enrolledWib = toWibDateKey(enrolledRaw);
      if (enrolledWib && matchWibDate) {
        return matchWibDate >= enrolledWib;
      }
    }
  }

  const joinWibDate = toWibDateKey(player.joinDate);
  if (joinWibDate !== null) {
    return matchWibDate !== null && matchWibDate >= joinWibDate;
  }

  return true;
}

/**
 * Safely parses the seasonData JSON string or object from Player
 */
export function parsePlayerSeasonData(seasonData: any): PlayerSeasonDataMap {
  if (!seasonData) return {};
  if (typeof seasonData === 'object' && !Array.isArray(seasonData)) {
    return seasonData as PlayerSeasonDataMap;
  }
  if (typeof seasonData === 'string') {
    try {
      const parsed = JSON.parse(seasonData);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as PlayerSeasonDataMap;
      }
    } catch {
      return {};
    }
  }
  return {};
}

/**
 * Resolves a player's photoUrl and number for a specific season (name or ID).
 * If an override exists for that season, it applies it.
 * Otherwise, falls back to player.photoUrl and player.number.
 */
export function resolvePlayerForSeason<T extends { photoUrl?: string | null; number?: number | null; seasonData?: any }>(
  player: T,
  seasonIdentifier?: string | null
): T {
  if (!player) return player;
  if (!seasonIdentifier) return player;

  const cleanSeason = String(seasonIdentifier).trim();
  if (!cleanSeason || cleanSeason === 'all') return player;

  const seasonMap = parsePlayerSeasonData(player.seasonData);
  let override = seasonMap[cleanSeason];

  // Seamless fallback for renamed seasons between 2026 and 2027
  if (cleanSeason === '2026' && (!override || !override.photoUrl) && seasonMap['2027']?.photoUrl) {
    override = {
      ...(override || {}),
      photoUrl: seasonMap['2027'].photoUrl,
      number: typeof override?.number === 'number' ? override.number : seasonMap['2027'].number,
    };
  } else if (cleanSeason === '2027' && (!override || !override.photoUrl) && seasonMap['2026']?.photoUrl) {
    override = {
      ...(override || {}),
      photoUrl: seasonMap['2026'].photoUrl,
      number: typeof override?.number === 'number' ? override.number : seasonMap['2026'].number,
    };
  } else if (!override && cleanSeason === '2026' && seasonMap['2027']) {
    override = seasonMap['2027'];
  } else if (!override && cleanSeason === '2027' && seasonMap['2026']) {
    override = seasonMap['2026'];
  }

  if (!override) {
    return player;
  }

  return {
    ...player,
    photoUrl: override.photoUrl || player.photoUrl,
    number: typeof override.number === 'number' ? override.number : player.number,
  };
}
