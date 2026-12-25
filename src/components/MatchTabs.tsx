'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import TacticalPitch from '@/components/TacticalPitch';
import { useSystemSetting } from '@/context/SystemSettingContext';
import {
  Clock,
  Shield,
  Play,
  Trophy,
  Check,
  CloudSun,
  Sun,
  Cloud,
  CloudRain,
  CloudDrizzle,
  CloudLightning,
  Thermometer,
  Droplets,
  MapPin,
} from 'lucide-react';
import { formatWibDate, formatWibTime, parseWibDate } from '@/lib/date';
import ScrollReveal from '@/components/ScrollReveal';
import CompetitionLink from '@/components/CompetitionLink';
import { getYoutubeThumbnailUrl } from '@/lib/videoUtils';
import {
  StandingsRow,
  UnifiedCompetitionMatch,
  getStageSortOrder,
  resolveCompetitionLogo,
} from '@/lib/competitionHubUtils';
import { isPlayerLoanInMatch } from '@/lib/seasonPlayer';
import { ManualMatchClock, computeManualClockSnapshot } from '@/lib/manualMatchClockUtils';
import type { BmkgWeatherForecast } from '@/lib/bmkgWeather';

const BallIcon = ({ size = 16 }: { size?: number }) => (
  <i className="fa-regular fa-futbol text-amber-400 shrink-0 inline-block align-middle" style={{ fontSize: `${size}px` }} />
);

interface Player {
  id: string;
  name: string;
  slug: string;
  number: number;
  position: string;
  photoUrl: string;
  isGuest?: boolean;
  joinDate?: string | Date | null;
  seasons?: Array<{ id?: string; name?: string; year?: number | string }>;
}

interface LineupItem {
  id: string;
  isStarter: boolean;
  pitchPosition: string;
  positionName: string;
  player: Player;
}

interface EventItem {
  id: string;
  minute: number;
  type: string;
  description: string | null;
  player: Player;
  assistPlayer: Player | null;
}

interface AttendanceItem {
  id: string;
  playerId: string;
  playerType: string;
  playerName?: string | null;
  status: string; // 'INVITED' | 'CONFIRMED' | 'DECLINED'
  declineReason?: string | null;
  invitedAt?: string | Date | null;
  player?: Player;
}

interface MatchTabsProps {
  match: {
    id: string;
    seasonName?: string;
    opponentName: string;
    opponentLogo: string;
    matchDate: Date | string;
    competition: string;
    stage?: string | null;
    venue: string;
    isHome: boolean;
    status: string;
    homeScore: number | null;
    awayScore: number | null;
    formation: string;
    summary: string | null;
    duration?: number;
    extraTime?: number;
    isLiveEnabled?: boolean;
    sendWhatsAppInvite?: boolean;
    inviteNotes?: string | null;
    statusJourney?: string | Array<{ name: string; completed: boolean }> | null;
    lineups: LineupItem[];
    events: EventItem[];
    attendances?: AttendanceItem[];
  };
  h2hMatches?: Array<{
    id: string;
    opponentName: string;
    opponentLogo: string;
    matchDate: Date | string;
    competition: string;
    stage?: string | null;
    seasonName?: string;
    venue?: string | null;
    isHome: boolean;
    status: string;
    homeScore: number | null;
    awayScore: number | null;
    isCurrent?: boolean;
  }>;
  matchArticles?: Array<{
    id: string;
    title: string;
    slug: string;
    category: string;
    thumbnail: string;
    content: string;
    publishedAt: Date | string;
  }>;
  matchVideos?: Array<{
    id: string;
    title: string;
    youtubeUrl: string;
    youtubeId?: string | null;
    publishedAt: Date | string;
  }>;
  competitionTabData?: {
    mode: 'LEAGUE' | 'TOURNAMENT';
    competitionName: string;
    standings: StandingsRow[];
    matches: UnifiedCompetitionMatch[];
  } | null;
  competitionLogos?: Record<string, string>;
  manualClock?: ManualMatchClock | null;
  weatherForecast?: BmkgWeatherForecast | null;
}

const getArticleMainThumb = (thumbnail: string) => {
  if (!thumbnail) return '/LOGIN.webp';
  return thumbnail.split('|||')[0] || '/LOGIN.webp';
};

const DEFAULT_STATUS_JOURNEY: Array<{ name: string; completed: boolean }> = [
  { name: 'PENJARINGAN', completed: false },
  { name: 'LAWAN', completed: false },
  { name: 'FIX', completed: false },
];

function parseStatusJourneyState(input: any): { enabled: boolean; items: Array<{ name: string; completed: boolean }> } {
  if (!input) return { enabled: true, items: DEFAULT_STATUS_JOURNEY };
  try {
    const parsed = typeof input === 'string' ? JSON.parse(input) : input;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      if (parsed.enabled === false) {
        return { enabled: false, items: [] };
      }
      const rawItems = Array.isArray(parsed.items) && parsed.items.length > 0 ? parsed.items : DEFAULT_STATUS_JOURNEY;
      return {
        enabled: true,
        items: rawItems.map((item: any) => ({
          name: typeof item === 'string' ? item : (item.name || ''),
          completed: typeof item === 'object' ? Boolean(item.completed) : false,
        })),
      };
    }
    if (Array.isArray(parsed) && parsed.length > 0) {
      return {
        enabled: true,
        items: parsed.map((item: any) => ({
          name: typeof item === 'string' ? item : (item.name || ''),
          completed: typeof item === 'object' ? Boolean(item.completed) : false,
        })),
      };
    }
  } catch {
    // fallback
  }
  return { enabled: true, items: DEFAULT_STATUS_JOURNEY };
}

const positionCoordinates: Record<string, { top: number; left: number }> = {
  GK: { top: 86, left: 50 },
  LB: { top: 68, left: 16 },
  CB1: { top: 72, left: 37 },
  CB2: { top: 72, left: 63 },
  RB: { top: 68, left: 84 },
  CM1: { top: 50, left: 32 },
  CM2: { top: 50, left: 68 },
  CAM: { top: 34, left: 50 },
  LW: { top: 16, left: 18 },
  ST: { top: 12, left: 50 },
  RW: { top: 16, left: 82 },
  CDM1: { top: 56, left: 36 },
  CDM2: { top: 56, left: 64 },
  LM: { top: 34, left: 18 },
  RM: { top: 34, left: 82 },
  CF: { top: 14, left: 50 },
};

export default function MatchTabs({
  match,
  h2hMatches = [],
  matchArticles = [],
  matchVideos = [],
  competitionTabData = null,
  competitionLogos = {},
  manualClock = null,
  weatherForecast = null,
}: MatchTabsProps) {
  const { teamName, teamLogo, playerDefaultPhoto } = useSystemSetting();
  const defaultPlayerTemplate = playerDefaultPhoto || '/playertemplate.webp';
  const [activeTab, setActiveTab] = useState<'summary' | 'lineup' | 'squad' | 'info' | 'competition' | 'h2h' | 'news' | 'video'>('lineup');
  const [activeBracketRound, setActiveBracketRound] = useState<string>('ALL');

  const hasCompetitionTab = Boolean(
    competitionTabData &&
      (competitionTabData.mode === 'LEAGUE' || competitionTabData.mode === 'TOURNAMENT')
  );
  const hasH2H = Array.isArray(h2hMatches) && h2hMatches.length > 0;
  const hasNews = Array.isArray(matchArticles) && matchArticles.length > 0;
  const hasVideos = Array.isArray(matchVideos) && matchVideos.length > 0;

  const compBracketRounds = React.useMemo(() => {
    if (!competitionTabData || competitionTabData.mode !== 'TOURNAMENT') return [];
    const map = new Map<string, UnifiedCompetitionMatch[]>();
    for (const m of competitionTabData.matches || []) {
      const key = m.stage || 'PERTANDINGAN';
      const arr = map.get(key) || [];
      arr.push(m);
      map.set(key, arr);
    }
    return Array.from(map.entries()).sort(
      ([a], [b]) => getStageSortOrder(a, 'TOURNAMENT') - getStageSortOrder(b, 'TOURNAMENT')
    );
  }, [competitionTabData]);

  // Attendance local state (synced with parent & live updates)
  const [localAttendances, setLocalAttendances] = React.useState<AttendanceItem[]>(match.attendances || []);

  React.useEffect(() => {
    setLocalAttendances(match.attendances || []);
  }, [match.attendances]);

  React.useEffect(() => {
    const handleUpdate = (e: any) => {
      if (e.detail?.playerId && e.detail?.status) {
        setLocalAttendances((prev) => {
          const idx = prev.findIndex((a) => a.playerId === e.detail.playerId);
          if (idx !== -1) {
            const next = [...prev];
            next[idx] = { ...next[idx], status: e.detail.status };
            return next;
          }
          return prev;
        });
      }
    };
    window.addEventListener('player_attendance_updated', handleUpdate);
    return () => window.removeEventListener('player_attendance_updated', handleUpdate);
  }, []);

  const getPosWeight = (pos: string, pitchPos?: string): number => {
    const p = (pos || '').toUpperCase();
    const pitchP = (pitchPos || '').toUpperCase();

    if (p === 'GK' || p === 'GOALKEEPER' || pitchP === 'GK') return 1;
    if (p === 'DF' || p === 'DEFENDER' || ['CB', 'LB', 'RB', 'LWB', 'RWB', 'DF'].includes(pitchP)) return 2;
    if (p === 'MF' || p === 'MIDFIELDER' || ['CM', 'CAM', 'CDM', 'LM', 'RM', 'MF'].includes(pitchP)) return 3;
    if (p === 'FW' || p === 'FORWARD' || ['ST', 'CF', 'LW', 'RW', 'FW'].includes(pitchP)) return 4;
    return 5;
  };

  // Deteksi otomatis kiper (pemain yang posisinya paling bawah di lineup lapangan)
  let maxTopY = -Infinity;
  let detectedGkLineupId: string | null = null;
  let detectedGkPlayerId: string | null = null;

  const rawStarters = (match.lineups || []).filter((l) => l.isStarter && l.player);
  for (const s of rawStarters) {
    let y = 50;
    if ((s as any).y != null && !isNaN(Number((s as any).y))) {
      y = Number((s as any).y);
    } else if (s.pitchPosition && positionCoordinates[s.pitchPosition]) {
      y = positionCoordinates[s.pitchPosition].top;
    } else if (
      (s.pitchPosition || '').toUpperCase() === 'GK' ||
      (s.positionName || '').toUpperCase().includes('GOAL') ||
      (s.player?.position || '').toUpperCase() === 'GK' ||
      (s.player?.position || '').toUpperCase().includes('GOAL')
    ) {
      y = 86;
    } else if ((s.player?.position || '').toUpperCase().includes('DEF') || ['CB', 'LB', 'RB', 'DF'].includes(s.pitchPosition)) {
      y = 70;
    } else {
      y = 30;
    }

    if (y > maxTopY) {
      maxTopY = y;
      detectedGkLineupId = s.id;
      detectedGkPlayerId = s.player?.id;
    }
  }

  // Jika ada pergantian kiper (sub_in yang menggantikan kiper utama)
  const gkSubEvent = (match.events || []).find(
    (e: any) => e.type === 'sub' && (e.playerId === detectedGkPlayerId || e.player?.id === detectedGkPlayerId)
  );
  const subInGkPlayerId = gkSubEvent ? ((gkSubEvent as any).assistPlayerId || gkSubEvent.assistPlayer?.id) : null;

  const sortLineupsByPosition = (list: LineupItem[]) => {
    return [...list].sort((a, b) => {
      const isAGk = a.id === detectedGkLineupId || a.player?.id === detectedGkPlayerId;
      const isBGk = b.id === detectedGkLineupId || b.player?.id === detectedGkPlayerId;
      if (isAGk && !isBGk) return -1;
      if (!isAGk && isBGk) return 1;

      const wA = getPosWeight(a.player?.position || a.positionName, a.pitchPosition);
      const wB = getPosWeight(b.player?.position || b.positionName, b.pitchPosition);
      if (wA !== wB) return wA - wB;
      return (a.player?.number || 0) - (b.player?.number || 0);
    });
  };

  const starters = sortLineupsByPosition(match.lineups.filter((l) => l.isStarter));
  const starterPlayerIds = new Set<string>();
  for (const s of starters) {
    if (s.player?.id) starterPlayerIds.add(s.player.id);
    if ((s as any).playerId) starterPlayerIds.add((s as any).playerId);
  }
  const bench = sortLineupsByPosition(
    match.lineups.filter(
      (l) => !l.isStarter && !starterPlayerIds.has(l.player?.id) && !starterPlayerIds.has((l as any).playerId)
    )
  );
  const hasLineup = starters.length > 0;

  const confirmedAttendances = localAttendances.filter(
    (a) => a.status === 'CONFIRMED' && Boolean(a.player)
  );
  const invitedAttendances = localAttendances.filter(
    (a) => a.status === 'INVITED' && Boolean(a.player)
  );

  const sortedConfirmedAttendances = [...confirmedAttendances].sort((a, b) => {
    const wA = getPosWeight(a.player?.position || '');
    const wB = getPosWeight(b.player?.position || '');
    if (wA !== wB) return wA - wB;
    return (a.player?.number || 0) - (b.player?.number || 0);
  });

  // Helper to find all events for a specific player in exact chronological minute order matching summary
  const getPlayerChronologicalEvents = (playerId: string) => {
    const rawEvts: Array<{ id: string; type: string; minute: number }> = [];

    (match.events || []).forEach((e, idx) => {
      const isPlayer = (e.player && e.player.id === playerId);
      const isAssist = (e.assistPlayer && e.assistPlayer.id === playerId);

      if (e.type === 'sub') {
        if (isPlayer) rawEvts.push({ id: `${e.id || idx}-subin`, type: 'sub_in', minute: e.minute });
        if (isAssist) rawEvts.push({ id: `${e.id || idx}-subout`, type: 'sub_out', minute: e.minute });
      } else if (e.type === 'goal' || e.type === 'own_goal' || e.type === 'penalty') {
        if (isPlayer) rawEvts.push({ id: `${e.id || idx}-${e.type}`, type: e.type, minute: e.minute });
        if (isAssist) rawEvts.push({ id: `${e.id || idx}-ast`, type: 'assist', minute: e.minute });
      } else if (e.type === 'yellow_card' || e.type === 'second_yellow' || e.type === 'red_card') {
        if (isPlayer) rawEvts.push({ id: `${e.id || idx}-${e.type}`, type: e.type, minute: e.minute });
      }
    });

    return rawEvts.sort((a, b) => a.minute - b.minute);
  };

  // Hitung berapa kali setiap pemain KELUAR (digantikan) - bisa lebih dari 1x
  const subbedOutCount: Record<string, number> = {};
  match.events
    .filter((e) => e.type === 'sub' && e.assistPlayer?.id)
    .forEach((e) => {
      const id = e.assistPlayer!.id;
      subbedOutCount[id] = (subbedOutCount[id] || 0) + 1;
    });

  // Hitung berapa kali setiap pemain MASUK sebagai pengganti - bisa lebih dari 1x
  const subbedInCount: Record<string, number> = {};
  match.events
    .filter((e) => e.type === 'sub')
    .forEach((e) => {
      const id = e.player.id;
      subbedInCount[id] = (subbedInCount[id] || 0) + 1;
    });

  const pitchEvents = match.events
    .filter((e) => !['gk_sub', 'opponent_goal', 'opponent_own_goal', 'opponent_penalty'].includes(e.type))
    .map((e) => ({
      id: e.id,
      playerId: e.player?.id || '',
      type: e.type,
      assistPlayerId: e.assistPlayer?.id || undefined,
      minute: e.minute,
      player: e.player,
      assistPlayer: e.assistPlayer,
    }));

  const dur = match.duration || 60;
  const htMinute = Math.floor(dur / 2);
  const ftMinute = dur;

  const startMs = new Date(match.matchDate).getTime();
  const nowMs = new Date().getTime();
  const elapsedMin = Math.floor((nowMs - startMs) / 60000);
  const isManualMode = manualClock?.mode === 'manual';
  const manualSnapshot = isManualMode && manualClock ? computeManualClockSnapshot(manualClock, nowMs) : null;
  const isStarted = isManualMode
    ? Boolean(
        match.status === 'finished' ||
          match.status === 'live' ||
          manualSnapshot?.effectiveStatus === 'live' ||
          manualSnapshot?.effectiveStatus === 'finished'
      )
    : match.status === 'finished' || match.status === 'live' || (!isNaN(startMs) && nowMs >= startMs);

  // "ringkasan jangan muncul jika belum kickoff."
  // "list squad mana? itu tetap ada walaupun line up udah keluar, kecuali udah kickoff maka hilang"
  // "JIKA BELUM MELAKUKAN INVITE PEMAIN TAPI JADWAL UDAH DIBUAT, MAKA NAVIGASI SQUAD LIST JANGAN DULU DITAMPILKAN"
  // Hanya tampilkan navigasi Squad List jika admin benar-benar sudah melakukan invite:
  // Harus ada setidaknya 1 pemain dengan status INVITED, CONFIRMED, atau DECLINED, atau memiliki invitedAt
  const searchParams = useSearchParams();
  const isInvite = Boolean(searchParams?.get('p') || searchParams?.get('player'));
  const hasInvitedPlayers = localAttendances.some(
    (a) =>
      a.status === 'CONFIRMED' ||
      a.status === 'DECLINED' ||
      a.status === 'INVITED' ||
      Boolean(a.invitedAt)
  );

  const hasKickedOff = isStarted;
  // Jika pertandingan non-invite WA & admin baru memasukkan pemain ke cadangan saja (belum masuk starting/lapangan),
  // tampilkan sebagai Squad List sampai susunan starting diisi.
  const isNonInviteBenchAsSquad =
    match.sendWhatsAppInvite === false && starters.length === 0 && bench.length > 0;

  const squadListItems: Array<{ id: string; player: Player; playerType?: string }> =
    isNonInviteBenchAsSquad
      ? bench
          .filter((b) => Boolean(b.player))
          .map((b) => ({
            id: b.id,
            player: b.player,
            playerType: b.player?.isGuest ? 'LOAN' : 'SQUAD',
          }))
      : sortedConfirmedAttendances
          .filter((a) => Boolean(a.player))
          .map((a) => ({
            id: a.id,
            player: a.player!,
            playerType: a.playerType,
          }));

  const showSummaryTab = hasLineup && hasKickedOff;
  const showLineupTab = hasLineup;
  const showSquadTab = (!hasKickedOff && hasInvitedPlayers) || isNonInviteBenchAsSquad;
  const parsedStatusJourney = parseStatusJourneyState(match.statusJourney);
  const showStatusJourneySection =
    match.sendWhatsAppInvite === false &&
    parsedStatusJourney.enabled &&
    parsedStatusJourney.items.length > 0;
  const hasWeatherSection = Boolean(weatherForecast);
  const showInfoTab = !hasKickedOff && (showStatusJourneySection || hasWeatherSection);
  const journeyItems = parsedStatusJourney.items;

  const normalizeTab = (t?: string | null): 'summary' | 'lineup' | 'squad' | 'info' | 'competition' | 'h2h' | 'news' | 'video' | null => {
    if (!t) return null;
    const clean = t.toLowerCase().trim();
    if (clean === 'lineup' || clean === 'line-up' || clean === 'susunan-pemain') return 'lineup';
    if (clean === 'summary' || clean === 'ringkasan') return 'summary';
    if (clean === 'squad' || clean === 'skuad' || clean === 'squad-list') return 'squad';
    if (clean === 'info' || clean === 'informasi' || clean === 'status' || clean === 'status-laga' || clean === 'perjalanan') return 'info';
    if (clean === 'competition' || clean === 'klasemen' || clean === 'standings' || clean === 'bagan' || clean === 'bracket') return 'competition';
    if (clean === 'h2h' || clean === 'head-to-head') return 'h2h';
    if (clean === 'news' || clean === 'berita' || clean === 'artikel') return 'news';
    if (clean === 'video' || clean === 'videos' || clean === 'youtube') return 'video';
    return null;
  };

  const handleTabChange = (tab: 'summary' | 'lineup' | 'squad' | 'info' | 'competition' | 'h2h' | 'news' | 'video') => {
    setActiveTab(tab);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', tab);
      window.history.replaceState(null, '', url.toString());
    }
  };

  React.useEffect(() => {
    const rawTab = searchParams?.get('tab');
    const requested = normalizeTab(rawTab);

    let targetTab: 'summary' | 'lineup' | 'squad' | 'info' | 'competition' | 'h2h' | 'news' | 'video';

    if (requested === 'lineup' && showLineupTab) {
      targetTab = 'lineup';
    } else if (requested === 'summary' && showSummaryTab) {
      targetTab = 'summary';
    } else if (requested === 'squad' && showSquadTab) {
      targetTab = 'squad';
    } else if (requested === 'info' && showInfoTab) {
      targetTab = 'info';
    } else if (requested === 'competition' && hasCompetitionTab) {
      targetTab = 'competition';
    } else if (requested === 'h2h' && hasH2H) {
      targetTab = 'h2h';
    } else if (requested === 'news' && hasNews) {
      targetTab = 'news';
    } else if (requested === 'video' && hasVideos) {
      targetTab = 'video';
    } else if (isInvite && showSquadTab) {
      targetTab = 'squad';
    } else if (showLineupTab) {
      targetTab = 'lineup';
    } else if (showSummaryTab) {
      targetTab = 'summary';
    } else if (showSquadTab) {
      targetTab = 'squad';
    } else if (showInfoTab) {
      targetTab = 'info';
    } else if (hasCompetitionTab) {
      targetTab = 'competition';
    } else if (hasH2H) {
      targetTab = 'h2h';
    } else if (hasNews) {
      targetTab = 'news';
    } else if (hasVideos) {
      targetTab = 'video';
    } else {
      targetTab = 'lineup';
    }

    setActiveTab(targetTab);

    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.searchParams.get('tab') !== targetTab) {
        url.searchParams.set('tab', targetTab);
        window.history.replaceState(null, '', url.toString());
      }
    }
  }, [showLineupTab, showSummaryTab, showSquadTab, showInfoTab, hasCompetitionTab, hasH2H, hasNews, hasVideos, isInvite, searchParams]);

  React.useEffect(() => {
    const handlePopState = () => {
      if (typeof window === 'undefined') return;
      const sp = new URLSearchParams(window.location.search);
      const req = normalizeTab(sp.get('tab'));
      if (req === 'lineup' && showLineupTab) setActiveTab('lineup');
      else if (req === 'summary' && showSummaryTab) setActiveTab('summary');
      else if (req === 'squad' && showSquadTab) setActiveTab('squad');
      else if (req === 'info' && showInfoTab) setActiveTab('info');
      else if (req === 'competition' && hasCompetitionTab) setActiveTab('competition');
      else if (req === 'h2h' && hasH2H) setActiveTab('h2h');
      else if (req === 'news' && hasNews) setActiveTab('news');
      else if (req === 'video' && hasVideos) setActiveTab('video');
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [showLineupTab, showSummaryTab, showSquadTab, showInfoTab, hasCompetitionTab, hasH2H, hasNews, hasVideos]);

  const isLiveMode = match.isLiveEnabled !== false;

  // Filter raw events if in Non-Live mode and match is not finished yet
  let currentRawEvents = [...(match.events || [])];
  if (!isLiveMode && match.status !== 'finished') {
    currentRawEvents = currentRawEvents.filter((e) => e.minute <= Math.max(1, elapsedMin));
  }

  const timelineYellowCounts: Record<string, number> = {};
  const displayTimelineEvents: any[] = currentRawEvents.map((e) => {
    if (e.type === 'yellow_card' && e.player?.id) {
      timelineYellowCounts[e.player.id] = (timelineYellowCounts[e.player.id] || 0) + 1;
      if (timelineYellowCounts[e.player.id] >= 2) {
        return { ...e, type: 'second_yellow' };
      }
    }
    return e;
  });

  const hasK1 = displayTimelineEvents.some((e) => e.type === 'kickoff_1');
  const hasHT = displayTimelineEvents.some((e) => e.type === 'halftime');
  const hasK2 = displayTimelineEvents.some((e) => e.type === 'kickoff_2');
  const hasFT = displayTimelineEvents.some((e) => e.type === 'fulltime');

  if (isStarted && !isManualMode) {
    if (!hasK1 && (match.status === 'finished' || elapsedMin >= 1)) {
      displayTimelineEvents.push({ id: 'AUTO-K1-MARKER', minute: 1, type: 'kickoff_1', isSystem: true });
    }

    if (!isLiveMode) {
      // In Non Live mode, auto markers ONLY appear progressively as elapsed match time passes
      if (!hasHT && (match.status === 'finished' || elapsedMin >= htMinute)) {
        displayTimelineEvents.push({ id: 'AUTO-HT-MARKER', minute: htMinute, type: 'halftime', isSystem: true });
      }
      if (!hasK2 && (match.status === 'finished' || elapsedMin >= htMinute + 1)) {
        displayTimelineEvents.push({ id: 'AUTO-K2-MARKER', minute: htMinute + 1, type: 'kickoff_2', isSystem: true });
      }
      if (!hasFT && (match.status === 'finished' || elapsedMin >= dur)) {
        displayTimelineEvents.push({ id: 'AUTO-FT-MARKER', minute: ftMinute, type: 'fulltime', isSystem: true });
      }
    } else if (match.status === 'finished') {
      if (!hasHT) displayTimelineEvents.push({ id: 'AUTO-HT-MARKER', minute: htMinute, type: 'halftime', isSystem: true });
      if (!hasK2) displayTimelineEvents.push({ id: 'AUTO-K2-MARKER', minute: htMinute + 1, type: 'kickoff_2', isSystem: true });
      if (!hasFT) displayTimelineEvents.push({ id: 'AUTO-FT-MARKER', minute: ftMinute, type: 'fulltime', isSystem: true });
    }
  }

  // Sort timeline events ascending by minute
  displayTimelineEvents.sort((a, b) => a.minute - b.minute);

  return (
    <div className="space-y-0">
      {/* ═══════════════════════════════════════════════════ */}
      {/* TAB NAVIGATION: SUMMARY & LINE UP / SQUAD LIST      */}
      {/* ═══════════════════════════════════════════════════ */}
      {(showSummaryTab || showLineupTab || showSquadTab || showInfoTab || hasCompetitionTab || hasH2H || hasNews || hasVideos) ? (
        <div className="-mx-3 sm:-mx-6 lg:mx-0 px-3 sm:px-6 lg:px-0 flex items-center gap-6 sm:gap-8 border-b border-slate-200 overflow-x-auto no-scrollbar">
          {showSummaryTab && (
            <button
              onClick={() => handleTabChange('summary')}
              className={`pb-2.5 sm:pb-3 text-xs sm:text-sm font-bold uppercase tracking-wider transition-all duration-200 border-b-2 shrink-0 cursor-pointer ${
                activeTab === 'summary'
                  ? 'border-blue-600 text-blue-600 font-black'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              Ringkasan
            </button>
          )}

          {showLineupTab && (
            <button
              onClick={() => handleTabChange('lineup')}
              className={`pb-2.5 sm:pb-3 text-xs sm:text-sm font-bold uppercase tracking-wider transition-all duration-200 border-b-2 shrink-0 cursor-pointer ${
                activeTab === 'lineup'
                  ? 'border-blue-600 text-blue-600 font-black'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              Line Up
            </button>
          )}

          {showSquadTab && (
            <button
              onClick={() => handleTabChange('squad')}
              className={`pb-2.5 sm:pb-3 text-xs sm:text-sm font-bold uppercase tracking-wider transition-all duration-200 border-b-2 shrink-0 cursor-pointer ${
                activeTab === 'squad'
                  ? 'border-blue-600 text-blue-600 font-black'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              Squad List
            </button>
          )}

          {showInfoTab && (
            <button
              onClick={() => handleTabChange('info')}
              className={`pb-2.5 sm:pb-3 text-xs sm:text-sm font-bold uppercase tracking-wider transition-all duration-200 border-b-2 shrink-0 cursor-pointer ${
                activeTab === 'info'
                  ? 'border-blue-600 text-blue-600 font-black'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              Informasi
            </button>
          )}

          {hasCompetitionTab && competitionTabData && (
            <button
              onClick={() => handleTabChange('competition')}
              className={`pb-2.5 sm:pb-3 text-xs sm:text-sm font-bold uppercase tracking-wider transition-all duration-200 border-b-2 shrink-0 cursor-pointer ${
                activeTab === 'competition'
                  ? 'border-blue-600 text-blue-600 font-black'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              {competitionTabData.mode === 'LEAGUE' ? 'Klasemen' : 'Bagan'}
            </button>
          )}

          {hasH2H && (
            <button
              onClick={() => handleTabChange('h2h')}
              className={`pb-2.5 sm:pb-3 text-xs sm:text-sm font-bold uppercase tracking-wider transition-all duration-200 border-b-2 shrink-0 cursor-pointer ${
                activeTab === 'h2h'
                  ? 'border-blue-600 text-blue-600 font-black'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              H2H
            </button>
          )}

          {hasNews && (
            <button
              onClick={() => handleTabChange('news')}
              className={`pb-2.5 sm:pb-3 text-xs sm:text-sm font-bold uppercase tracking-wider transition-all duration-200 border-b-2 shrink-0 cursor-pointer ${
                activeTab === 'news'
                  ? 'border-blue-600 text-blue-600 font-black'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              Berita
            </button>
          )}

          {hasVideos && (
            <button
              onClick={() => handleTabChange('video')}
              className={`pb-2.5 sm:pb-3 text-xs sm:text-sm font-bold uppercase tracking-wider transition-all duration-200 border-b-2 shrink-0 cursor-pointer ${
                activeTab === 'video'
                  ? 'border-blue-600 text-blue-600 font-black'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              Video
            </button>
          )}
        </div>
      ) : null}

      {/* Fallback jika jadwal dibuat tapi pemain belum di-invite & lineup belum rilis */}
      {!showSummaryTab && !showLineupTab && !showSquadTab && !showInfoTab && !hasCompetitionTab && !hasH2H && !hasNews && !hasVideos && (
        <div className="bg-white p-6 sm:p-8 rounded-2xl sm:rounded-3xl border border-slate-200 text-center space-y-2 py-10 shadow-xs max-w-xl mx-auto">
          <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto text-xl font-bold shadow-xs">
            📋
          </div>
          <h4 className="text-sm sm:text-base font-black uppercase text-slate-900">
            Daftar Skuad Belum Dirilis
          </h4>
          <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
            Jadwal pertandingan sudah dibuat. Daftar skuad dan susunan pemain akan ditampilkan di sini setelah undangan pemain dikirimkan.
          </p>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════ */}
      {/* TAB CONTENT: SUMMARY & TIMELINE (Tanpa Box, Sesuai Home/Away) */}
      {/* ═══════════════════════════════════════════════════ */}
      {showSummaryTab && activeTab === 'summary' && (
        <div className="pt-3 sm:pt-4 space-y-4 animate-fadeIn">
          <ScrollReveal>
            <div className="py-1 sm:py-2">
            {displayTimelineEvents.length === 0 ? (
              <div className="text-center py-8 space-y-2">
                <Shield className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-xs font-semibold text-slate-500">
                  {match.status === 'scheduled' ? 'Pertandingan belum dimulai.' : 'Belum ada event tercatat untuk pertandingan ini.'}
                </p>
              </div>
            ) : (
              <div className="max-w-3xl mx-auto">
                {/* Split Left / Right Timeline (Home di Kiri, Away di Kanan) */}
                <div className="relative space-y-3 sm:space-y-4 py-1">
                  {/* Center Vertical Axis */}
                  <div className="absolute left-1/2 top-0 bottom-0 w-px -translate-x-1/2 bg-slate-200 pointer-events-none" />

                  {displayTimelineEvents.map((event) => {
                    const isSystemEvent =
                      Boolean(event.isSystem) ||
                      ['kickoff_1', 'kickoff_2', 'halftime', 'fulltime'].includes(event.type);
                    const isOpponentEvent = event.type === 'opponent_goal' || event.type === 'opponent_penalty';
                    const isOpponentOwnGoal = event.type === 'opponent_own_goal';

                    // Home = Left, Away = Right
                    // Gol bunuh diri lawan (opponent_own_goal) masuk ke timeline gol TIM SAYA
                    const ourTeamOnRight = !match.isHome;
                    const placeOnRight = isOpponentEvent ? !ourTeamOnRight : ourTeamOnRight;

                    if (isSystemEvent) {
                      return (
                        <div key={event.id} className="relative z-10 flex justify-center py-0.5">
                          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-slate-200 shadow-2xs text-[10px] sm:text-xs font-extrabold uppercase tracking-wider text-blue-600">
                            <span className="font-mono text-slate-500">{event.minute}'</span>
                            <span className="text-slate-300">•</span>
                            {event.type === 'kickoff_1' && (
                              <span className="inline-flex items-center gap-1">
                                <Play className="w-2.5 h-2.5 fill-blue-600" /> Kickoff Babak 1
                              </span>
                            )}
                            {event.type === 'halftime' && <span>Half-Time</span>}
                            {event.type === 'kickoff_2' && (
                              <span className="inline-flex items-center gap-1">
                                <Play className="w-2.5 h-2.5 fill-blue-600" /> Kickoff Babak 2
                              </span>
                            )}
                            {event.type === 'fulltime' && <span>Full-Time</span>}
                          </div>
                        </div>
                      );
                    }

                    const minuteBadge = (
                      <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-white border border-slate-200 text-slate-700 text-[9px] sm:text-[10px] font-mono font-bold flex items-center justify-center shadow-xs shrink-0">
                        {event.minute}'
                      </div>
                    );

                    const cardNode = isOpponentEvent ? (
                      <div
                        className={`bg-slate-50 px-2.5 py-2 sm:px-3.5 sm:py-2.5 rounded-xl border border-slate-200 hover:border-slate-300 transition-colors flex items-center gap-1.5 min-w-0 ${
                          placeOnRight ? 'justify-start' : 'justify-end'
                        }`}
                      >
                        {event.type === 'opponent_penalty' ? (
                          placeOnRight ? (
                            <>
                              <span className="relative inline-flex items-center shrink-0 mx-0.5">
                                <i className="fa-regular fa-futbol text-rose-500 text-xs sm:text-sm" />
                                <span className="absolute -top-1.5 -right-2 w-3 h-3 rounded-full bg-rose-500 text-white font-black text-[7px] flex items-center justify-center leading-none shadow-xs">
                                  P
                                </span>
                              </span>
                              <span className="text-[11px] sm:text-sm font-black uppercase text-slate-900 tracking-wide pl-1">
                                GOL PENALTI
                              </span>
                            </>
                          ) : (
                            <>
                              <span className="text-[11px] sm:text-sm font-black uppercase text-slate-900 tracking-wide pr-1">
                                GOL PENALTI
                              </span>
                              <span className="relative inline-flex items-center shrink-0 mx-0.5">
                                <i className="fa-regular fa-futbol text-rose-500 text-xs sm:text-sm" />
                                <span className="absolute -top-1.5 -right-2 w-3 h-3 rounded-full bg-rose-500 text-white font-black text-[7px] flex items-center justify-center leading-none shadow-xs">
                                  P
                                </span>
                              </span>
                            </>
                          )
                        ) : placeOnRight ? (
                          <>
                            <i className="fa-regular fa-futbol text-rose-500 text-xs sm:text-sm shrink-0" />
                            <span className="text-[11px] sm:text-sm font-black uppercase text-slate-900 tracking-wide">
                              GOL
                            </span>
                          </>
                        ) : (
                          <>
                            <span className="text-[11px] sm:text-sm font-black uppercase text-slate-900 tracking-wide">
                              GOL
                            </span>
                            <i className="fa-regular fa-futbol text-rose-500 text-xs sm:text-sm shrink-0" />
                          </>
                        )}
                      </div>
                    ) : isOpponentOwnGoal ? (
                      <div
                        className={`bg-slate-50 px-2.5 py-2 sm:px-3.5 sm:py-2.5 rounded-xl border border-slate-200 hover:border-slate-300 transition-colors flex items-center gap-1.5 min-w-0 ${
                          placeOnRight ? 'justify-start' : 'justify-end'
                        }`}
                      >
                        {placeOnRight ? (
                          <>
                            <BallIcon size={13} />
                            <span className="text-[10px] sm:text-xs font-black uppercase text-slate-900 tracking-wide leading-tight">
                              GOL BUNUH DIRI LAWAN
                            </span>
                          </>
                        ) : (
                          <>
                            <span className="text-[10px] sm:text-xs font-black uppercase text-slate-900 tracking-wide leading-tight text-right">
                              GOL BUNUH DIRI LAWAN
                            </span>
                            <BallIcon size={13} />
                          </>
                        )}
                      </div>
                    ) : (
                      <div
                        className={`bg-slate-50 px-2.5 py-2 sm:px-3.5 sm:py-3 rounded-xl border border-slate-200 space-y-1 hover:border-slate-300 transition-colors min-w-0 ${
                          placeOnRight ? 'text-left' : 'text-right'
                        }`}
                      >
                        <div className={`flex items-center text-[9px] sm:text-xs font-bold ${placeOnRight ? 'justify-start' : 'justify-end'}`}>
                          <span
                            className={`uppercase text-slate-500 flex items-center gap-1.5 flex-wrap ${
                              placeOnRight ? 'justify-start flex-row-reverse' : 'justify-end'
                            }`}
                          >
                            {event.type === 'goal' && (
                              <>
                                <span>GOL!</span> <BallIcon size={13} />
                              </>
                            )}
                            {event.type === 'own_goal' && (
                              <>
                                <span>GOL BUNUH DIRI!</span> <i className="fa-regular fa-futbol text-red-500 text-xs sm:text-sm shrink-0" />
                              </>
                            )}
                            {event.type === 'penalty' && (
                              <>
                                <span>GOL PENALTI!</span>
                                <span className="relative inline-flex items-center shrink-0 mx-0.5">
                                  <i className="fa-regular fa-futbol text-amber-500 text-xs" />
                                  <span className="absolute -top-1.5 -right-2 w-3 h-3 rounded-full bg-amber-400 text-slate-950 font-black text-[7px] flex items-center justify-center leading-none shadow-xs">
                                    P
                                  </span>
                                </span>
                              </>
                            )}
                            {event.type === 'yellow_card' && (
                              <>
                                <span>Kartu Kuning</span> <span className="w-2.5 h-3.5 bg-amber-400 rounded-[1px] inline-block shrink-0 shadow-xs border border-amber-300/40" />
                              </>
                            )}
                            {event.type === 'second_yellow' && (
                              <>
                                <span>Kartu Kuning 2x (Merah)</span>
                                <span className="relative inline-flex items-center shrink-0 align-middle mx-0.5" title="Kartu Kuning 2x (Kartu Merah)">
                                  <span className="w-2.5 h-3.5 bg-amber-500 rounded-[1px] border border-amber-600/50 shadow-xs" style={{ transform: 'translate(-2px, -1px)' }} />
                                  <span className="w-2.5 h-3.5 bg-red-600 rounded-[1px] border border-red-400/40 shadow-xs absolute top-0 left-0" />
                                </span>
                              </>
                            )}
                            {event.type === 'red_card' && (
                              <>
                                <span>Kartu Merah</span> <span className="w-2.5 h-3.5 bg-red-600 rounded-[1px] inline-block shrink-0 shadow-xs border border-red-400/40" />
                              </>
                            )}
                            {event.type === 'sub' && (
                              <>
                                <span>Pergantian Pemain</span> <i className="fa-solid fa-right-left text-blue-600 shrink-0" />
                              </>
                            )}
                            {event.type === 'gk_sub' && (
                              <>
                                <span>Pergantian Kiper</span>
                                <img
                                  src="/gk_gloves.png"
                                  alt="Kiper"
                                  className="w-3.5 h-3.5 object-contain shrink-0"
                                />
                              </>
                            )}
                          </span>
                        </div>

                        {event.type === 'sub' || event.type === 'gk_sub' ? (
                          <div
                            className={`text-[11px] sm:text-sm font-bold text-slate-900 flex items-center gap-1 sm:gap-1.5 flex-wrap leading-tight ${
                              placeOnRight ? 'justify-start' : 'justify-end'
                            }`}
                          >
                            <span className="text-emerald-600 font-bold">{event.player?.name}</span>
                            <i className="fa-solid fa-right-left text-blue-600 text-[9px] sm:text-[10px]" />
                            {event.assistPlayer ? (
                              <span className="text-rose-600 font-bold">{event.assistPlayer.name}</span>
                            ) : null}
                          </div>
                        ) : (
                          <div className="text-[11px] sm:text-sm font-bold text-slate-900 break-words leading-tight">
                            {event.player?.name || 'Tidak Diketahui'}
                          </div>
                        )}

                        {event.type !== 'sub' &&
                          event.type !== 'gk_sub' &&
                          (event.assistPlayer || event.assistPlayerId === 'unknown-player') && (
                            <div
                              className={`text-[9px] sm:text-xs text-slate-500 font-medium flex items-center gap-1 flex-wrap ${
                                placeOnRight ? 'justify-start' : 'justify-end'
                              }`}
                            >
                              <span className="w-3.5 h-3.5 rounded-full bg-amber-100 border border-amber-300 text-amber-700 font-mono font-black text-[8px] sm:text-[9px] inline-flex items-center justify-center shrink-0">
                                A
                              </span>
                              <span>Assist:</span>
                              <span className="font-semibold text-slate-700">
                                {event.assistPlayer?.name || 'Tidak Diketahui'}
                              </span>
                            </div>
                          )}

                        {event.description && (
                          <div className="text-[9px] sm:text-xs text-slate-500 italic pt-1 border-t border-slate-200 mt-1">
                            "{event.description}"
                          </div>
                        )}
                      </div>
                    );

                    return (
                      <div
                        key={event.id}
                        className="relative z-10 grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4"
                      >
                        {placeOnRight ? <div /> : cardNode}
                        {minuteBadge}
                        {placeOnRight ? cardNode : <div />}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            </div>
          </ScrollReveal>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════ */}
      {/* TAB CONTENT: LINEUP & TACTICAL PITCH                */}
      {/* ═══════════════════════════════════════════════════ */}
      {showLineupTab && activeTab === 'lineup' && (
        <div className="space-y-1.5 sm:space-y-2 lg:space-y-4 lg:pt-4 animate-fadeIn">
          {/* Tactical Pitch 2D (Tanpa Box Putih Luar) */}
          <TacticalPitch
            matchId={match.id}
            matchDate={match.matchDate}
            matchStatus={match.status}
            lineups={match.lineups}
            formation={match.formation}
            events={pitchEvents}
            season={match.seasonName}
            attendances={match.attendances}
            opponentName={match.opponentName}
            competition={match.competition}
            stage={match.stage || undefined}
            venue={match.venue}
            isHome={match.isHome}
            teamName={teamName}
          />

          {/* Lineup Detail Grid (Starting XI + Substitutes — Edge-to-Edge, Judul Pakai Latar, Daftar Pemain Tanpa Latar) */}
          <div className={`grid grid-cols-1 ${bench.length > 0 ? 'lg:grid-cols-2' : 'max-w-3xl mx-auto'} gap-2 sm:gap-3 lg:gap-6`}>
            {/* Starting XI List */}
            <ScrollReveal className="h-full">
              <div className="-mx-3 sm:-mx-6 lg:mx-0 bg-transparent h-full">
              <div className="flex items-center justify-between bg-white border-y lg:border border-slate-200/80 px-4 sm:px-5 py-3 lg:rounded-xl">
                <div>
                  <h4 className="text-sm sm:text-base font-black uppercase text-slate-900">
                    Starting
                  </h4>
                </div>
                <span className="text-xs font-bold text-slate-500">
                  {starters.length} Pemain
                </span>
              </div>

              {starters.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center bg-transparent">
                  Belum ada Starting XI tercatat.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 bg-transparent px-3 sm:px-5 lg:px-1">
                  {starters.map((item) => {
                    const chronEvts = getPlayerChronologicalEvents(item.player.id);
                    const subEvts = chronEvts.filter((e) => e.type === 'sub_in' || e.type === 'sub_out');
                    const matchEvts = chronEvts.filter((e) => e.type !== 'sub_in' && e.type !== 'sub_out');
                    const isLoan = isPlayerLoanInMatch(item.player, match);
                    const isGuestOnly = Boolean(item.player.isGuest);
                    const Content = (
                      <>
                        {/* Photo Avatar */}
                        <div className="w-8 h-8 rounded-full overflow-hidden border border-slate-200 shrink-0 bg-slate-100">
                          <img
                            src={(item.player.photoUrl && item.player.photoUrl !== '/playertemplate.webp') ? item.player.photoUrl : defaultPlayerTemplate}
                            alt={item.player.name}
                            className="w-full h-full object-cover object-top scale-[1.35] origin-top"
                          />
                        </div>

                        {/* Squad Number — Compact Aligned Column */}
                        <span className="w-5 text-center text-xs font-black text-blue-600 font-mono shrink-0">
                          {item.player.number}
                        </span>

                        {/* Player Name — Tight Left */}
                        <span className="flex-1 text-xs sm:text-sm font-bold text-slate-900 group-hover:text-blue-600 transition-colors truncate flex items-center gap-1.5">
                          <span>{item.player.name}</span>
                          {(item.id === detectedGkLineupId || item.player.id === detectedGkPlayerId || item.player.id === subInGkPlayerId) && (
                            <img
                              src="/gk_gloves.png"
                              alt="Kiper"
                              className="w-5 h-5 sm:w-6 sm:h-6 object-contain inline-block shrink-0 drop-shadow-xs"
                              title="Kiper"
                            />
                          )}
                          {isLoan && <span className="text-[9px] px-1 py-0.2 rounded bg-amber-100 text-amber-700 border border-amber-300">Loan</span>}
                          {subEvts.map((sub) => (
                            <i
                              key={sub.id}
                              className={`fa-solid fa-right-left text-[9px] shrink-0 ${
                                sub.type === 'sub_in' ? 'text-emerald-500' : 'text-red-500'
                              }`}
                              title={sub.type === 'sub_in' ? 'Masuk sebagai Pengganti' : 'Digantikan (Keluar)'}
                            />
                          ))}
                        </span>

                        {/* Match Event Badges — Chronological Order */}
                        <div className="flex items-center gap-1 shrink-0 ml-auto">
                          {matchEvts.map((e) => (
                            <span key={e.id} className="inline-flex items-center justify-center">
                              {e.type === 'goal' && <BallIcon size={11} />}
                              {e.type === 'own_goal' && <i className="fa-regular fa-futbol text-red-500 text-[10px] shrink-0" title="Gol Bunuh Diri" />}
                              {e.type === 'penalty' && (
                                <span className="relative inline-flex items-center shrink-0 mr-1" title="Gol Penalti">
                                  <i className="fa-regular fa-futbol text-amber-500 text-[10px]" />
                                  <span className="absolute -top-1 -right-1.5 w-2.5 h-2.5 rounded-full bg-amber-400 text-slate-950 font-black text-[6px] flex items-center justify-center leading-none shadow-xs">
                                    P
                                  </span>
                                </span>
                              )}
                              {e.type === 'assist' && (
                                <span className="text-amber-600 font-black text-[10px] leading-none shrink-0" title="Assist">
                                  A
                                </span>
                              )}
                              {e.type === 'yellow_card' && (
                                <span className="w-2 h-3 bg-amber-400 rounded-[1px] inline-block shrink-0 shadow-xs border border-amber-400" title="Kartu Kuning" />
                              )}
                              {e.type === 'second_yellow' && (
                                <span className="relative inline-flex items-center shrink-0 align-middle ml-0.5" title="Kartu Kuning 2x (Kartu Merah)">
                                  <span className="w-2 h-3 bg-amber-500 rounded-[1px] border border-amber-600/50 shadow-xs" style={{ transform: 'translate(-1.5px, -0.5px)' }} />
                                  <span className="w-2 h-3 bg-red-600 rounded-[1px] border border-red-400/40 shadow-xs absolute top-0 left-0" />
                                </span>
                              )}
                              {e.type === 'red_card' && (
                                <span className="w-2 h-3 bg-red-600 rounded-[1px] inline-block shrink-0 shadow-xs border border-red-500" title="Kartu Merah" />
                              )}
                            </span>
                          ))}
                        </div>
                      </>
                    );

                    return isGuestOnly ? (
                      <div key={item.id} className="flex items-center gap-2 py-2 px-1.5 text-slate-800 select-none">
                        {Content}
                      </div>
                    ) : (
                      <Link
                        key={item.id}
                        href={`/players/${item.player.slug}`}
                        className="flex items-center gap-2 py-2 hover:bg-slate-50 px-1.5 transition-colors group"
                      >
                        {Content}
                      </Link>
                    );
                  })}
                </div>
              )}
              </div>
            </ScrollReveal>

            {/* Bench / Substitutes List - ONLY SHOW IF BENCH HAS PLAYERS */}
            {bench.length > 0 && (
              <ScrollReveal className="h-full" delay={80}>
                <div className="-mx-3 sm:-mx-6 lg:mx-0 bg-transparent h-full">
                <div className="flex items-center justify-between bg-white border-y lg:border border-slate-200/80 px-4 sm:px-5 py-3 lg:rounded-xl">
                  <div>
                    <h4 className="text-sm sm:text-base font-black uppercase text-slate-900">
                      Substitution
                    </h4>
                  </div>
                  <span className="text-xs font-bold text-slate-500">
                    {bench.length} Pemain
                  </span>
                </div>

                <div className="divide-y divide-slate-100 border-b border-slate-100 bg-transparent px-3 sm:px-5 lg:px-1">
                  {bench.map((item) => {
                    const chronEvts = getPlayerChronologicalEvents(item.player.id);
                    const subEvts = chronEvts.filter((e) => e.type === 'sub_in' || e.type === 'sub_out');
                    const matchEvts = chronEvts.filter((e) => e.type !== 'sub_in' && e.type !== 'sub_out');
                    const isLoan = isPlayerLoanInMatch(item.player, match);
                    const isGuestOnly = Boolean(item.player.isGuest);
                    const Content = (
                      <>
                        {/* Photo Avatar */}
                        <div className="w-8 h-8 rounded-full overflow-hidden border border-slate-200 shrink-0 bg-slate-100">
                          <img
                            src={(item.player.photoUrl && item.player.photoUrl !== '/playertemplate.webp') ? item.player.photoUrl : defaultPlayerTemplate}
                            alt={item.player.name}
                            className="w-full h-full object-cover object-top scale-[1.35] origin-top opacity-90 group-hover:opacity-100"
                          />
                        </div>

                        {/* Squad Number — Compact Aligned Column */}
                        <span className="w-5 text-center text-xs font-black text-slate-500 font-mono shrink-0">
                          {item.player.number}
                        </span>

                        {/* Player Name — Tight Left */}
                        <span className="flex-1 text-xs sm:text-sm font-bold text-slate-900 group-hover:text-blue-600 transition-colors truncate flex items-center gap-1.5">
                          <span>{item.player.name}</span>
                          {((item.player?.position || '').trim().toUpperCase() === 'GK' ||
                            (item.player?.position || '').trim().toUpperCase() === 'GOALKEEPER' ||
                            (item.pitchPosition || '').trim().toUpperCase() === 'GK' ||
                            item.id === detectedGkLineupId ||
                            item.player.id === detectedGkPlayerId ||
                            item.player.id === subInGkPlayerId) && (
                            <img
                              src="/gk_gloves.png"
                              alt="Kiper"
                              className="w-5 h-5 sm:w-6 sm:h-6 object-contain inline-block shrink-0 drop-shadow-xs"
                              title="Kiper"
                            />
                          )}
                          {isLoan && <span className="text-[9px] px-1 py-0.2 rounded bg-amber-100 text-amber-700 border border-amber-300">Loan</span>}
                          {subEvts.map((sub) => (
                            <i
                              key={sub.id}
                              className={`fa-solid fa-right-left text-[9px] shrink-0 ${
                                sub.type === 'sub_in' ? 'text-emerald-500' : 'text-red-500'
                              }`}
                              title={sub.type === 'sub_in' ? 'Masuk sebagai Pengganti' : 'Digantikan (Keluar)'}
                            />
                          ))}
                        </span>

                        {/* Match Event Badges — Smaller Icons */}
                        <div className="flex items-center gap-1 shrink-0 ml-auto">
                          {matchEvts.map((e) => (
                            <span key={e.id} className="inline-flex items-center justify-center">
                              {e.type === 'goal' && <BallIcon size={11} />}
                              {e.type === 'own_goal' && <i className="fa-regular fa-futbol text-red-500 text-[10px] shrink-0" title="Gol Bunuh Diri" />}
                              {e.type === 'penalty' && (
                                <span className="relative inline-flex items-center shrink-0 mr-1" title="Gol Penalti">
                                  <i className="fa-regular fa-futbol text-amber-500 text-[10px]" />
                                  <span className="absolute -top-1 -right-1.5 w-2.5 h-2.5 rounded-full bg-amber-400 text-slate-950 font-black text-[6px] flex items-center justify-center leading-none shadow-xs">
                                    P
                                  </span>
                                </span>
                              )}
                              {e.type === 'assist' && (
                                <span className="text-amber-600 font-black text-[10px] leading-none shrink-0" title="Assist">
                                  A
                                </span>
                              )}
                              {e.type === 'yellow_card' && (
                                <span className="w-2 h-3 bg-amber-400 rounded-[1px] inline-block shrink-0 shadow-xs border border-amber-400" title="Kartu Kuning" />
                              )}
                              {e.type === 'second_yellow' && (
                                <span className="relative inline-flex items-center shrink-0 align-middle ml-0.5" title="Kartu Kuning 2x (Kartu Merah)">
                                  <span className="w-2 h-3 bg-amber-500 rounded-[1px] border border-amber-600/50 shadow-xs" style={{ transform: 'translate(-1.5px, -0.5px)' }} />
                                  <span className="w-2 h-3 bg-red-600 rounded-[1px] border border-red-400/40 shadow-xs absolute top-0 left-0" />
                                </span>
                              )}
                              {e.type === 'red_card' && (
                                <span className="w-2 h-3 bg-red-600 rounded-[1px] inline-block shrink-0 shadow-xs border border-red-500" title="Kartu Merah" />
                              )}
                            </span>
                          ))}
                        </div>
                      </>
                    );

                    return isGuestOnly ? (
                      <div key={item.id} className="flex items-center gap-2 py-2 px-1.5 text-slate-800 select-none">
                        {Content}
                      </div>
                    ) : (
                      <Link
                        key={item.id}
                        href={`/players/${item.player.slug}`}
                        className="flex items-center gap-2 py-2 hover:bg-slate-50 px-1.5 transition-colors group"
                      >
                        {Content}
                      </Link>
                    );
                  })}
                </div>
                </div>
              </ScrollReveal>
            )}
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════ */}
      {/* TAB CONTENT: SQUAD LIST (Edge-to-Edge seperti Starting) */}
      {/* ═══════════════════════════════════════════════════ */}
      {showSquadTab && activeTab === 'squad' && (
        <div className="lg:pt-4 max-w-3xl mx-auto animate-fadeIn">
          {/* Squad List (Identik dengan Starting — Edge-to-Edge, Judul Pakai Latar, Daftar Pemain Tanpa Latar) */}
          <ScrollReveal>
            <div className="-mx-3 sm:-mx-6 lg:mx-0 bg-transparent">
              <div className="flex items-center justify-between bg-white border-b lg:border border-slate-200/80 px-4 sm:px-5 py-3 lg:rounded-xl">
                <div>
                  <h4 className="text-sm sm:text-base font-black uppercase text-slate-900">
                    Squad List
                  </h4>
                </div>
                <span className="text-xs font-bold text-slate-500">
                  {squadListItems.length} Pemain
                </span>
              </div>

              {squadListItems.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center bg-transparent">
                  Belum ada pemain yang mengonfirmasi kehadiran.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 border-b border-slate-100 bg-transparent px-3 sm:px-5 lg:px-1">
                  {squadListItems.map((item) => {
                    const p = item.player!;
                    const isLoan = isPlayerLoanInMatch(p, match, item.playerType);
                    const isGuestOnly = Boolean(p.isGuest);
                    const Content = (
                      <>
                        {/* Photo Avatar */}
                        <div className="w-8 h-8 rounded-full overflow-hidden border border-slate-200 shrink-0 bg-slate-100">
                          <img
                            src={(p.photoUrl && p.photoUrl !== '/playertemplate.webp') ? p.photoUrl : defaultPlayerTemplate}
                            alt={p.name}
                            className="w-full h-full object-cover object-top scale-[1.35] origin-top"
                          />
                        </div>

                        {/* Squad Number — Compact Aligned Column */}
                        <span className="w-5 text-center text-xs font-black text-blue-600 font-mono shrink-0">
                          {p.number}
                        </span>

                        {/* Player Name — Tight Left */}
                        <span className="flex-1 text-xs sm:text-sm font-bold text-slate-900 group-hover:text-blue-600 transition-colors truncate flex items-center gap-1.5">
                          <span>{p.name}</span>
                          {isLoan && <span className="text-[9px] px-1 py-0.2 rounded bg-amber-100 text-amber-700 border border-amber-300">Loan</span>}
                        </span>

                        {/* Position */}
                        <span className="text-[10px] font-bold text-slate-400 uppercase shrink-0">
                          {p.position}
                        </span>
                      </>
                    );

                    return isGuestOnly ? (
                      <div key={item.id} className="flex items-center gap-2 py-2 px-1.5 text-slate-800 select-none">
                        {Content}
                      </div>
                    ) : (
                      <Link
                        key={item.id}
                        href={`/players/${p.slug}`}
                        className="flex items-center gap-2 py-2 hover:bg-slate-50 px-1.5 transition-colors group"
                      >
                        {Content}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          </ScrollReveal>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════ */}
      {/* TAB CONTENT: KLASEMEN / BAGAN KOMPETISI             */}
      {/* ═══════════════════════════════════════════════════ */}
      {hasCompetitionTab && competitionTabData && activeTab === 'competition' && (
        <div className="lg:pt-4 animate-fadeIn">
          {competitionTabData.mode === 'LEAGUE' ? (
            <div className="-mx-3 sm:-mx-6 lg:mx-0 rounded-none lg:rounded-2xl overflow-hidden border-x-0 border-t-0 border-b lg:border border-slate-200 bg-transparent">
              {competitionTabData.standings.length === 0 ? (
                <div className="py-12 px-4 text-center text-xs sm:text-sm text-slate-500 font-semibold">
                  Belum ada data klasemen untuk liga ini.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="py-2.5 pl-3 pr-1.5 w-8 text-center">#</th>
                        <th className="py-2.5 px-2">Tim</th>
                        <th className="py-2.5 px-1.5 text-center w-8" title="Main">M</th>
                        <th className="py-2.5 px-1.5 text-center w-8" title="Menang">M</th>
                        <th className="py-2.5 px-1.5 text-center w-8" title="Seri">S</th>
                        <th className="py-2.5 px-1.5 text-center w-8" title="Kalah">K</th>
                        <th className="py-2.5 px-1.5 text-center w-10" title="Goal Agregat">GA</th>
                        <th className="py-2.5 pl-1.5 pr-3 text-center w-10" title="Poin">P</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {competitionTabData.standings.map((row) => (
                        <tr
                          key={row.teamKey}
                          className={row.isOurClub ? 'bg-blue-500/10' : 'bg-transparent'}
                        >
                          <td className="py-2.5 pl-3 pr-1.5 text-center font-mono font-black text-[11px] sm:text-xs text-slate-700">
                            {row.rank}
                          </td>
                          <td className="py-2.5 px-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <img
                                src={row.logoUrl || '/defaultteam.webp'}
                                alt={row.teamName}
                                className="w-5 h-5 object-contain shrink-0"
                              />
                              <span
                                className={`text-xs uppercase tracking-wide truncate ${
                                  row.isOurClub
                                    ? 'font-black text-blue-600'
                                    : 'font-bold text-slate-900'
                                }`}
                              >
                                {row.teamName}
                              </span>
                            </div>
                          </td>
                          <td className="py-2.5 px-1.5 text-center font-mono font-semibold text-slate-700">
                            {row.played}
                          </td>
                          <td className="py-2.5 px-1.5 text-center font-mono text-slate-700">
                            {row.won}
                          </td>
                          <td className="py-2.5 px-1.5 text-center font-mono text-slate-700">
                            {row.drawn}
                          </td>
                          <td className="py-2.5 px-1.5 text-center font-mono text-slate-700">
                            {row.lost}
                          </td>
                          <td className="py-2.5 px-1.5 text-center font-mono font-semibold text-slate-700">
                            {row.goalDiff > 0 ? `+${row.goalDiff}` : row.goalDiff}
                          </td>
                          <td className="py-2.5 pl-1.5 pr-3 text-center font-mono font-black text-slate-900">
                            {row.points}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            <div>
              {compBracketRounds.length > 0 && (
                <div className="-mx-3 sm:-mx-6 lg:mx-0 px-3 sm:px-6 lg:px-0 flex items-center gap-4 sm:gap-6 border-b border-slate-200 overflow-x-auto no-scrollbar bg-slate-50/60">
                  <button
                    type="button"
                    onClick={() => setActiveBracketRound('ALL')}
                    className={`py-2.5 text-[11px] sm:text-xs font-bold uppercase tracking-wider border-b-2 transition-colors shrink-0 cursor-pointer ${
                      activeBracketRound === 'ALL'
                        ? 'border-blue-600 text-blue-600 font-black'
                        : 'border-transparent text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    Semua Babak
                  </button>
                  {compBracketRounds.map(([roundName]) => (
                    <button
                      key={roundName}
                      type="button"
                      onClick={() => setActiveBracketRound(roundName)}
                      className={`py-2.5 text-[11px] sm:text-xs font-bold uppercase tracking-wider border-b-2 transition-colors shrink-0 cursor-pointer ${
                        activeBracketRound === roundName
                          ? 'border-blue-600 text-blue-600 font-black'
                          : 'border-transparent text-slate-500 hover:text-slate-900'
                      }`}
                    >
                      {roundName}
                    </button>
                  ))}
                </div>
              )}

              {compBracketRounds.length === 0 ? (
                <div className="py-12 px-4 text-center text-xs sm:text-sm text-slate-500 font-semibold">
                  Belum ada bagan pertandingan untuk turnamen ini.
                </div>
              ) : (
                <div className="pt-4 overflow-x-auto pb-4">
                  <div className={activeBracketRound === 'ALL' ? 'flex items-stretch gap-5 sm:gap-7 min-w-max' : 'space-y-3 max-w-2xl'}>
                    {(activeBracketRound === 'ALL'
                      ? compBracketRounds
                      : compBracketRounds.filter(([rn]) => rn === activeBracketRound)
                    ).map(([roundName, roundMatches], roundIdx, arr) => (
                      <div
                        key={roundName}
                        className={activeBracketRound === 'ALL' ? 'w-[240px] sm:w-[260px] flex flex-col shrink-0' : 'space-y-3'}
                      >
                        <div className="mb-3 px-3 py-1.5 rounded-lg bg-slate-100 border border-slate-200 text-center text-[11px] font-black uppercase tracking-wider text-slate-800">
                          {roundName}
                        </div>
                        <div className={activeBracketRound === 'ALL' ? 'flex-1 flex flex-col justify-around gap-3 relative' : 'grid grid-cols-1 sm:grid-cols-2 gap-3'}>
                          {roundMatches.map((bm) => {
                            const hasScore = bm.status === 'finished' && bm.homeScore !== null && bm.awayScore !== null;
                            const homeWon = hasScore && Number(bm.homeScore) > Number(bm.awayScore);
                            const awayWon = hasScore && Number(bm.awayScore) > Number(bm.homeScore);
                            const isCurrentOpened = bm.isOurMatch && bm.ourMatchId === match.id;
                            const ourLower = (teamName || '').trim().toLowerCase();
                            const isHomeOurs = (bm.isOurMatch && bm.isHomeOurTeam === true) || (ourLower && bm.homeTeamName.trim().toLowerCase() === ourLower);
                            const isAwayOurs = (bm.isOurMatch && bm.isHomeOurTeam === false) || (ourLower && bm.awayTeamName.trim().toLowerCase() === ourLower);
                            const bmD = parseWibDate(bm.matchDate);
                            const bmDateLbl = !isNaN(bmD.getTime())
                              ? bmD.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' })
                              : '';

                            const card = (
                              <div
                                className={`rounded-xl border overflow-hidden transition-colors ${
                                  isCurrentOpened
                                    ? 'border-blue-600 ring-1 ring-blue-500/30 bg-white'
                                    : bm.isOurMatch
                                    ? 'border-blue-400/70 hover:border-blue-500 bg-white'
                                    : 'border-slate-200 bg-white'
                                }`}
                              >
                                <div className="px-3 py-1 bg-slate-50 border-b border-slate-100 flex items-center justify-between text-[9px] font-bold uppercase text-slate-500">
                                  <span>{bmDateLbl || bm.stage}</span>
                                  {bm.status === 'live' ? (
                                    <span className="text-red-600 font-black">LIVE</span>
                                  ) : hasScore ? (
                                    <span className="text-emerald-600 font-black">FT</span>
                                  ) : (
                                    <span>JADWAL</span>
                                  )}
                                </div>
                                <div className="divide-y divide-slate-100">
                                  <div className={`px-3 py-2 flex items-center justify-between gap-2 text-xs ${homeWon ? 'font-black' : 'font-semibold'}`}>
                                    <div className="flex items-center gap-2 min-w-0">
                                      <img src={bm.homeTeamLogo || '/defaultteam.webp'} alt={bm.homeTeamName} className="w-4 h-4 object-contain shrink-0" />
                                      <span className={`uppercase truncate ${isHomeOurs ? 'text-blue-600 font-black' : 'text-slate-900'}`}>
                                        {bm.homeTeamName}
                                      </span>
                                    </div>
                                    <span className={`font-mono text-xs shrink-0 ${homeWon ? 'font-black text-blue-600' : 'font-bold text-slate-500'}`}>
                                      {hasScore ? bm.homeScore : '-'}
                                    </span>
                                  </div>
                                  <div className={`px-3 py-2 flex items-center justify-between gap-2 text-xs ${awayWon ? 'font-black' : 'font-semibold'}`}>
                                    <div className="flex items-center gap-2 min-w-0">
                                      <img src={bm.awayTeamLogo || '/defaultteam.webp'} alt={bm.awayTeamName} className="w-4 h-4 object-contain shrink-0" />
                                      <span className={`uppercase truncate ${isAwayOurs ? 'text-blue-600 font-black' : 'text-slate-900'}`}>
                                        {bm.awayTeamName}
                                      </span>
                                    </div>
                                    <span className={`font-mono text-xs shrink-0 ${awayWon ? 'font-black text-blue-600' : 'font-bold text-slate-500'}`}>
                                      {hasScore ? bm.awayScore : '-'}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            );

                            return (
                              <div key={bm.id} className="relative">
                                {bm.isOurMatch && bm.ourMatchId && !isCurrentOpened ? (
                                  <Link href={`/matches/${bm.ourMatchId}`} className="block cursor-pointer">
                                    {card}
                                  </Link>
                                ) : (
                                  card
                                )}
                                {activeBracketRound === 'ALL' && roundIdx < arr.length - 1 && (
                                  <span
                                    aria-hidden="true"
                                    className="hidden sm:block absolute top-1/2 -right-5 w-5 h-px bg-slate-300"
                                  />
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ═══════════════════════════════════════════════════ */}
      {/* TAB CONTENT: HEAD-TO-HEAD (H2H — Edge-to-Edge)      */}
      {/* ═══════════════════════════════════════════════════ */}
      {hasH2H && activeTab === 'h2h' && (
        <div className="lg:pt-4 space-y-4 sm:space-y-6 animate-fadeIn">
          {/* Table Riwayat Pertandingan — IDENTIK DENGAN RIWAYAT PERTANDINGAN PEMAIN DI PROFIL */}
          <ScrollReveal>
            <div className="-mx-3 sm:-mx-6 lg:mx-0 rounded-none lg:rounded-2xl overflow-hidden shadow-none border-x-0 border-t-0 border-b lg:border border-slate-200 bg-transparent">
            {/* Table Header */}
            <div
              className="grid px-3 sm:px-4 py-2.5 text-[10px] font-bold uppercase tracking-wider items-center gap-2 sm:gap-3 bg-slate-50 border-b border-slate-200 text-slate-500"
              style={{
                gridTemplateColumns: '64px 1fr auto',
              }}
            >
              <span>Tanggal</span>
              <span>Pertandingan</span>
              <span className="text-right pr-1">Skor</span>
            </div>

            {/* Rows */}
            <div className="divide-y divide-slate-100">
              {h2hMatches.map((hMatch, idx) => {
                const isCurrent = Boolean(hMatch.isCurrent || hMatch.id === match.id);
                const matchD = parseWibDate(hMatch.matchDate);
                const dateStr = !isNaN(matchD.getTime())
                  ? matchD.toLocaleDateString('id-ID', { day: '2-digit', month: '2-digit' }).replace('/', '.')
                  : '—';

                const matchComp = (hMatch.competition || 'FRIENDLY').toUpperCase();
                const prevMatch = idx > 0 ? h2hMatches[idx - 1] : null;
                const prevComp = prevMatch ? (prevMatch.competition || 'FRIENDLY').toUpperCase() : null;
                const prevSeason = prevMatch ? (prevMatch.seasonName || '') : '';
                const currentSeason = hMatch.seasonName || '';

                const isNewCompGroup =
                  idx === 0 ||
                  matchComp !== prevComp ||
                  currentSeason !== prevSeason;

                const seasonYear = hMatch.seasonName
                  ? (hMatch.seasonName.match(/\d{4}/)?.[0] || hMatch.seasonName)
                  : (hMatch.matchDate ? new Date(hMatch.matchDate).getFullYear().toString() : '');

                const our = hMatch.isHome ? hMatch.homeScore : hMatch.awayScore;
                const opp = hMatch.isHome ? hMatch.awayScore : hMatch.homeScore;
                const hasScore = our !== null && opp !== null && our !== undefined && opp !== undefined;

                let result: 'M' | 'K' | 'S' | null = null;
                let resultBg = '#94a3b8';
                if (hasScore) {
                  if (our > opp) {
                    result = 'M';
                    resultBg = '#16a34a';
                  } else if (our < opp) {
                    result = 'K';
                    resultBg = '#dc2626';
                  } else {
                    result = 'S';
                    resultBg = '#d97706';
                  }
                }

                const homeName = (hMatch.isHome ? (teamName || 'TEAM') : hMatch.opponentName).toUpperCase();
                const homeLogo = hMatch.isHome ? (teamLogo || '/defaultteam.webp') : (hMatch.opponentLogo || '/defaultteam.webp');
                const awayName = (!hMatch.isHome ? (teamName || 'TEAM') : hMatch.opponentName).toUpperCase();
                const awayLogo = !hMatch.isHome ? (teamLogo || '/defaultteam.webp') : (hMatch.opponentLogo || '/defaultteam.webp');

                const rowContent = (
                  <>
                    {/* Tanggal */}
                    <span className={`text-[11px] sm:text-xs font-bold font-mono ${isCurrent ? 'text-blue-700 font-black' : 'text-slate-600'}`}>
                      {dateStr}
                    </span>

                    {/* Pertandingan */}
                    <div className="flex flex-col gap-0.5 min-w-0 pr-1 sm:pr-2">
                      {/* Tim Atas (Kandang / Home) */}
                      <div className="flex items-center gap-1.5 min-w-0">
                        <img
                          src={homeLogo}
                          alt={homeName}
                          className="w-4 h-4 object-contain shrink-0"
                        />
                        <span className={`text-xs font-bold uppercase tracking-wide truncate flex-1 ${hMatch.isHome ? 'text-blue-600' : 'text-slate-800'}`}>
                          {homeName}
                        </span>
                      </div>

                      {/* Tim Bawah (Tandang / Away) */}
                      <div className="flex items-center gap-1.5 min-w-0">
                        <img
                          src={awayLogo}
                          alt={awayName}
                          className="w-4 h-4 object-contain shrink-0"
                        />
                        <span className={`text-xs font-bold uppercase tracking-wide truncate flex-1 ${!hMatch.isHome ? 'text-blue-600' : 'text-slate-800'}`}>
                          {awayName}
                        </span>
                      </div>
                    </div>

                    {/* Skor & Badge Hasil */}
                    <div className="flex items-center justify-end gap-2 sm:gap-2.5 shrink-0 pl-1">
                      {hasScore && (
                        <div className="flex flex-col text-right justify-center gap-0.5 font-mono font-black text-xs sm:text-sm leading-tight">
                          <span className={hMatch.isHome ? 'text-blue-600' : 'text-slate-900'}>
                            {hMatch.homeScore}
                          </span>
                          <span className={hMatch.isHome ? 'text-slate-900' : 'text-blue-600'}>
                            {hMatch.awayScore}
                          </span>
                        </div>
                      )}

                      {result ? (
                        <span
                          className="w-5 h-5 rounded flex items-center justify-center text-[10px] font-black text-white shrink-0 shadow-2xs"
                          style={{ background: resultBg }}
                        >
                          {result}
                        </span>
                      ) : (
                        <span
                          className="w-5 h-5 rounded flex items-center justify-center text-[10px] font-black text-white shrink-0 shadow-2xs"
                          style={{ background: '#94a3b8' }}
                          title="Belum Dimainkan"
                        >
                          ?
                        </span>
                      )}
                    </div>
                  </>
                );

                return (
                  <React.Fragment key={hMatch.id || idx}>
                    {isNewCompGroup && (
                      <div
                        className={`px-4 py-2 flex items-center justify-between text-[11px] font-black uppercase tracking-wider bg-slate-50 border-b border-slate-200 text-slate-900 ${
                          idx === 0 ? '' : 'border-t border-slate-200'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 sm:gap-2">
                          {(() => {
                            const h2hCompLogo = resolveCompetitionLogo(competitionLogos, {
                              name: hMatch.competition || 'FRIENDLY',
                              season: seasonYear,
                            });
                            return h2hCompLogo ? (
                              <img
                                src={h2hCompLogo}
                                alt={hMatch.competition || 'Kompetisi'}
                                className="w-3.5 h-3.5 sm:w-4 sm:h-4 object-contain shrink-0"
                              />
                            ) : (
                              <Trophy className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-black shrink-0" strokeWidth={2.4} />
                            );
                          })()}
                          <CompetitionLink
                            name={hMatch.competition || 'FRIENDLY'}
                            season={seasonYear}
                            className="text-slate-900 font-black"
                          />
                          {seasonYear && (
                            <span className="text-slate-500 font-mono text-[10px] font-bold">
                              {seasonYear}
                            </span>
                          )}
                        </div>
                      </div>
                    )}

                    {isCurrent ? (
                      <div
                        onClick={() => alert('pertandingan ini telah terbuka')}
                        role="button"
                        tabIndex={0}
                        className="grid px-3 sm:px-4 py-2.5 sm:py-3 items-center cursor-pointer gap-2 sm:gap-3 bg-blue-500/10 hover:bg-blue-500/15 transition-colors border-l-4 border-l-blue-600 select-none"
                        style={{ gridTemplateColumns: '64px 1fr auto' }}
                        title="Klik: pertandingan ini telah terbuka"
                      >
                        {rowContent}
                      </div>
                    ) : (
                      <Link
                        href={`/matches/${hMatch.id}`}
                        className="grid px-3 sm:px-4 py-2.5 sm:py-3 bg-transparent hover:bg-slate-50/40 transition-colors items-center cursor-pointer gap-2 sm:gap-3"
                        style={{ gridTemplateColumns: '64px 1fr auto' }}
                      >
                        {rowContent}
                      </Link>
                    )}
                  </React.Fragment>
                );
              })}
            </div>
            </div>
          </ScrollReveal>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════ */}
      {/* TAB CONTENT: BERITA PERTANDINGAN (Tampilan Daftar)  */}
      {/* ═══════════════════════════════════════════════════ */}
      {hasNews && activeTab === 'news' && (
        <div className="animate-fadeIn">
          <div className="divide-y divide-slate-100 border-b border-slate-100 max-w-3xl">
            {matchArticles.map((article) => (
              <Link
                key={article.id}
                href={`/articles/${article.slug}`}
                className="flex items-center gap-3 sm:gap-4 py-3 hover:bg-slate-50/40 transition-colors group"
              >
                <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-lg overflow-hidden shrink-0 bg-slate-200/50">
                  <img
                    src={getArticleMainThumb(article.thumbnail)}
                    alt={article.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                </div>
                <div className="flex-1 min-w-0 space-y-1 text-left">
                  <h3 className="text-xs sm:text-sm font-bold text-slate-900 group-hover:text-blue-600 transition-colors leading-snug line-clamp-2">
                    {article.title}
                  </h3>
                  <span className="text-[10px] sm:text-xs text-slate-500 font-medium block">
                    {formatWibDate(article.publishedAt, {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}
      {/* ═══════════════════════════════════════════════════ */}
      {/* TAB CONTENT: INFORMASI PERTANDINGAN                 */}
      {/* (Status Perjalanan + Prakiraan Cuaca Resmi BMKG)    */}
      {/* ═══════════════════════════════════════════════════ */}
      {showInfoTab && activeTab === 'info' && (
        <div className="pt-4 sm:pt-5 space-y-4 animate-fadeIn max-w-2xl mx-auto">
          {/* 1. Status Perjalanan Pertandingan (khusus Non-Invite WA bila aktif) */}
          {showStatusJourneySection && (
            <div className="py-3.5 px-2.5 sm:px-4 bg-slate-50/70 rounded-2xl border border-slate-100/90">
              <div className="flex items-start justify-between w-full">
                {journeyItems.map((step, idx) => {
                  const isCompleted = step.completed;
                  const isLast = idx === journeyItems.length - 1;

                  return (
                    <React.Fragment key={idx}>
                      {/* Step item */}
                      <div className="flex flex-col items-center flex-1 min-w-0 text-center">
                        {/* Bulatan di atas nama status */}
                        <div
                          className={`w-6 h-6 sm:w-7 sm:h-7 rounded-full flex items-center justify-center transition-all duration-300 z-10 shrink-0 ${
                            isCompleted
                              ? 'bg-emerald-600 text-white shadow-xs ring-4 ring-emerald-100/80'
                              : 'bg-slate-200 border-2 border-slate-300 text-transparent ring-4 ring-white'
                          }`}
                        >
                          {isCompleted ? (
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                          ) : (
                            <div className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                          )}
                        </div>

                        {/* Nama status di bawah bulatan */}
                        <span
                          className={`text-[9px] sm:text-[11px] font-black uppercase tracking-wider mt-1.5 px-0.5 break-words leading-tight transition-colors duration-200 ${
                            isCompleted ? 'text-emerald-700' : 'text-slate-400'
                          }`}
                        >
                          {step.name}
                        </span>
                      </div>

                      {/* Garis ke samping menuju status berikutnya */}
                      {!isLast && (
                        <div
                          className={`flex-1 -mx-2 sm:-mx-3 mt-3 sm:mt-3.5 h-1 rounded-full transition-colors duration-300 self-start z-0 ${
                            isCompleted ? 'bg-emerald-500' : 'bg-slate-200'
                          }`}
                        />
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            </div>
          )}

          {match.sendWhatsAppInvite === false && match.inviteNotes && (
            <p className="text-xs sm:text-sm text-slate-600 font-medium whitespace-pre-line leading-relaxed px-0.5">
              {match.inviteNotes}
            </p>
          )}

          {/* 2. Prakiraan Cuaca Resmi BMKG (Cuaca, Suhu, Kelembaban) */}
          {weatherForecast && (() => {
            const descLower = (weatherForecast.weatherDesc || '').toLowerCase();
            const WeatherIconComp = descLower.includes('petir') || descLower.includes('kilat')
              ? CloudLightning
              : descLower.includes('hujan ringan') || descLower.includes('gerimis')
                ? CloudDrizzle
                : descLower.includes('hujan')
                  ? CloudRain
                  : descLower.includes('cerah berawan')
                    ? CloudSun
                    : descLower.includes('cerah')
                      ? Sun
                      : Cloud;
            const weatherIconColor = descLower.includes('petir')
              ? 'text-amber-500'
              : descLower.includes('hujan') || descLower.includes('gerimis')
                ? 'text-sky-500'
                : descLower.includes('cerah')
                  ? 'text-amber-400'
                  : 'text-slate-400';

            return (
              <div className="p-4 sm:p-5 bg-slate-50/70 rounded-2xl border border-slate-200/80 space-y-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5 text-[10px] sm:text-xs font-black uppercase tracking-wider text-slate-900">
                      <CloudSun className="w-4 h-4 text-sky-500 shrink-0" />
                      <span>Prakiraan Cuaca Laga</span>
                    </div>
                    <p className="text-[11px] sm:text-xs text-slate-500 font-medium flex items-center gap-1 leading-snug">
                      <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                      <span className="truncate">{weatherForecast.locationLabel}</span>
                    </p>
                  </div>
                  <div className="flex flex-col items-end shrink-0 gap-0.5">
                    <span className="px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-600 text-[9px] font-black uppercase tracking-wider">
                      BMKG
                    </span>
                    {weatherForecast.forecastLocalTime && (
                      <span className="text-[10px] font-mono font-bold text-slate-400">
                        {weatherForecast.forecastLocalTime}
                      </span>
                    )}
                  </div>
                </div>

                {weatherForecast.status === 'available' ? (
                  <div className="grid grid-cols-3 gap-2 sm:gap-3">
                    {/* Cuaca */}
                    <div className="p-2.5 sm:p-3 rounded-xl bg-white border border-slate-200/80 flex flex-col items-center justify-center text-center gap-1">
                      <WeatherIconComp className={`w-5 h-5 sm:w-6 sm:h-6 ${weatherIconColor}`} />
                      <span className="text-[11px] sm:text-xs font-black text-slate-900 leading-tight">
                        {weatherForecast.weatherDesc || '—'}
                      </span>
                      <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                        Cuaca
                      </span>
                    </div>

                    {/* Suhu */}
                    <div className="p-2.5 sm:p-3 rounded-xl bg-white border border-slate-200/80 flex flex-col items-center justify-center text-center gap-1">
                      <Thermometer className="w-5 h-5 sm:w-6 sm:h-6 text-rose-500" />
                      <span className="text-base sm:text-lg font-black font-mono text-slate-900 leading-none">
                        {weatherForecast.temperatureC !== null && weatherForecast.temperatureC !== undefined
                          ? `${weatherForecast.temperatureC}°C`
                          : '—'}
                      </span>
                      <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                        Suhu
                      </span>
                    </div>

                    {/* Kelembaban */}
                    <div className="p-2.5 sm:p-3 rounded-xl bg-white border border-slate-200/80 flex flex-col items-center justify-center text-center gap-1">
                      <Droplets className="w-5 h-5 sm:w-6 sm:h-6 text-blue-500" />
                      <span className="text-base sm:text-lg font-black font-mono text-slate-900 leading-none">
                        {weatherForecast.humidityPct !== null && weatherForecast.humidityPct !== undefined
                          ? `${weatherForecast.humidityPct}%`
                          : '—'}
                      </span>
                      <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                        Kelembaban
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="p-3 rounded-xl bg-white/80 border border-slate-200/70 text-[11px] sm:text-xs text-slate-500 font-medium leading-relaxed text-center">
                    {weatherForecast.message || 'Prakiraan cuaca BMKG belum tersedia untuk waktu pertandingan ini.'}
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {/* ═══════════════════════════════════════════════════ */}
      {/* TAB CONTENT: VIDEO PERTANDINGAN (Tampilan Daftar)   */}
      {/* ═══════════════════════════════════════════════════ */}
      {hasVideos && activeTab === 'video' && (
        <div className="animate-fadeIn">
          <div className="divide-y divide-slate-100 border-b border-slate-100 max-w-3xl">
            {matchVideos.map((video) => (
              <a
                key={video.id}
                href={video.youtubeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-3 sm:gap-4 py-3 hover:bg-slate-50/40 transition-colors group"
              >
                <div className="relative w-20 h-20 sm:w-24 sm:h-24 rounded-lg overflow-hidden shrink-0 bg-slate-900">
                  <img
                    src={getYoutubeThumbnailUrl(video.youtubeUrl, video.youtubeId)}
                    alt={video.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  <div className="absolute inset-0 bg-black/25 flex items-center justify-center">
                    <span className="w-7 h-7 rounded-full bg-red-600/90 text-white flex items-center justify-center shadow">
                      <Play className="w-3.5 h-3.5 fill-white ml-0.5" />
                    </span>
                  </div>
                </div>
                <div className="flex-1 min-w-0 space-y-1 text-left">
                  <h3 className="text-xs sm:text-sm font-bold text-slate-900 group-hover:text-blue-600 transition-colors leading-snug line-clamp-2">
                    {video.title}
                  </h3>
                  <span className="text-[10px] sm:text-xs text-slate-500 font-medium block">
                    {formatWibDate(video.publishedAt, {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </span>
                </div>
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
