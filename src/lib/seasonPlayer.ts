export interface SeasonPlayerOverride {
  photoUrl?: string;
  number?: number;
  enrolledAt?: string; // ISO timestamp (or YYYY-MM-DD) when player joined/was pulled into this season
  inactiveSince?: string; // stored under _meta when player becomes Inactive
  injuredSince?: string; // stored under _meta when player becomes Injured/Cedera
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
 * Extracts the 4-digit season year for a match (from seasonName, season.name, or matchDate).
 */
export function getMatchSeasonYear(
  match: { seasonName?: string | null; season?: { name?: string | null } | null; matchDate?: Date | string | null } | null | undefined
): number {
  if (!match) return 0;
  const rawSeason = String(match.seasonName || match.season?.name || '').trim();
  const yearMatch = rawSeason.match(/\d{4}/)?.[0];
  if (yearMatch) return parseInt(yearMatch, 10);
  if (match.matchDate) {
    const d = new Date(match.matchDate);
    if (!isNaN(d.getTime())) return d.getFullYear();
  }
  return 0;
}

/**
 * Reads status-transition timestamps (`inactiveSince`, `injuredSince`) from `player.seasonData._meta`.
 */
export function getPlayerStatusMeta(player: { seasonData?: any } | null | undefined): {
  inactiveSince?: string;
  injuredSince?: string;
} {
  if (!player) return {};
  const seasonMap = parsePlayerSeasonData(player.seasonData);
  const meta = seasonMap['_meta'];
  return {
    inactiveSince: meta?.inactiveSince,
    injuredSince: meta?.injuredSince,
  };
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
  const keys = Object.keys(seasonMap).filter((k) => k !== '_meta');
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
  player: { name?: string | null; slug?: string | null; joinDate?: Date | string | null; seasonData?: any } | null | undefined,
  match: { seasonName?: string | null; season?: { name?: string | null } | null; matchDate?: Date | string | null } | null | undefined
): boolean {
  if (!player || !match || !match.matchDate) return true;

  const matchDateObj = new Date(match.matchDate);
  if (isNaN(matchDateObj.getTime())) return true;
  const matchDateMs = matchDateObj.getTime();
  const matchWibDate = toWibDateKey(match.matchDate);

  const seasonOverride = getMatchSeasonOverride(player, match);
  let effectiveEnrolledAt = seasonOverride?.enrolledAt ? String(seasonOverride.enrolledAt).trim() : '';

  // Legacy fallback for Kaka who was pulled into Season 2026 on 2026-12-09 before per-season enrolledAt tracking existed
  if (!effectiveEnrolledAt) {
    const matchSeasonYear = getMatchSeasonYear(match);
    if (matchSeasonYear === 2026) {
      const pName = String(player.name || '').trim().toLowerCase();
      const pSlug = String(player.slug || '').trim().toLowerCase();
      const isKaka =
        pName === 'kaka' ||
        pSlug === 'kaka' ||
        /\bkaka\b/.test(pName) ||
        /(^|-)kaka($|-)/.test(pSlug);
      if (isKaka) {
        effectiveEnrolledAt = '2026-12-09T11:30:00.000Z';
      }
    }
  }

  if (effectiveEnrolledAt) {
    if (effectiveEnrolledAt.includes('T') || effectiveEnrolledAt.includes(':')) {
      const enrolledMs = new Date(effectiveEnrolledAt).getTime();
      if (!isNaN(enrolledMs)) {
        return matchDateMs >= enrolledMs;
      }
    }
    const enrolledWib = toWibDateKey(effectiveEnrolledAt);
    if (enrolledWib && matchWibDate) {
      return matchWibDate >= enrolledWib;
    }
  }

  const joinWibDate = toWibDateKey(player.joinDate);
  if (joinWibDate !== null) {
    return matchWibDate !== null && matchWibDate >= joinWibDate;
  }

  return true;
}

/**
 * Resolves the display status for a match where a player was NOT in the lineup.
 * - Season 2025 (and earlier) NEVER displays "Inactive".
 * - Explicit per-match reasons (`declineReason`) always take priority over current live status.
 * - Live "Inactive" / "Cedera" fallback ONLY applies to season >= 2026 matches that occurred
 *   on or after `inactiveSince` / `injuredSince` (when the player was actually Inactive/Injured).
 */
export function resolveNonSquadMatchStatus(
  player: { status?: string | null; seasonData?: any } | null | undefined,
  match: { seasonName?: string | null; season?: { name?: string | null } | null; matchDate?: Date | string | null } | null | undefined,
  attendance?: {
    status?: string | null;
    declineReason?: string | null;
    invitedAt?: Date | string | null;
    declinedAt?: Date | string | null;
  } | null
): string {
  const matchSeasonYear = getMatchSeasonYear(match);
  const isPre2026Season = matchSeasonYear > 0 && matchSeasonYear <= 2025;

  if (attendance?.declineReason?.trim()) {
    const reason = attendance.declineReason.trim();
    const reasonLower = reason.toLowerCase();
    if (reasonLower === 'tidak masuk skuad' || reasonLower === 'tidak terdaftar') {
      return 'Tidak terdaftar';
    }
    if (reasonLower.includes('exempt')) {
      return isPre2026Season ? 'Tidak terdaftar' : 'Inactive';
    }
    if (isPre2026Season && (reasonLower === 'inactive' || reasonLower === 'nonaktif')) {
      return 'Tidak terdaftar';
    }
    return reason;
  }

  if (
    attendance &&
    (attendance.status === 'INVITED' ||
      attendance.status === 'CONFIRMED' ||
      Boolean(attendance.invitedAt) ||
      Boolean(attendance.declinedAt))
  ) {
    return 'Tidak terdaftar';
  }

  if (isPre2026Season) {
    return 'Tidak terdaftar';
  }

  const pStatus = (player?.status || '').toLowerCase().trim();
  const matchDateMs = match?.matchDate ? new Date(match.matchDate).getTime() : NaN;
  const meta = getPlayerStatusMeta(player);

  if (pStatus === 'inactive') {
    if (meta.inactiveSince) {
      const sinceMs = new Date(meta.inactiveSince).getTime();
      if (!isNaN(sinceMs) && !isNaN(matchDateMs) && matchDateMs < sinceMs) {
        return 'Tidak terdaftar';
      }
    }
    return 'Inactive';
  }

  if (pStatus === 'injured' || pStatus === 'cedera') {
    if (meta.injuredSince) {
      const sinceMs = new Date(meta.injuredSince).getTime();
      if (!isNaN(sinceMs) && !isNaN(matchDateMs) && matchDateMs < sinceMs) {
        return 'Tidak terdaftar';
      }
    }
    return 'Cedera';
  }

  return 'Tidak terdaftar';
}

/**
 * Determines whether a player had LOAN / Guest status in a specific match.
 * Preserves historical LOAN status if the match occurred BEFORE the player's joinDate
 * or in a season the player was not officially enrolled in.
 */
export function isPlayerLoanInMatch(
  player: {
    isGuest?: boolean;
    joinDate?: string | Date | null;
    seasons?: Array<{ id?: string; name?: string; year?: number | string }>;
    playerType?: string | null;
    status?: string | null;
  } | null | undefined,
  match: {
    matchDate?: string | Date | null;
    seasonName?: string | null;
  } | null | undefined,
  explicitPlayerType?: string | null
): boolean {
  if (!player) return false;

  const pType = (explicitPlayerType || player.playerType || '').toUpperCase();
  if (Boolean(player.isGuest) || pType === 'LOAN' || pType === 'GUEST') {
    return true;
  }
  if (typeof player.status === 'string' && player.status.trim().toUpperCase() === 'LOAN') {
    return true;
  }

  if (!match) return false;

  const joinWibDate = toWibDateKey(player.joinDate);
  const matchWibDate = toWibDateKey(match.matchDate);
  if (joinWibDate !== null && matchWibDate !== null && matchWibDate < joinWibDate) {
    return true;
  }

  const seasonsArr = Array.isArray(player.seasons) ? player.seasons : [];
  if (seasonsArr.length > 0 && (match.seasonName || match.matchDate)) {
    const playerSeasonNames = new Set(
      seasonsArr.map((s) => s.name?.trim().toLowerCase()).filter(Boolean)
    );
    const playerSeasonYears = new Set(
      seasonsArr
        .map((s) => s.year?.toString() || s.name?.match(/\d{4}/)?.[0])
        .filter(Boolean)
    );
    const hasEnrollment = playerSeasonNames.size > 0 || playerSeasonYears.size > 0;
    if (hasEnrollment) {
      const mSeasonLower = (match.seasonName || '').trim().toLowerCase();
      const seasonYear = match.seasonName
        ? match.seasonName.match(/\d{4}/)?.[0] || match.seasonName
        : match.matchDate
        ? new Date(match.matchDate).getFullYear().toString()
        : '';
      const isEnrolledInMatchSeason =
        (mSeasonLower && playerSeasonNames.has(mSeasonLower)) ||
        (seasonYear && playerSeasonYears.has(seasonYear));
      if (!isEnrolledInMatchSeason) {
        return true;
      }
    }
  }

  return false;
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
