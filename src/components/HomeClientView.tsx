'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Calendar, ArrowRight, Clock, Flame, Sparkles, Shield, Users,
  Trophy, Award, Activity, MapPin, CheckCircle2, UserCheck, Star, ChevronDown, ExternalLink,
  TrendingUp, Minus, XCircle, ShieldAlert
} from 'lucide-react';
import MatchTimer from '@/components/MatchTimer';
import LiveScoreDisplay from '@/components/LiveScoreDisplay';
import VenueLink from '@/components/VenueLink';
import CompetitionLink from '@/components/CompetitionLink';
import { resolveCompetitionLogo } from '@/lib/competitionHubUtils';
import { formatWibDate, formatWibTime } from '@/lib/date';
import { getMainThumbnail } from '@/lib/articles';
import CommunityRegistrationModal from '@/components/CommunityRegistrationModal';
import CommunityLoginModal from '@/components/CommunityLoginModal';
import { useClubMode } from '@/context/ClubModeContext';
import { useSystemSetting } from '@/context/SystemSettingContext';
import { getClientPublicSeason, setClientPublicSeason } from '@/lib/publicSeason';
import { resolvePlayerForSeason } from '@/lib/seasonPlayer';
import ScrollReveal from '@/components/ScrollReveal';

const normalizePos = (pos: string) => {
  const p = pos?.toUpperCase();
  if (p === 'GK' || p === 'GOALKEEPER') return 'GOALKEEPER';
  if (p === 'DF' || p === 'DEFENDER') return 'DEFENDER';
  if (p === 'MF' || p === 'MIDFIELDER') return 'MIDFIELDER';
  if (p === 'FW' || p === 'FORWARD') return 'FORWARD';
  return p || 'FORWARD';
};

function formatBoxDisplayName(fullName: string): string {
  if (!fullName) return '';
  const parts = fullName.trim().split(/\s+/);
  if (parts.length <= 1) return fullName;
  if (fullName.length <= 18) return fullName;
  if (parts.length >= 2) {
    const firstTwo = `${parts[0]} ${parts[1]}`;
    if (firstTwo.length <= 18) return firstTwo;
  }
  return parts[0];
}

interface HomeClientViewProps {
  mainSquadData: {
    nextMatch: any;
    featuredStatus: string;
    finishedMatches: any[];
    winRate: number;
    totalFinished: number;
    wins: number;
    draws: number;
    losses: number;
    totalGoals: number;
    concededGoals: number;
    featuredPlayers: any[];
    articles: any[];
    seasons?: any[];
    allMatches?: any[];
    allPlayers?: any[];
    defaultSelectedSeason?: string;
    venueMaps?: Record<string, string>;
    competitionLogos?: Record<string, string>;
  };
  communityData: {
    nextFunMatch: any;
    recentFunMatches: any[];
    communityMembers: any[];
    totalMembers: number;
    totalFunMatches: number;
    totalCommunityGoals: number;
    topScorerName: string;
    topScorerGoals: number;
  };
  heroPosters?: any[];
  systemSetting?: any;
}

export default function HomeClientView({ mainSquadData, communityData, heroPosters, systemSetting }: HomeClientViewProps) {
  const { clubMode, setClubMode } = useClubMode();
  const {
    teamName: liveTeamName,
    teamLogo: liveTeamLogo,
    isCommunityEnabled: liveCommunityEnabled,
    playerCardBg: livePlayerCardBg,
    matchCardBg: liveMatchCardBg,
    teamStatsBg: liveTeamStatsBg,
    showHeroOverlay: liveShowHeroOverlay,
    heroTagline: liveHeroTagline,
    heroSubtitle: liveHeroSubtitle,
    heroCtaText: liveHeroCtaText,
    clubType: liveClubType,
    playerDefaultPhoto: livePlayerDefaultPhoto,
  } = useSystemSetting();

  const currentTeamName = liveTeamName || systemSetting?.teamName || 'TEAM';
  const currentTeamLogo = liveTeamLogo || systemSetting?.teamLogo || '/defaultteam.webp';
  const playerCardBg = livePlayerCardBg || systemSetting?.playerCardBg || '/bgprofil2.webp';
  const matchCardBg = liveMatchCardBg || systemSetting?.matchCardBg || '/stadium.webp';
  const teamStatsBg = liveTeamStatsBg || systemSetting?.teamStatsBg || '';
  const clubType = liveClubType || systemSetting?.clubType || 'SOCCER CLUB';
  const playerDefaultPhoto = livePlayerDefaultPhoto || systemSetting?.playerDefaultPhoto || '/playertemplate.webp';
  const isCommunityEnabled = liveCommunityEnabled !== undefined
    ? liveCommunityEnabled
    : (systemSetting?.isCommunityEnabled !== undefined ? Boolean(systemSetting.isCommunityEnabled) : true);
  const showHeroOverlay = liveShowHeroOverlay !== undefined
    ? liveShowHeroOverlay
    : (systemSetting?.showHeroOverlay !== undefined ? Boolean(systemSetting.showHeroOverlay) : false);
  const heroTagline = liveHeroTagline || systemSetting?.heroTagline || clubType || 'SOCCER CLUB';
  const heroSubtitle = liveHeroSubtitle || systemSetting?.heroSubtitle || 'Lebih dari sekadar sepak bola.';
  const heroCtaText = liveHeroCtaText || systemSetting?.heroCtaText || 'LIHAT TIM';

  React.useEffect(() => {
    if (!isCommunityEnabled && clubMode === 'community') {
      setClubMode('main');
    }
  }, [isCommunityEnabled, clubMode, setClubMode]);
  const [showRegModal, setShowRegModal] = useState(false);
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const seasons = mainSquadData.seasons && mainSquadData.seasons.length > 0
    ? mainSquadData.seasons
    : [{ id: '2026', name: '2026', year: 2026, isCurrent: true }];
  const allMatches = mainSquadData.allMatches || [];
  const allPlayers = mainSquadData.allPlayers || mainSquadData.featuredPlayers || [];
  const venueMaps = mainSquadData.venueMaps || {};
  const getVenueMapsUrl = (venue?: string | null) => {
    const key = (venue || '').trim().toLowerCase();
    return key ? venueMaps[key] || null : null;
  };

  // Beranda WAJIB selalu tampil musim utama (isCurrent)
  const defaultActiveSeason =
    seasons.find((s: any) => Boolean(s.isCurrent))?.name ||
    seasons[0]?.name ||
    '2026';

  const selectedSeason = defaultActiveSeason;

  // Live Posters state with real-time sync
  const [livePosters, setLivePosters] = useState<any[]>(heroPosters || []);

  React.useEffect(() => {
    if (heroPosters && heroPosters.length > 0) {
      setLivePosters(heroPosters);
    }
  }, [heroPosters]);

  React.useEffect(() => {
    const fetchLivePosters = async () => {
      try {
        const res = await fetch('/api/admin/posters', { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (data.posters && Array.isArray(data.posters)) {
            const active = data.posters.filter((p: any) => p.isActive && p.imageUrl);
            if (active.length > 0) {
              setLivePosters(active);
            }
          }
        }
      } catch (err) {
        console.warn('Failed to fetch live posters:', err);
      }
    };

    fetchLivePosters();
    window.addEventListener('posters_updated', fetchLivePosters);
    window.addEventListener('system_settings_updated', fetchLivePosters);
    return () => {
      window.removeEventListener('posters_updated', fetchLivePosters);
      window.removeEventListener('system_settings_updated', fetchLivePosters);
    };
  }, []);

  // Active Hero Posters with automatic rotation
  const activePosters = React.useMemo(() => {
    if (livePosters && livePosters.length > 0) {
      return livePosters;
    }
    return [{ id: 'default', imageUrl: '/NYCOMP.webp' }];
  }, [livePosters]);

  const [currentPosterIndex, setCurrentPosterIndex] = useState(0);
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const touchStartX = React.useRef(0);
  const touchStartY = React.useRef(0);
  const isSwiping = React.useRef(false);
  const hasSwiped = React.useRef(false);

  React.useEffect(() => {
    if (activePosters.length <= 1) return;
    const intervalSec = Math.max(3, Math.min(10, Number(systemSetting?.posterInterval) || 5));
    const interval = setInterval(() => {
      setCurrentPosterIndex((prev) => (prev + 1) % activePosters.length);
    }, intervalSec * 1000);
    return () => clearInterval(interval);
  }, [activePosters.length, systemSetting?.posterInterval, currentPosterIndex]);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (activePosters.length <= 1) return;
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
    isSwiping.current = true;
    hasSwiped.current = false;
    setIsDragging(true);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!isSwiping.current || activePosters.length <= 1) return;
    const currentX = e.touches[0].clientX;
    const currentY = e.touches[0].clientY;
    const deltaX = currentX - touchStartX.current;
    const deltaY = currentY - touchStartY.current;

    // Track horizontal swipe if horizontal movement is greater than vertical
    if (Math.abs(deltaX) > Math.abs(deltaY)) {
      if (Math.abs(deltaX) > 8) {
        hasSwiped.current = true;
      }
      setDragOffset(deltaX);
    }
  };

  const handleTouchEnd = () => {
    if (!isSwiping.current) return;
    isSwiping.current = false;
    setIsDragging(false);

    const threshold = 40;
    if (dragOffset < -threshold) {
      // Swiped left -> next poster
      setCurrentPosterIndex((prev) => (prev + 1) % activePosters.length);
    } else if (dragOffset > threshold) {
      // Swiped right -> previous poster
      setCurrentPosterIndex((prev) => (prev - 1 + activePosters.length) % activePosters.length);
    }
    setDragOffset(0);

    setTimeout(() => {
      hasSwiped.current = false;
    }, 100);
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (activePosters.length <= 1) return;
    touchStartX.current = e.clientX;
    touchStartY.current = e.clientY;
    isSwiping.current = true;
    hasSwiped.current = false;
    setIsDragging(true);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isSwiping.current || activePosters.length <= 1) return;
    const deltaX = e.clientX - touchStartX.current;
    if (Math.abs(deltaX) > 8) {
      hasSwiped.current = true;
    }
    setDragOffset(deltaX);
  };

  const handleMouseUp = () => {
    handleTouchEnd();
  };

  const handleMouseLeave = () => {
    if (isSwiping.current) {
      handleTouchEnd();
    }
  };

  const handlePosterClick = (poster: any) => {
    if (hasSwiped.current || Math.abs(dragOffset) > 8) return;
    const rawLink = poster?.linkUrl?.trim();
    if (!rawLink) return;
    const isExternal = rawLink.startsWith('http://') || rawLink.startsWith('https://');
    if (isExternal) {
      window.open(rawLink, '_blank', 'noopener,noreferrer');
    } else {
      window.location.href = rawLink;
    }
  };

  const getSlideStyle = (idx: number) => {
    if (activePosters.length <= 1) {
      return { transform: 'translateX(0%)' };
    }
    const total = activePosters.length;
    let diff = idx - currentPosterIndex;
    if (total > 2) {
      while (diff < -Math.floor(total / 2)) diff += total;
      while (diff > Math.floor((total - 1) / 2)) diff -= total;
    }
    const isCurrent = idx === currentPosterIndex;
    return {
      transform: `translateX(calc(${diff * 100}% + ${dragOffset}px))`,
      transition: isDragging ? 'none' : 'transform 450ms cubic-bezier(0.25, 1, 0.5, 1)',
      zIndex: isCurrent ? 10 : 5,
    };
  };

  // Beranda tidak mengikuti cookie musim halaman lain; selalu terkunci pada musim utama

  // Dynamic calculations for selectedSeason
  const seasonMatches = allMatches.filter((m: any) => (m.seasonName || '2026') === selectedSeason);

  const liveMatch = seasonMatches.find((m: any) => m.computedStatus === 'live');
  const upcomingMatch = seasonMatches
    .filter((m: any) => m.computedStatus === 'scheduled')
    .sort((a: any, b: any) => new Date(a.matchDate).getTime() - new Date(b.matchDate).getTime())[0];
  const lastFinishedMatch = seasonMatches
    .filter((m: any) => m.computedStatus === 'finished' || m.computedStatus === 'score_pending')
    .sort((a: any, b: any) => new Date(b.matchDate).getTime() - new Date(a.matchDate).getTime())[0];

  // Hanya tampilkan LIVE atau UPCOMING di beranda; jika tidak ada jadwal mendatang, sembunyikan (jangan tampilkan LASTEST)
  const currentNextMatch = liveMatch || upcomingMatch || null;
  const currentFeaturedStatus = currentNextMatch ? (currentNextMatch.computedStatus || 'scheduled') : 'scheduled';

  const currentFinishedMatches = seasonMatches
    .filter((m: any) => m.computedStatus === 'finished')
    .sort((a: any, b: any) => new Date(b.matchDate).getTime() - new Date(a.matchDate).getTime());

  // 3 Pertandingan Terakhir: prioritaskan laga musim aktif, jika kurang dari 3 gabungkan dengan riwayat laga sebelumnya
  const allFinishedMatches = allMatches
    .filter((m: any) => m.computedStatus === 'finished')
    .sort((a: any, b: any) => new Date(b.matchDate).getTime() - new Date(a.matchDate).getTime());

  const last3Matches = (() => {
    if (currentFinishedMatches.length >= 3) {
      return currentFinishedMatches.slice(0, 3);
    }
    const currentIds = new Set(currentFinishedMatches.map((m: any) => m.id));
    const previousFinished = allFinishedMatches.filter((m: any) => !currentIds.has(m.id));
    return [...currentFinishedMatches, ...previousFinished].slice(0, 3);
  })();

  let currentWins = 0;
  let currentDraws = 0;
  let currentLosses = 0;
  let currentTotalGoals = 0;
  let currentConcededGoals = 0;

  currentFinishedMatches.forEach((m: any) => {
    const marinersScore = m.isHome ? m.homeScore : m.awayScore;
    const opponentScore = m.isHome ? m.awayScore : m.homeScore;
    if (marinersScore !== null && opponentScore !== null) {
      currentTotalGoals += marinersScore;
      currentConcededGoals += opponentScore;
      if (marinersScore > opponentScore) currentWins++;
      else if (marinersScore === opponentScore) currentDraws++;
      else currentLosses++;
    }
  });

  const currentTotalFinished = currentFinishedMatches.length;
  const currentWinRate = currentTotalFinished > 0 ? Math.round((currentWins / currentTotalFinished) * 100) : 0;

  // Filter squad players for selectedSeason
  const seasonPlayers = allPlayers
    .filter((p: any) => Array.isArray(p.seasons) && p.seasons.some((s: any) => s.name === selectedSeason || s.id === selectedSeason))
    .map((p: any) => resolvePlayerForSeason(p, selectedSeason));

  const currentSeasonObj = seasons.find((s: any) => s.name === selectedSeason || s.id === selectedSeason);
  const rawFeaturedIds = currentSeasonObj?.featuredPlayerIds;
  const featuredIds: string[] = Array.isArray(rawFeaturedIds)
    ? rawFeaturedIds
    : (typeof rawFeaturedIds === 'string' ? (() => { try { return JSON.parse(rawFeaturedIds); } catch { return []; } })() : []);

  const positionRows = React.useMemo(() => {
    const groups = [
      { key: 'GOALKEEPER', label: 'Goalkeeper' },
      { key: 'DEFENDER', label: 'Defender' },
      { key: 'MIDFIELDER', label: 'Midfielder' },
      { key: 'FORWARD', label: 'Forward' },
    ];
    const hasSeasonFeatured = featuredIds.length > 0;
    const isStarred = (p: any) => (hasSeasonFeatured ? featuredIds.includes(p.id) : Boolean(p.isFeatured));

    return groups.map((g) => {
      const playersInPos = seasonPlayers
        .filter((p: any) => normalizePos(p.position) === g.key)
        .sort((a: any, b: any) => {
          const aStar = isStarred(a) ? 0 : 1;
          const bStar = isStarred(b) ? 0 : 1;
          if (aStar !== bStar) return aStar - bStar;
          if (aStar === 0 && hasSeasonFeatured) {
            const idxA = featuredIds.indexOf(a.id);
            const idxB = featuredIds.indexOf(b.id);
            if (idxA !== idxB) return idxA - idxB;
          }
          const numDiff = (Number(a.number) || 999) - (Number(b.number) || 999);
          if (numDiff !== 0) return numDiff;
          return String(a.name || '').localeCompare(String(b.name || ''));
        });
      return { ...g, players: playersInPos };
    });
  }, [seasonPlayers, featuredIds]);

  // Calculate Top Performers for selectedSeason
  const performancePlayers = React.useMemo(() => {
    return seasonPlayers
      .map((player: any) => {
        let goals = player.goals || 0;
        let assists = player.assists || 0;
        let appearances = player.appearances || 0;
        let yellowCards = player.yellowCards || 0;
        let redCards = player.redCards || 0;

        // If detailed events/lineups are available, calculate specifically for selectedSeason
        if (Array.isArray(player.events) || Array.isArray(player.lineups)) {
          // Baik pemain inti maupun cadangan di bangku ikut mendapatkan 1 penampilan / poin
          const seasonLineups = (player.lineups || []).filter((l: any) => {
            if (!l.match || l.match.status !== 'finished') return false;
            if (l.match.seasonName && l.match.seasonName !== selectedSeason) return false;
            return true;
          });

          const seasonGoalEvents = (player.events || []).filter((e: any) => {
            if (e.type !== 'goal' && e.type !== 'penalty') return false;
            if (e.match?.status && e.match.status !== 'finished') return false;
            if (e.match?.seasonName && e.match.seasonName !== selectedSeason) return false;
            return true;
          });

          const seasonDirectAssistEvents = (player.events || []).filter((e: any) => {
            if (e.type !== 'assist') return false;
            if (e.match?.status && e.match.status !== 'finished') return false;
            if (e.match?.seasonName && e.match.seasonName !== selectedSeason) return false;
            return true;
          });

          const seasonAssistedCountEvents = (player.assistedEvents || []).filter((e: any) => {
            if (['sub', 'gk_sub', 'opponent_goal', 'opponent_own_goal', 'opponent_penalty'].includes(e.type)) return false;
            if (e.match?.status && e.match.status !== 'finished') return false;
            if (e.match?.seasonName && e.match.seasonName !== selectedSeason) return false;
            return true;
          });

          const seasonYellowEvents = (player.events || []).filter((e: any) => {
            if (e.type !== 'yellow_card') return false;
            if (e.match?.status && e.match.status !== 'finished') return false;
            if (e.match?.seasonName && e.match.seasonName !== selectedSeason) return false;
            return true;
          });

          const seasonRedEvents = (player.events || []).filter((e: any) => {
            if (e.type !== 'red_card' && e.type !== 'second_yellow') return false;
            if (e.match?.status && e.match.status !== 'finished') return false;
            if (e.match?.seasonName && e.match.seasonName !== selectedSeason) return false;
            return true;
          });

          const isAllSeasonMode = !selectedSeason || selectedSeason === 'SEMUA' || selectedSeason === 'all';
          if (
            !isAllSeasonMode ||
            (player.lineups && player.lineups.length > 0) ||
            (player.events && player.events.length > 0)
          ) {
            appearances = seasonLineups.length;
            goals = seasonGoalEvents.length;
            assists = seasonDirectAssistEvents.length + seasonAssistedCountEvents.length;
            yellowCards = seasonYellowEvents.length;
            redCards = seasonRedEvents.length;
          }
        }

        const points = (goals * 5) + (assists * 3) + (appearances * 1) - (yellowCards * 1) - (redCards * 3);
        return {
          ...player,
          goals,
          assists,
          appearances,
          yellowCards,
          redCards,
          points,
        };
      })
      .sort((a: any, b: any) => (b.points - a.points) || (b.goals - a.goals) || (b.assists - a.assists))
      .slice(0, 5);
  }, [seasonPlayers, selectedSeason]);

  const articles = mainSquadData.articles;

  const {
    nextFunMatch,
    recentFunMatches,
    communityMembers,
    totalMembers,
    totalFunMatches,
    totalCommunityGoals,
    topScorerName,
    topScorerGoals,
  } = communityData;

  return (
    <div className="space-y-8 sm:space-y-16 pb-12">

      {/* Global Alert Notification */}
      {message && (
        <div className="max-w-7xl mx-auto px-4 pt-4">
          <div className="p-4 rounded-2xl bg-emerald-500/10 border-2 border-emerald-500/30 text-emerald-400 text-xs font-bold flex items-center justify-between gap-3 shadow-xl">
            <span>{message.text}</span>
            <button onClick={() => setMessage(null)} className="text-slate-400 hover:text-white text-xs font-bold px-2 py-1 bg-slate-800 rounded-lg">
              ✕
            </button>
          </div>
        </div>
      )}

      {/* ═════════════════════════════════════════════════════════════
          HERO SECTION (FULL GAMBAR POSTER 16:9, TANPA GRADASI PUTIH)
         ═════════════════════════════════════════════════════════════ */}
      <section
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseLeave}
        className="relative w-full aspect-[16/9] overflow-hidden bg-slate-950 border-b border-slate-200 select-none touch-pan-y cursor-grab active:cursor-grabbing group"
      >
        {/* Dynamic Carousel Slides (Full Gambar 16:9) */}
        {activePosters.map((poster: any, idx: number) => {
          const rawLink = poster.linkUrl?.trim();
          const hasLink = Boolean(rawLink);

          return (
            <div
              key={poster.id || idx}
              onClick={() => handlePosterClick(poster)}
              style={getSlideStyle(idx)}
              className={`absolute inset-0 ${hasLink ? 'cursor-pointer' : ''}`}
            >
              <img
                src={poster.imageUrl}
                alt={poster.title || "Hero Poster"}
                className="w-full h-full object-cover object-center select-none"
                draggable={false}
              />
            </div>
          );
        })}

        {/* Content Container (Hanya ditampilkan di Slide 1, Mulai Slide 2 dan seterusnya murni gambar aja) */}
        <div
          className={`relative z-20 max-w-7xl mx-auto px-3.5 sm:px-8 lg:px-12 w-full h-full flex flex-col justify-between py-2.5 sm:py-6 lg:py-10 transition-opacity duration-300 ${
            currentPosterIndex === 0 ? 'opacity-100 pointer-events-none' : 'opacity-0 pointer-events-none'
          }`}
        >
          {/* Top Row: Community Mode Badge */}
          <div className="flex items-center justify-between">
            {clubMode === 'community' && (
              <div className="inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full bg-white/95 border border-amber-300/80 text-amber-700 text-[9px] sm:text-xs font-black uppercase tracking-wider shadow-md">
                <Sparkles className="w-2.5 h-2.5 sm:w-3.5 sm:h-3.5 text-amber-600 shrink-0" />
                <span className="text-amber-700 font-black">Soccer Community</span>
              </div>
            )}
          </div>

          {/* Center Left: Main Typography & Buttons (Controlled by showHeroOverlay, default NONAKTIF) */}
          {showHeroOverlay && (
            <div className="max-w-xs sm:max-w-xl space-y-0.5 sm:space-y-2 lg:space-y-3 my-auto pt-0.5 sm:pt-2">
              <p className="text-[7px] sm:text-xs md:text-sm font-extrabold uppercase tracking-[0.25em] sm:tracking-[0.35em] text-slate-700 leading-none drop-shadow-xs">
                {heroTagline}
              </p>
              <h1 className="text-base sm:text-4xl lg:text-5xl xl:text-6xl font-black text-slate-900 tracking-tight leading-none drop-shadow-xs">
                {currentTeamName}
              </h1>
              <p className="text-[10px] sm:text-base lg:text-xl font-bold text-slate-900 leading-tight drop-shadow-xs">
                {heroSubtitle}
              </p>
              {isCommunityEnabled && (
                <p className="text-[8px] sm:text-sm text-slate-700 font-medium max-w-xs sm:max-w-md leading-relaxed line-clamp-1 sm:line-clamp-none drop-shadow-xs">
                  Join with us! Click COMMUNITY.
                </p>
              )}

              {/* Action Buttons: Lihat Tim -> and Community */}
              <div className={`flex flex-wrap items-center gap-1.5 sm:gap-3.5 pt-0.5 sm:pt-2 ${currentPosterIndex === 0 ? 'pointer-events-auto' : 'pointer-events-none'}`}>
                <button
                  type="button"
                  onClick={(e) => {
                    if (currentPosterIndex !== 0) return;
                    e.stopPropagation();
                    setClubMode('main');
                    const el = document.getElementById('main-matches-section');
                    if (el) el.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className={`inline-flex items-center gap-1 sm:gap-2 px-2.5 sm:px-6 py-1 sm:py-2.5 rounded-lg sm:rounded-xl font-extrabold text-[9px] sm:text-xs uppercase tracking-wider shadow-md transition-all cursor-pointer active:scale-95 ${
                    clubMode === 'main'
                      ? 'bg-blue-600 hover:bg-blue-700 text-white shadow-blue-500/25 scale-[1.02]'
                      : 'bg-blue-600/90 hover:bg-blue-600 text-white'
                  }`}
                >
                  <span>{heroCtaText}</span>
                  <ArrowRight className="w-2.5 h-2.5 sm:w-4 sm:h-4" />
                </button>

                {isCommunityEnabled && (
                  <button
                    type="button"
                    onClick={(e) => {
                      if (currentPosterIndex !== 0) return;
                      e.stopPropagation();
                      setClubMode('community');
                    }}
                    className={`inline-flex items-center gap-1 sm:gap-2 px-2.5 sm:px-6 py-1 sm:py-2.5 rounded-lg sm:rounded-xl font-extrabold text-[9px] sm:text-xs uppercase tracking-wider transition-all cursor-pointer active:scale-95 ${
                      clubMode === 'community'
                        ? 'bg-amber-500 hover:bg-amber-600 text-white shadow-md shadow-amber-500/25 border border-transparent scale-[1.02]'
                        : 'bg-white hover:bg-slate-50 text-slate-800 hover:text-blue-600 border border-slate-300 shadow-xs'
                    }`}
                  >
                    <Users className="w-2.5 h-2.5 sm:w-4 sm:h-4 text-blue-600" />
                    <span>Community</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Bottom Row: Right Tagline Only (Slide Indicators diposisikan global) */}
          {showHeroOverlay && (
            <div className="flex items-end justify-end pt-0.5 sm:pt-2">
              {/* Motto on the right side */}
              <div className="hidden md:flex flex-col items-start gap-0.5 text-slate-900 select-none drop-shadow-sm">
                <span className="w-6 h-0.5 bg-blue-600 rounded-full mb-1" />
                <span className="text-xs sm:text-sm font-bold text-slate-800 leading-tight">Satu Tim</span>
                <span className="text-xs sm:text-sm font-black text-slate-900 leading-tight">Satu Tujuan</span>
                <span className="text-xs sm:text-sm font-black text-blue-600 leading-tight">{currentTeamName}</span>
              </div>
            </div>
          )}
        </div>

        {/* Global Carousel Slide Indicators on Bottom Left (Selalu Aktif di Semua Slide) */}
        {activePosters.length > 1 && (
          <div className="absolute bottom-2.5 sm:bottom-4 left-3.5 sm:left-8 z-30 flex items-center gap-1 sm:gap-2 pointer-events-auto">
            {activePosters.map((_: any, idx: number) => {
              const isCurrent = idx === currentPosterIndex;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setCurrentPosterIndex(idx);
                  }}
                  className={`h-1 sm:h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                    isCurrent
                      ? 'w-4 sm:w-8 bg-blue-600 shadow-sm'
                      : 'w-2 sm:w-3.5 bg-white/70 hover:bg-white drop-shadow-xs'
                  }`}
                  aria-label={`Slide ${idx + 1}`}
                />
              );
            })}
          </div>
        )}
      </section>

      {/* ═════════════════════════════════════════════════════════════
          TAB 1: MARINERS SC (TIM UTAMA)
         ═════════════════════════════════════════════════════════════ */}
      {clubMode === 'main' && (
        <div className="space-y-8 sm:space-y-16 animate-fadeIn">

          {/* MATCH SCORECARD FEATURED (Hanya tampil jika ada LIVE atau UPCOMING — tidak menampilkan LASTEST) */}
          {currentNextMatch && (
          <section id="main-matches-section" className="max-w-7xl mx-auto px-2 sm:px-6 lg:px-8 relative z-20">
            <ScrollReveal>
              <div className="mb-2.5 sm:mb-3.5 flex items-center gap-2">
                <h2 className="text-xs sm:text-sm font-black uppercase tracking-widest text-slate-900">
                  {currentFeaturedStatus === 'live' ? 'LIVE' : 'UPCOMING'}
                </h2>
              </div>
              <Link
                href={currentNextMatch ? `/matches/${currentNextMatch.id}` : '/matches'}
                className="relative block group overflow-hidden p-3 sm:p-8 rounded-xl sm:rounded-2xl border border-slate-200/90 hover:border-blue-400/60 transition-all duration-300 cursor-pointer bg-white"
              >
              {/* Stadium Background */}
              <div
                className="absolute inset-0 bg-cover bg-center transition-transform duration-700 ease-out group-hover:scale-105 pointer-events-none"
                style={{ backgroundImage: `url('${matchCardBg}')` }}
              />
              {/* Subtle light overlay to ensure flawless contrast */}
              <div className="absolute inset-0 bg-white/20 pointer-events-none" />

              <div className="relative z-10">
                <div className="flex items-center justify-between border-b border-slate-400/80 pb-2 sm:pb-4 mb-3 sm:mb-6">
                  {/* Ujung Kiri: Kompetisi, Tahun Musim, dan Stage/Babak/Matchday */}
                  <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap min-w-0 pr-2">
                    {(() => {
                      const nextCompLogo = resolveCompetitionLogo(mainSquadData.competitionLogos, {
                        competitionId: currentNextMatch?.competitionId,
                        slug: currentNextMatch?.competitionRef?.slug,
                        name: currentNextMatch?.competition || 'FRIENDLY',
                        season: currentNextMatch?.seasonName || selectedSeason,
                      });
                      return nextCompLogo ? (
                        <img
                          src={nextCompLogo}
                          alt={currentNextMatch?.competition || 'Kompetisi'}
                          className="w-4 h-4 sm:w-5 sm:h-5 object-contain shrink-0"
                        />
                      ) : (
                        <Trophy className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-black shrink-0" strokeWidth={2.4} />
                      );
                    })()}
                    <CompetitionLink
                      name={currentNextMatch?.competition || 'FRIENDLY'}
                      slug={currentNextMatch?.competitionRef?.slug}
                      season={currentNextMatch?.seasonName || selectedSeason}
                      insideLinkCard={true}
                      className="text-[10px] sm:text-sm font-black uppercase tracking-widest text-slate-900"
                    />
                    <span className="text-[10px] sm:text-sm font-bold text-slate-500 uppercase tracking-wider">
                      {currentNextMatch?.seasonName ? (currentNextMatch.seasonName.replace(/[^0-9]/g, '') || currentNextMatch.seasonName) : (selectedSeason || '')}
                    </span>
                    {currentNextMatch && (
                      <>
                        <span className="text-slate-300 font-normal select-none">|</span>
                        <span className="text-[10px] sm:text-sm font-bold text-slate-700 uppercase tracking-wider">
                          {currentNextMatch?.stage || ((currentNextMatch?.competition || 'FRIENDLY').toUpperCase() === 'FRIENDLY' ? `Matchday ${currentNextMatch?.matchday || 1}` : (currentNextMatch?.competition || 'FRIENDLY'))}
                        </span>
                      </>
                    )}
                  </div>

                  {/* Ujung Kanan: Status */}
                  <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                    {currentFeaturedStatus === 'live' && (
                      <span className="px-2.5 py-0.5 rounded-full bg-red-500 text-white text-[10px] sm:text-xs font-black uppercase tracking-wider animate-pulse flex items-center gap-1.5 shadow-sm">
                        <span className="w-2 h-2 rounded-full bg-white animate-ping" /> LIVE
                      </span>
                    )}
                  </div>
                </div>

                {currentNextMatch ? (
                  <>
                    <div className="grid grid-cols-[1fr_auto_1fr] gap-1.5 sm:gap-4 items-center text-center">

                      {/* Home Team (Nama di sisi luar kiri, Logo di tengah mendekat ke skor) */}
                      <div className="flex items-center justify-end gap-1.5 sm:gap-3 min-w-0">
                        <div className="text-right min-w-0 flex-1">
                          <h4 className="text-xs sm:text-base md:text-lg font-black uppercase text-slate-900 group-hover:text-blue-600 transition-colors drop-shadow-xs truncate">
                            {(currentNextMatch.isHome ? currentTeamName : currentNextMatch.opponentName).toUpperCase()}
                          </h4>
                        </div>
                        <div className="shrink-0 flex items-center justify-center">
                          <img
                            src={currentNextMatch.isHome ? currentTeamLogo : (currentNextMatch.opponentLogo || '/defaultteam.webp')}
                            alt={currentNextMatch.isHome ? currentTeamName : currentNextMatch.opponentName}
                            className="w-9 h-9 sm:w-14 sm:h-14 md:w-16 md:h-16 object-contain drop-shadow-md group-hover:scale-105 transition-transform duration-300"
                          />
                        </div>
                      </div>

                      {/* Score / VS Badge — Sejajar dengan Logo & Nama */}
                      <div className="flex flex-col items-center justify-center min-w-[76px] sm:min-w-[120px] px-1 py-0.5">
                        {currentFeaturedStatus === 'live' ? (
                          <LiveScoreDisplay
                            matchId={currentNextMatch.id}
                            targetDate={currentNextMatch.matchDate}
                            duration={currentNextMatch.duration}
                            homeScore={currentNextMatch.homeScore ?? 0}
                            awayScore={currentNextMatch.awayScore ?? 0}
                            isLiveEnabled={currentNextMatch.isLiveEnabled !== false}
                            events={currentNextMatch.events}
                            status={currentFeaturedStatus}
                            manualClock={currentNextMatch.manualClock || null}
                          />
                        ) : currentFeaturedStatus === 'score_pending' ? (
                          <>
                            <div className="h-4 sm:h-5 flex items-center justify-center shrink-0">
                              <span className="text-[9px] sm:text-[11px] font-bold uppercase text-slate-500">
                                FULL TIME
                              </span>
                            </div>
                            <div className="flex items-center justify-center my-0.5 sm:my-1">
                              <span className="text-xl sm:text-4xl font-black font-mono text-slate-400 tracking-wider">
                                VS
                              </span>
                            </div>
                            <div className="h-4 sm:h-5 shrink-0" aria-hidden="true" />
                          </>
                        ) : currentFeaturedStatus === 'finished' ? (
                          <>
                            <div className="h-4 sm:h-5 flex items-center justify-center shrink-0">
                              <span className="text-[9px] sm:text-[11px] font-black uppercase text-emerald-600 tracking-wider">
                                FULL TIME
                              </span>
                            </div>
                            <div className="text-2xl sm:text-5xl font-black font-mono blue-gradient-text match-score-value tracking-widest drop-shadow-xs flex items-center justify-center leading-none my-0.5 sm:my-1">
                              {currentNextMatch.homeScore ?? 0} : {currentNextMatch.awayScore ?? 0}
                            </div>
                            <div className="h-4 sm:h-5 shrink-0" aria-hidden="true" />
                          </>
                        ) : (
                          <>
                            <div className="h-4 sm:h-5 shrink-0" aria-hidden="true" />
                            <div className="flex items-center justify-center my-0.5 sm:my-1">
                              <span className="text-xl sm:text-4xl font-black font-mono text-slate-400 tracking-wider">
                                VS
                              </span>
                            </div>
                            <div className="h-4 sm:h-5 shrink-0" aria-hidden="true" />
                          </>
                        )}
                      </div>

                      {/* Away Team (Logo di tengah mendekat ke skor, Nama di sisi luar kanan) */}
                      <div className="flex items-center justify-start gap-1.5 sm:gap-3 min-w-0">
                        <div className="shrink-0 flex items-center justify-center">
                          <img
                            src={!currentNextMatch.isHome ? currentTeamLogo : (currentNextMatch.opponentLogo || '/defaultteam.webp')}
                            alt={!currentNextMatch.isHome ? currentTeamName : currentNextMatch.opponentName}
                            className="w-9 h-9 sm:w-14 sm:h-14 md:w-16 md:h-16 object-contain drop-shadow-md group-hover:scale-105 transition-transform duration-300"
                          />
                        </div>
                        <div className="text-left min-w-0 flex-1">
                          <h4 className="text-xs sm:text-base md:text-lg font-black uppercase text-slate-900 group-hover:text-blue-600 transition-colors drop-shadow-xs truncate">
                            {(!currentNextMatch.isHome ? currentTeamName : currentNextMatch.opponentName).toUpperCase()}
                          </h4>
                        </div>
                      </div>

                    </div>

                    {/* Row: Waktu di Ujung Kiri, Lokasi di Ujung Kanan (Persis seperti box 3 pertandingan terakhir, Posisi di Atas Timer) */}
                    <div className="flex items-center justify-between pt-2.5 sm:pt-3 mt-2.5 sm:mt-3 border-t border-slate-400/80 text-[9px] sm:text-xs text-slate-500">
                      {/* Ujung kiri: Hari, Tanggal, Bulan, Tahun, Jam */}
                      <span className="font-semibold text-slate-600 flex items-center gap-1.5 shrink-0">
                        <span>
                          {formatWibDate(currentNextMatch.matchDate, { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })} • {formatWibTime(currentNextMatch.matchDate)}
                        </span>
                      </span>

                      {/* Ujung kanan: Lokasi */}
                      <VenueLink
                        venue={currentNextMatch.venue}
                        mapsUrl={getVenueMapsUrl(currentNextMatch.venue)}
                        insideLinkCard={true}
                      />
                    </div>

                    <MatchTimer targetDate={currentNextMatch.matchDate} status={currentFeaturedStatus} duration={currentNextMatch.duration} isLiveEnabled={currentNextMatch.isLiveEnabled !== false} noBorder={true} />
                  </>
                ) : (
                  <div className="text-center py-6 text-xs text-slate-500">
                    Belum ada jadwal pertandingan di Musim {selectedSeason}.
                  </div>
                )}
              </div>

            </Link>
            </ScrollReveal>
          </section>
          )}

          {/* 3 PERTANDINGAN TERAKHIR */}
          {last3Matches.length > 0 && (() => {
            return (
              <section id={!currentNextMatch ? 'main-matches-section' : undefined} className="max-w-7xl mx-auto px-2 sm:px-6 lg:px-8">
                <ScrollReveal>
                  <div className="mb-2.5 sm:mb-3.5 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <h2 className="text-xs sm:text-sm font-black uppercase tracking-widest text-slate-900">
                        3 Pertandingan Terakhir
                      </h2>
                    </div>
                    <Link
                      href={`/matches?filter=finished${selectedSeason && selectedSeason !== 'all' ? `&season=${encodeURIComponent(selectedSeason)}` : ''}`}
                      className="text-[9px] sm:text-xs font-bold uppercase tracking-wider text-blue-600 hover:text-blue-800 flex items-center gap-0.5"
                    >
                      Semua Pertandingan <ArrowRight className="w-3 h-3" />
                    </Link>
                  </div>
                </ScrollReveal>
                <div className="space-y-2">
                  {last3Matches.map((m: any, idx: number) => (
                    <ScrollReveal key={m.id} delay={idx * 110}>
                      <Link
                        href={`/matches/${m.id}`}
                        className="relative block group overflow-hidden p-3 sm:p-8 rounded-xl sm:rounded-2xl border border-slate-200/90 hover:border-blue-400/60 transition-all duration-300 cursor-pointer bg-white"
                      >
                      {/* Stadium Background */}
                      <div
                        className="absolute inset-0 bg-cover bg-center transition-transform duration-700 ease-out group-hover:scale-105 pointer-events-none"
                        style={{ backgroundImage: `url('${matchCardBg}')` }}
                      />
                      {/* Subtle light overlay to ensure flawless contrast */}
                      <div className="absolute inset-0 bg-white/20 pointer-events-none" />

                      <div className="relative z-10">
                      {(() => {
                        const our = m.isHome ? m.homeScore : m.awayScore;
                        const their = m.isHome ? m.awayScore : m.homeScore;
                        const result = our > their ? 'WIN' : our < their ? 'LOSE' : 'DRAW';
                        const resultColor = result === 'WIN' ? '#16a34a' : result === 'LOSE' ? '#dc2626' : '#d97706';
                        const resultBg = result === 'WIN' ? 'rgba(22,163,74,0.1)' : result === 'LOSE' ? 'rgba(220,38,38,0.1)' : 'rgba(217,119,6,0.1)';
                        const compName = (m.competition || 'FRIENDLY').toUpperCase();
                        const seasonYear = m.seasonName ? (m.seasonName.replace(/[^0-9]/g, '') || m.seasonName) : (m.matchDate ? new Date(m.matchDate).getFullYear() : '');
                        const stageLabel = m.stage || (compName === 'FRIENDLY' ? `Matchday ${m.matchday || 1}` : null);
                        return (
                          <div className="flex items-center justify-between border-b border-slate-400/80 pb-2 sm:pb-4 mb-3 sm:mb-6">
                            {/* UJUNG KIRI: KOMPETISI, TAHUN MUSIM, DAN STAGE/BABAK/MATCHDAY */}
                            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap min-w-0 pr-2">
                              {(() => {
                                const mCompLogo = resolveCompetitionLogo(mainSquadData.competitionLogos, {
                                  competitionId: m.competitionId,
                                  slug: m.competitionRef?.slug,
                                  name: compName,
                                  season: seasonYear,
                                });
                                return mCompLogo ? (
                                  <img
                                    src={mCompLogo}
                                    alt={compName}
                                    className="w-3.5 h-3.5 sm:w-4 sm:h-4 object-contain shrink-0"
                                  />
                                ) : (
                                  <Trophy className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-black shrink-0" strokeWidth={2.4} />
                                );
                              })()}
                              <CompetitionLink
                                name={compName}
                                slug={m.competitionRef?.slug}
                                season={seasonYear}
                                insideLinkCard={true}
                                className="text-[10px] sm:text-xs font-black uppercase text-slate-800 tracking-wider"
                              />
                              {seasonYear && (
                                <span className="text-[10px] sm:text-xs font-bold text-slate-500 uppercase tracking-wider">
                                  {seasonYear}
                                </span>
                              )}
                              {stageLabel && (
                                <>
                                  <span className="text-slate-300 font-normal select-none">|</span>
                                  <span className="text-[10px] sm:text-xs font-bold text-slate-700 uppercase tracking-wider">
                                    {stageLabel}
                                  </span>
                                </>
                              )}
                            </div>

                            {/* UJUNG KANAN: STATUS WIN/DRAW/LOSE */}
                            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                              <span
                                className="text-[10px] sm:text-sm font-black uppercase tracking-widest px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-lg border font-mono"
                                style={{ color: resultColor, background: resultBg, borderColor: `${resultColor}40` }}
                              >
                                {result}
                              </span>
                            </div>
                          </div>
                        );
                      })()}

                      <div className="grid grid-cols-[1fr_auto_1fr] gap-1.5 sm:gap-4 items-center text-center">
                        {/* Home Team (Nama di sisi luar kiri, Logo di tengah mendekat ke skor) */}
                        <div className="flex items-center justify-end gap-1.5 sm:gap-3 min-w-0">
                          <div className="text-right min-w-0 flex-1">
                            <h4 className="text-xs sm:text-base md:text-lg font-black uppercase text-slate-900 group-hover:text-blue-600 transition-colors truncate">
                              {(m.isHome ? currentTeamName : m.opponentName).toUpperCase()}
                            </h4>
                          </div>
                          <div className="shrink-0 flex items-center justify-center">
                            <img
                              src={m.isHome ? currentTeamLogo : (m.opponentLogo || '/defaultteam.webp')}
                              alt={m.isHome ? currentTeamName : m.opponentName}
                              className="w-9 h-9 sm:w-14 sm:h-14 md:w-16 md:h-16 object-contain drop-shadow-md group-hover:scale-105 transition-transform duration-300"
                            />
                          </div>
                        </div>

                        {/* Score / VS Badge — Sejajar dengan Logo & Nama */}
                        <div className="flex flex-col items-center justify-center min-w-[76px] sm:min-w-[120px] px-1 py-0.5">
                          <div className="h-4 sm:h-5 flex items-center justify-center shrink-0">
                            <span className="text-[9px] sm:text-[11px] font-black uppercase text-emerald-600 tracking-wider">
                              FULL TIME
                            </span>
                          </div>
                          <div className="text-2xl sm:text-5xl font-black font-mono blue-gradient-text match-score-value tracking-widest leading-none my-0.5 sm:my-1 flex items-center justify-center">
                            {m.homeScore} : {m.awayScore}
                          </div>
                          <div className="h-4 sm:h-5 shrink-0" aria-hidden="true" />
                        </div>

                        {/* Away Team (Logo di tengah mendekat ke skor, Nama di sisi luar kanan) */}
                        <div className="flex items-center justify-start gap-1.5 sm:gap-3 min-w-0">
                          <div className="shrink-0 flex items-center justify-center">
                            <img
                              src={!m.isHome ? currentTeamLogo : (m.opponentLogo || '/defaultteam.webp')}
                              alt={!m.isHome ? currentTeamName : m.opponentName}
                              className="w-9 h-9 sm:w-14 sm:h-14 md:w-16 md:h-16 object-contain drop-shadow-md group-hover:scale-105 transition-transform duration-300"
                            />
                          </div>
                          <div className="text-left min-w-0 flex-1">
                            <h4 className="text-xs sm:text-base md:text-lg font-black uppercase text-slate-900 group-hover:text-blue-600 transition-colors truncate">
                              {(!m.isHome ? currentTeamName : m.opponentName).toUpperCase()}
                            </h4>
                          </div>
                        </div>
                      </div>

                      {/* Footer Row: Waktu (Hari, Tanggal, Bulan, Tahun, Jam) di Ujung Kiri Bawah, Lokasi di Ujung Kanan Bawah */}
                      <div className="flex items-center justify-between pt-2.5 sm:pt-3 mt-2.5 sm:mt-3 border-t border-slate-400/80 text-[9px] sm:text-xs text-slate-500">
                        {/* Ujung kiri bawah: Hari, Tanggal, Bulan, Tahun, Jam */}
                        <span className="font-semibold text-slate-600 flex items-center gap-1.5 shrink-0">
                          <span>
                            {formatWibDate(m.matchDate, { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })} • {formatWibTime(m.matchDate)}
                          </span>
                        </span>

                        {/* Ujung kanan bawah: Lokasi */}
                        <VenueLink
                          venue={m.venue}
                          mapsUrl={getVenueMapsUrl(m.venue)}
                          insideLinkCard={true}
                        />
                      </div>
                      </div>
                      </Link>
                    </ScrollReveal>
                  ))}
                </div>
              </section>
            );
          })()}

          {/* SEASON STATS OVERVIEW */}
          <section className="max-w-7xl mx-auto px-2 sm:px-6 lg:px-8">
            <ScrollReveal>
              <div className="mb-2.5 sm:mb-3.5 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h2 className="text-xs sm:text-sm font-black uppercase tracking-widest text-slate-900">
                    Statistik Tim
                  </h2>
                </div>
                <Link
                  href="/stats"
                  className="text-[9px] sm:text-xs font-bold uppercase tracking-wider text-blue-600 hover:text-blue-800 flex items-center gap-0.5"
                >
                  Semua Statistik <ArrowRight className="w-3 h-3" />
                </Link>
              </div>

              {/* DESKTOP BANNER (Edge-to-Edge di Tablet, Posisi Box Tetap) */}
            <div className="hidden md:block relative -mx-6 lg:mx-0 overflow-hidden rounded-none lg:rounded-3xl bg-[#0d6dca] shadow-none lg:shadow-xl lg:shadow-blue-900/15 border-0">
              {/* Background Image: customizable teamStatsBg or default stattimnew.webp */}
              <img
                src={teamStatsBg || '/stattimnew.webp'}
                alt={`Statistik Tim ${currentTeamName}`}
                className="absolute inset-0 w-full h-full object-cover object-right select-none pointer-events-none"
              />

              {/* Main Content Layout (Desktop: Konten di Kiri, Ruang Pemain di Kanan) */}
              <div className="relative z-10 flex flex-col justify-center p-5 lg:p-7 md:pr-[28%] lg:pr-[30%] xl:pr-[32%] min-h-[200px] lg:min-h-[225px]">
                {/* Header Title & Subtitle */}
                <div className="space-y-1 mb-3 lg:mb-4">
                  <h2 className="text-2xl lg:text-3xl font-black uppercase tracking-tight text-white drop-shadow-md">
                    STATISTIK MUSIM {selectedSeason}
                  </h2>
                  <p className="text-xs lg:text-sm text-blue-100 font-medium drop-shadow-sm">
                    Performa tim di semua kompetisi.
                  </p>
                </div>

                {/* 7 Frosted Glass Cards (Gaya Monokrom Sporty Italic) */}
                <div className="grid grid-cols-7 gap-2 lg:gap-3">
                  {[
                    { label: 'MENANG', value: currentWins, suffix: '' },
                    { label: 'SERI', value: currentDraws, suffix: '' },
                    { label: 'KALAH', value: currentLosses, suffix: '' },
                    { label: 'MAIN', value: currentTotalFinished, suffix: '' },
                    { label: 'WIN RATE', value: currentWinRate, suffix: '%' },
                    { label: 'GOL', value: currentTotalGoals, suffix: '' },
                    { label: 'KEBOBOLAN', value: currentConcededGoals, suffix: '' },
                  ].map((s) => (
                    <div
                      key={s.label}
                      className="stats-frosted-card rounded-2xl py-3.5 px-2 flex flex-col items-center justify-center text-center shadow-lg transition-transform duration-200 hover:scale-[1.03]"
                    >
                      <span className="text-3xl lg:text-5xl font-black italic tracking-tighter text-white leading-none tabular-nums drop-shadow-[0_2px_10px_rgba(0,0,0,0.45)]">
                        {s.value}
                        {s.suffix && (
                          <span className="text-sm lg:text-base font-bold not-italic text-white/80 ml-0.5">
                            {s.suffix}
                          </span>
                        )}
                      </span>
                      <span className="w-5 h-px bg-white/30 my-2" />
                      <span className="text-[8px] lg:text-[9px] font-bold uppercase tracking-[0.14em] text-white/75 leading-tight truncate w-full text-center">
                        {s.label}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* MOBILE BANNER (Edge-to-Edge, Posisi Box Statistik Tetap) */}
            <div className="md:hidden relative -mx-2 sm:-mx-6 overflow-hidden rounded-none bg-slate-950 border-0 aspect-[2.77/1] min-h-[135px]">
              {/* Background Image: customizable teamStatsBg or default statnew.webp */}
              <img
                src={teamStatsBg || '/statnew.webp'}
                alt={`Statistik Tim ${currentTeamName}`}
                className="absolute inset-0 w-full h-full object-cover object-left select-none pointer-events-none"
              />

              {/* Pojok Kiri Atas: Judul & Subtitle */}
              <div className="absolute top-2.5 left-2.5 sm:top-3 sm:left-3.5 z-20 max-w-[40%] space-y-0.5 pointer-events-none">
                <h2 className="text-[11px] sm:text-[13px] font-black uppercase tracking-tight text-white leading-tight drop-shadow-md">
                  STATISTIK<br />MUSIM {selectedSeason}
                </h2>
                <p className="text-[6.5px] sm:text-[8px] text-blue-100 font-medium leading-tight drop-shadow-xs">
                  Performa tim di seluruh kompetisi.
                </p>
              </div>

              {/* Sisi Kanan: Card Statistik Kaca Buram (Posisi Tetap, Gaya Angka Monokrom Sporty Italic) */}
              <div className="absolute top-2 bottom-2 right-2 left-[47%] z-20 flex items-center justify-center">
                <div className="stats-frosted-card w-full h-full rounded-xl px-1.5 py-1.5 sm:px-3 sm:py-2 shadow-lg flex flex-col justify-between">

                  {/* Row 1: Menang / Seri / Kalah — Sporty Bold Italic White */}
                  <div className="grid grid-cols-3 divide-x divide-white/15 text-center items-center flex-1">
                    <div className="flex flex-col items-center justify-center px-0.5">
                      <span className="text-xl sm:text-2xl font-black italic tracking-tighter text-white leading-none tabular-nums drop-shadow-[0_2px_6px_rgba(0,0,0,0.45)]">
                        {currentWins}
                      </span>
                      <span className="text-[6px] sm:text-[7.5px] text-white/70 font-bold uppercase tracking-[0.12em] mt-0.5 leading-none">
                        Menang
                      </span>
                    </div>

                    <div className="flex flex-col items-center justify-center px-0.5">
                      <span className="text-xl sm:text-2xl font-black italic tracking-tighter text-white leading-none tabular-nums drop-shadow-[0_2px_6px_rgba(0,0,0,0.45)]">
                        {currentDraws}
                      </span>
                      <span className="text-[6px] sm:text-[7.5px] text-white/70 font-bold uppercase tracking-[0.12em] mt-0.5 leading-none">
                        Seri
                      </span>
                    </div>

                    <div className="flex flex-col items-center justify-center px-0.5">
                      <span className="text-xl sm:text-2xl font-black italic tracking-tighter text-white leading-none tabular-nums drop-shadow-[0_2px_6px_rgba(0,0,0,0.45)]">
                        {currentLosses}
                      </span>
                      <span className="text-[6px] sm:text-[7.5px] text-white/70 font-bold uppercase tracking-[0.12em] mt-0.5 leading-none">
                        Kalah
                      </span>
                    </div>
                  </div>

                  {/* Garis pemisah tipis */}
                  <div className="w-full h-px bg-gradient-to-r from-transparent via-white/25 to-transparent my-0.5" />

                  {/* Row 2: Main / Win Rate / Gol / Kebobolan */}
                  <div className="grid grid-cols-4 divide-x divide-white/15 text-center items-center flex-1">
                    <div className="flex flex-col items-center justify-center px-0.5">
                      <span className="text-[15px] sm:text-xl font-black italic tracking-tight text-white leading-none tabular-nums drop-shadow-[0_1px_4px_rgba(0,0,0,0.4)]">
                        {currentTotalFinished}
                      </span>
                      <span className="text-[5.5px] sm:text-[7px] text-white/65 font-bold uppercase tracking-[0.08em] mt-0.5 leading-none truncate max-w-full">
                        Main
                      </span>
                    </div>

                    <div className="flex flex-col items-center justify-center px-0.5">
                      <span className="text-[15px] sm:text-xl font-black italic tracking-tight text-white leading-none tabular-nums drop-shadow-[0_1px_4px_rgba(0,0,0,0.4)]">
                        {currentWinRate}
                        <span className="text-[8px] sm:text-[10px] font-bold not-italic text-white/80">%</span>
                      </span>
                      <span className="text-[5.5px] sm:text-[7px] text-white/65 font-bold uppercase tracking-[0.08em] mt-0.5 leading-none truncate max-w-full">
                        Win Rate
                      </span>
                    </div>

                    <div className="flex flex-col items-center justify-center px-0.5">
                      <span className="text-[15px] sm:text-xl font-black italic tracking-tight text-white leading-none tabular-nums drop-shadow-[0_1px_4px_rgba(0,0,0,0.4)]">
                        {currentTotalGoals}
                      </span>
                      <span className="text-[5.5px] sm:text-[7px] text-white/65 font-bold uppercase tracking-[0.08em] mt-0.5 leading-none truncate max-w-full">
                        Gol
                      </span>
                    </div>

                    <div className="flex flex-col items-center justify-center px-0.5">
                      <span className="text-[15px] sm:text-xl font-black italic tracking-tight text-white leading-none tabular-nums drop-shadow-[0_1px_4px_rgba(0,0,0,0.4)]">
                        {currentConcededGoals}
                      </span>
                      <span className="text-[5.5px] sm:text-[7px] text-white/65 font-bold uppercase tracking-[0.08em] mt-0.5 leading-none truncate max-w-full">
                        Kebobolan
                      </span>
                    </div>
                  </div>

                  {/* Subtle Win Rate progress accent line */}
                  <div className="w-full h-[2px] rounded-full bg-white/15 overflow-hidden mt-1">
                    <div
                      className="h-full rounded-full bg-white/80 transition-all duration-500"
                      style={{ width: `${Math.min(100, Math.max(0, Number(currentWinRate) || 0))}%` }}
                    />
                  </div>

                </div>
              </div>
            </div>
            </ScrollReveal>

          </section>

          {/* PLAYERS GRID */}
          <section className="max-w-7xl mx-auto px-2 sm:px-6 lg:px-8">
            <ScrollReveal>
              <div className="mb-2.5 sm:mb-3.5 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h2 className="text-xs sm:text-sm font-black uppercase tracking-widest text-slate-900">
                    {currentTeamName} Players ({selectedSeason})
                  </h2>
                </div>
                <Link
                  href="/players"
                  className="text-[9px] sm:text-xs font-bold uppercase tracking-wider text-blue-600 hover:text-blue-800 flex items-center gap-0.5"
                >
                  Semua Pemain <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            </ScrollReveal>

            <div className="space-y-5 sm:space-y-8">
              {positionRows.map((row) => {
                if (row.players.length === 0) return null;
                return (
                  <div key={row.key} className="space-y-2 sm:space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-[10px] sm:text-xs font-black uppercase tracking-widest text-slate-700">
                        {row.label}
                      </h3>
                    </div>

                    <div
                      className="flex overflow-x-auto snap-x snap-mandatory gap-2.5 sm:gap-5 pb-1 no-scrollbar scroll-smooth"
                    >
                      {row.players.map((player: any) => (
                        <Link
                          key={player.id}
                          href={`/players/${player.slug}`}
                          className="group relative aspect-[4/5] lg:max-h-[480px] w-[calc((100%-10px)/2)] sm:w-[calc((100%-20px)/2)] shrink-0 snap-start rounded-xl sm:rounded-2xl overflow-hidden border border-slate-200 hover:border-blue-400 shadow-sm hover:shadow-md transition-all flex flex-col justify-end bg-slate-950"
                        >
                          {/* Latar Box Pemain */}
                          <img
                            src={playerCardBg}
                            alt="Player Card Background"
                            className="absolute inset-0 w-full h-full object-cover"
                          />

                          <img
                            src={(player.photoUrl && player.photoUrl !== '/playertemplate.webp') ? player.photoUrl : playerDefaultPhoto}
                            alt={player.name}
                            className="absolute inset-0 w-full h-full object-contain object-bottom group-hover:scale-105 transition-transform duration-500 z-10"
                          />
                          <div className="absolute inset-x-0 bottom-0 h-[38%] sm:h-[34%] player-card-scrim pointer-events-none z-10" />

                          <div className="relative z-20 p-2.5 sm:p-4 flex items-center gap-2 sm:gap-3">
                            <span className="jersey-number-gradient text-3xl sm:text-5xl md:text-6xl font-black font-mono leading-none shrink-0 drop-shadow-md">
                              {player.number}
                            </span>
                            <div className="min-w-0 space-y-0.5">
                              <h3 className="text-sm sm:text-xl md:text-2xl font-black text-white group-hover:text-sky-300 transition-colors uppercase leading-tight truncate">
                                {formatBoxDisplayName(player.name)}
                              </h3>
                              <p className="text-[7px] sm:text-[8px] md:text-[9px] text-sky-400/90 font-bold uppercase tracking-widest leading-none">
                                {normalizePos(player.position)}
                              </p>
                            </div>
                          </div>
                        </Link>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* TOP PERFORM SECTION */}
          <section className="max-w-7xl mx-auto px-2 sm:px-6 lg:px-8">
            <ScrollReveal>
              <div className="mb-2.5 sm:mb-3.5 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h2 className="text-xs sm:text-sm font-black uppercase tracking-widest text-slate-900">
                    TOP PERFORM ({selectedSeason})
                  </h2>
                </div>
                <Link
                  href={`/stats?tab=performance${selectedSeason ? `&season=${encodeURIComponent(selectedSeason)}` : ''}`}
                  className="text-[9px] sm:text-xs font-bold uppercase tracking-wider text-blue-600 hover:text-blue-800 flex items-center gap-0.5"
                >
                  Lihat Statistik <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            </ScrollReveal>

            <ScrollReveal delay={60}>
              <div className="space-y-2">
                <div className="divide-y divide-slate-200 border-t border-b border-slate-200">
                  {performancePlayers.map((player: any, rank: number) => {
                    const rankBadgeStyle: React.CSSProperties | undefined =
                      rank === 0
                        ? {
                            background: 'linear-gradient(135deg, #fde047 0%, #f59e0b 55%, #b45309 100%)',
                            color: '#1e1b08',
                            boxShadow: '0 2px 12px rgba(245, 158, 11, 0.45)',
                          }
                        : rank === 1
                        ? {
                            background: 'linear-gradient(135deg, #f8fafc 0%, #cbd5e1 55%, #64748b 100%)',
                            color: '#0f172a',
                            boxShadow: '0 2px 10px rgba(148, 163, 184, 0.4)',
                          }
                        : rank === 2
                        ? {
                            background: 'linear-gradient(135deg, #fdba74 0%, #ea580c 55%, #9a3412 100%)',
                            color: '#ffffff',
                            boxShadow: '0 2px 10px rgba(234, 88, 12, 0.38)',
                          }
                        : undefined;

                    return (
                      <Link
                        key={player.id}
                        href={`/players/${player.slug}`}
                        className="flex items-center justify-between py-2.5 sm:py-3 px-1 hover:bg-slate-50/40 transition-colors group"
                      >
                        <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
                          <span
                            style={rankBadgeStyle}
                            className={`w-7 h-7 rounded-full font-mono text-xs font-black flex items-center justify-center shrink-0 ${
                              rank > 2 ? 'bg-transparent text-slate-500' : ''
                            }`}
                          >
                            {rank + 1}
                          </span>
                          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full overflow-hidden border border-slate-200 shrink-0 bg-slate-100">
                            <img
                              src={(player.photoUrl && player.photoUrl !== '/playertemplate.webp') ? player.photoUrl : playerDefaultPhoto}
                              alt={player.name}
                              className="w-full h-full object-cover object-top scale-[1.35] origin-top"
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5 truncate">
                              <span className="text-blue-600 font-mono font-black">{player.number}</span>
                              <span className="truncate group-hover:text-blue-600 transition-colors">
                                {formatBoxDisplayName(player.name)}
                              </span>
                            </p>
                            <div className="flex items-center gap-2 mt-0.5">
                              <span className="text-[8px] sm:text-[9px] text-slate-500 font-bold uppercase tracking-wider">
                                {normalizePos(player.position)}
                              </span>
                              <span className="text-[8px] sm:text-[9px] text-slate-400 font-medium truncate">
                                • {player.goals} Gol • {player.assists} Ast • {player.appearances} Main
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0 pl-2">
                          <span className="text-base sm:text-xl font-black font-mono text-blue-600 leading-none">
                            {player.points}
                          </span>
                          <span className="text-[9px] sm:text-[10px] text-slate-500 block font-bold leading-none mt-0.5">
                            POIN
                          </span>
                        </div>
                      </Link>
                    );
                  })}

                  {performancePlayers.length === 0 && (
                    <div className="py-6 text-center text-xs text-slate-400">
                      Belum ada data performa pemain untuk Musim {selectedSeason}.
                    </div>
                  )}
                </div>

                <div className="pt-1 text-[9px] sm:text-[10px] text-slate-500 text-left font-medium">
                  * Poin = Gol (+5), Assist (+3), Tampil (+1), Tampil Tanpa Konfirmasi (0), Kartu Kuning (-1), Kartu Merah (-3)
                </div>
              </div>
            </ScrollReveal>
          </section>

          {/* LATEST NEWS GRID */}
          <section className="max-w-7xl mx-auto px-2 sm:px-6 lg:px-8">
            <ScrollReveal>
              <div className="mb-2.5 sm:mb-3.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h2 className="text-xs sm:text-sm font-black uppercase tracking-widest text-slate-900">
                    Berita Klub
                  </h2>
                </div>
                <Link
                  href="/articles"
                  className="text-[9px] sm:text-xs font-bold uppercase tracking-wider text-blue-600 hover:text-blue-800 flex items-center gap-0.5"
                >
                  Semua Berita <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            </ScrollReveal>

            <div
              className="-mx-2 sm:mx-0 flex overflow-x-auto snap-x snap-mandatory gap-0 sm:gap-5 pb-1 no-scrollbar scroll-smooth"
            >
              {articles.slice(0, 10).map((article: any) => (
                <Link
                  key={article.id}
                  href={`/articles/${article.slug}`}
                  className="group relative aspect-[4/5] w-[calc(100%/3)] sm:w-[calc((100%-40px)/3)] shrink-0 snap-start rounded-none sm:rounded-2xl overflow-hidden border-0 sm:border sm:border-slate-200 sm:hover:border-blue-400 shadow-none sm:shadow-sm sm:hover:shadow-md transition-all flex flex-col justify-end bg-slate-900"
                >
                  {/* Article Thumbnail Image */}
                  <img
                    src={getMainThumbnail(article.thumbnail)}
                    alt={article.title}
                    className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />

                  {/* Black Gradient Overlay from Bottom - Compact & Smooth Easing */}
                  <div className="absolute inset-x-0 bottom-0 h-[42%] sm:h-[38%] player-card-scrim pointer-events-none" />

                  {/* Title & Date Inside the Image Box */}
                  <div className="relative z-10 p-2 sm:p-4 space-y-0.5 sm:space-y-1">
                    <span className="text-[7px] sm:text-[10px] text-sky-300 font-bold block leading-none drop-shadow-xs">
                      {new Date(article.publishedAt).toLocaleDateString('id-ID', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </span>
                    <h3 className="text-[9px] sm:text-sm md:text-base font-black text-white group-hover:text-sky-300 transition-colors line-clamp-2 leading-tight drop-shadow-md">
                      {article.title}
                    </h3>
                  </div>
                </Link>
              ))}
            </div>
          </section>

        </div>
      )}

      {/* ═════════════════════════════════════════════════════════════
          TAB 2: SOCCER COMMUNITY (KHUSUS MEMBER KOMUNITAS)
         ═════════════════════════════════════════════════════════════ */}
      {isCommunityEnabled && clubMode === 'community' && (
        <div className="space-y-8 sm:space-y-16 animate-fadeIn">

          {/* FEATURED FUN MATCH SCORECARD (Hanya tampil jika ada LIVE atau UPCOMING) */}
          {nextFunMatch && (nextFunMatch.status === 'live' || nextFunMatch.status === 'scheduled') && (
          <section className="max-w-7xl mx-auto px-2 sm:px-6 lg:px-8 relative z-20">
            <ScrollReveal>
              <div className="mb-2.5 sm:mb-3.5 flex items-center gap-2">
                <h2 className="text-xs sm:text-sm font-black uppercase tracking-widest text-slate-900">
                  {nextFunMatch.status === 'live' ? 'LIVE' : 'UPCOMING'}
                </h2>
              </div>
            {nextFunMatch ? (
              <Link
                href={`/community/matches/${nextFunMatch.id}`}
                className="relative block group overflow-hidden p-3 sm:p-8 rounded-xl sm:rounded-2xl border border-slate-200/90 hover:border-amber-400/60 transition-all duration-300 cursor-pointer bg-white"
              >
                {/* Stadium Background */}
                <div
                  className="absolute inset-0 bg-cover bg-center transition-transform duration-700 ease-out group-hover:scale-105 pointer-events-none"
                  style={{ backgroundImage: `url('${matchCardBg}')` }}
                />
                {/* Subtle light overlay to ensure flawless contrast */}
                <div className="absolute inset-0 bg-white/20 pointer-events-none" />

                <div className="relative z-10">
                  <div className="flex items-center justify-between border-b border-slate-400/80 pb-2 sm:pb-4 mb-3 sm:mb-6">
                    {nextFunMatch.status === 'live' ? (
                      <span className="px-2.5 py-0.5 rounded-full bg-red-50/90 text-red-600 border border-red-200 text-[10px] sm:text-xs font-black uppercase tracking-wider animate-pulse flex items-center gap-1.5 backdrop-blur-xs">
                        <span className="w-2 h-2 rounded-full bg-red-600 animate-ping" /> LIVE FUN MATCH
                      </span>
                    ) : (
                      <h3 className="text-[10px] sm:text-sm font-black uppercase tracking-widest text-slate-900 group-hover:text-amber-600 transition-colors">
                        FUN MATCH
                      </h3>
                    )}
                    <span className="flex items-center gap-1.5 sm:gap-2">
                      <span className="text-[9px] sm:text-xs font-medium text-slate-600">
                        {formatWibDate(nextFunMatch.matchDate, { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })}
                      </span>
                      <span className="text-[9px] sm:text-xs font-bold px-2 py-0.5 sm:py-1 rounded-full bg-amber-50/90 text-amber-700 border border-amber-200 backdrop-blur-xs">
                        Matchday {nextFunMatch.matchday || 1}
                      </span>
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-1 sm:gap-6 items-center text-center">

                    {/* Team A */}
                    <div className="flex flex-col sm:flex-row items-center justify-center sm:justify-end gap-1 sm:gap-4">
                      <div className="order-2 sm:order-1 text-center sm:text-right">
                        <h4 className="text-[10px] sm:text-xl font-black text-slate-900 uppercase group-hover:text-amber-600 transition-colors drop-shadow-xs">
                          {nextFunMatch.teamAName}
                        </h4>
                      </div>
                      <div className="order-1 sm:order-2 w-8 h-8 sm:w-16 sm:h-16 rounded-2xl bg-blue-50/90 border border-blue-200 flex items-center justify-center text-blue-600 font-black text-sm sm:text-2xl shadow-sm backdrop-blur-xs">
                        A
                      </div>
                    </div>

                    {/* Score / VS */}
                    <div className="space-y-0.5 sm:space-y-2">
                      {nextFunMatch.status === 'finished' || (nextFunMatch.teamAScore !== null && nextFunMatch.teamBScore !== null) ? (
                        <>
                          <p className="text-[9px] sm:text-[11px] text-slate-500 font-medium uppercase">
                            {nextFunMatch.status === 'finished' ? 'FULL TIME' : nextFunMatch.status === 'live' ? 'LIVE' : 'SKOR'}
                          </p>
                          <div className="text-xl sm:text-5xl font-black font-mono text-amber-600 tracking-widest drop-shadow-xs">
                            {nextFunMatch.teamAScore ?? 0} : {nextFunMatch.teamBScore ?? 0}
                          </div>
                        </>
                      ) : (
                        <>
                          <p className="text-[9px] sm:text-[11px] text-slate-600 font-bold">
                            {formatWibTime(nextFunMatch.matchDate)}
                          </p>
                          <div className="inline-block px-2.5 sm:px-5 py-0.5 sm:py-2 rounded-lg sm:rounded-xl bg-amber-50/90 text-amber-700 font-black text-xs sm:text-2xl border border-amber-200 backdrop-blur-xs shadow-xs">
                            VS
                          </div>
                        </>
                      )}
                      <p className="text-[8px] sm:text-[10px] text-slate-600 font-medium truncate max-w-xs mx-auto drop-shadow-xs">{nextFunMatch.venue}</p>
                    </div>

                    {/* Team B */}
                    <div className="flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-1 sm:gap-4">
                      <div className="w-8 h-8 sm:w-16 sm:h-16 rounded-2xl bg-amber-50/90 border border-amber-200 flex items-center justify-center text-amber-600 font-black text-sm sm:text-2xl shadow-sm backdrop-blur-xs">
                        B
                      </div>
                      <div className="text-center sm:text-left">
                        <h4 className="text-[10px] sm:text-xl font-black text-slate-900 uppercase group-hover:text-amber-600 transition-colors drop-shadow-xs">
                          {nextFunMatch.teamBName}
                        </h4>
                      </div>
                    </div>

                  </div>

                  <MatchTimer
                    targetDate={nextFunMatch.matchDate}
                    status={nextFunMatch.status}
                    duration={nextFunMatch.duration || 60}
                    isLiveEnabled={true}
                  />
                </div>
              </Link>
            ) : (
              <div className="glass-panel p-6 sm:p-10 rounded-2xl border border-slate-200 bg-white text-center space-y-3 shadow-sm">
                <Sparkles className="w-8 h-8 text-amber-500 mx-auto animate-pulse" />
                <h3 className="text-base sm:text-lg font-black uppercase text-slate-900">Jadwal Fun Match Segera Dirilis</h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Fun match mingguan Soccer Community {currentTeamName} akan segera dijadwalkan oleh admin.
                </p>
              </div>
            )}
            </ScrollReveal>
          </section>
          )}

          {/* 3 PERTANDINGAN FUN MATCH TERAKHIR */}
          {recentFunMatches.length > 0 && (
            <section className="max-w-7xl mx-auto px-2 sm:px-6 lg:px-8">
              <ScrollReveal>
                <div className="mb-3 sm:mb-5 flex items-center gap-2">
                  <h2 className="text-xs sm:text-sm font-black uppercase tracking-widest text-slate-900">
                    3 Pertandingan Terakhir
                  </h2>
                </div>
              </ScrollReveal>
              <div className="space-y-2">
                {recentFunMatches.map((fm: any, idx: number) => (
                  <ScrollReveal key={fm.id} delay={idx * 110}>
                    <Link
                      href={`/community/matches/${fm.id}`}
                      className="block group glass-panel p-3 sm:p-8 rounded-xl sm:rounded-2xl border border-slate-200 hover:border-amber-400/60 shadow-md shadow-slate-200/50 hover:shadow-lg transition-all duration-300 cursor-pointer bg-white"
                    >
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2 sm:pb-4 mb-3 sm:mb-6">
                      <span className="text-[10px] sm:text-sm font-black uppercase tracking-widest px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-lg border bg-emerald-50 text-emerald-600 border-emerald-200">
                        SELESAI
                      </span>
                      <span className="flex items-center gap-1.5 sm:gap-2">
                        <span className="text-[9px] sm:text-xs font-medium text-slate-500">
                          {formatWibDate(fm.matchDate, { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })}
                        </span>
                        <span className="text-[9px] sm:text-xs font-bold px-2 py-0.5 sm:py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                          Matchday {fm.matchday || 1}
                        </span>
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-1 sm:gap-6 items-center text-center">
                      {/* Team A */}
                      <div className="flex flex-col sm:flex-row items-center justify-center sm:justify-end gap-1 sm:gap-4">
                        <div className="order-2 sm:order-1 text-center sm:text-right">
                          <h4 className="text-[10px] sm:text-xl font-black text-slate-900 uppercase group-hover:text-amber-600 transition-colors">
                            {fm.teamAName}
                          </h4>
                        </div>
                        <div className="order-1 sm:order-2 w-8 h-8 sm:w-16 sm:h-16 rounded-2xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600 font-black text-sm sm:text-2xl shadow-sm">
                          A
                        </div>
                      </div>

                      {/* Score */}
                      <div className="space-y-0.5 sm:space-y-2">
                        <p className="text-[9px] sm:text-[11px] text-slate-500 font-medium">FULL TIME</p>
                        <div className="text-xl sm:text-5xl font-black font-mono text-amber-600 tracking-widest">
                          {fm.teamAScore ?? 0} : {fm.teamBScore ?? 0}
                        </div>
                        <p className="text-[8px] sm:text-[10px] text-slate-500 truncate max-w-xs mx-auto">{fm.venue}</p>
                      </div>

                      {/* Team B */}
                      <div className="flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-1 sm:gap-4">
                        <div className="w-8 h-8 sm:w-16 sm:h-16 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 font-black text-sm sm:text-2xl shadow-sm">
                          B
                        </div>
                        <div className="text-center sm:text-left">
                          <h4 className="text-[10px] sm:text-xl font-black text-slate-900 uppercase group-hover:text-amber-600 transition-colors">
                            {fm.teamBName}
                          </h4>
                        </div>
                      </div>
                    </div>
                    </Link>
                  </ScrollReveal>
                ))}
              </div>
            </section>
          )}



          {/* SOCCER COMMUNITY MEMBERS SQUAD GRID - 4:5 EXACT LAYOUT */}
          <section className="max-w-7xl mx-auto px-2 sm:px-6 lg:px-8">
            <ScrollReveal>
              <div className="mb-2.5 sm:mb-3.5 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h2 className="text-xs sm:text-sm font-black uppercase tracking-widest text-slate-900">
                    Skuad Member Aktif
                  </h2>
                </div>
                <Link
                  href="/community"
                  className="text-[9px] sm:text-xs font-bold uppercase tracking-wider text-amber-600 hover:text-amber-800 flex items-center gap-0.5"
                >
                  Buka Portal Member <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            </ScrollReveal>

            {communityMembers.length === 0 ? (
              <ScrollReveal>
                <div className="text-center py-12 glass-panel rounded-2xl border border-slate-200 bg-white space-y-3 shadow-sm">
                  <Users className="w-8 h-8 text-slate-400 mx-auto" />
                  <p className="text-xs text-slate-500">Belum ada member komunitas terdaftar.</p>
                  <button
                    onClick={() => setShowRegModal(true)}
                    className="px-5 py-2 rounded-xl font-extrabold uppercase white-blue-btn text-xs"
                  >
                    Daftar Sekarang
                  </button>
                </div>
              </ScrollReveal>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-6">
                {communityMembers.map((member: any, idx: number) => (
                  <ScrollReveal key={member.id} delay={(idx % 3) * 100} className="w-full">
                    <Link
                      href={`/community/players/${member.id}`}
                      className="group relative aspect-[4/5] w-full rounded-xl sm:rounded-2xl overflow-hidden border border-slate-200 hover:border-amber-400 shadow-md card-glow-hover flex flex-col justify-end bg-slate-100"
                    >
                    {/* Member Photo */}
                    <img
                      src={(member.photoUrl && member.photoUrl !== '/playertemplate.webp') ? member.photoUrl : playerDefaultPhoto}
                      alt={member.fullName}
                      className="absolute inset-0 w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-500"
                    />

                    {/* Gradient Overlay */}
                    <div className="absolute inset-x-0 bottom-0 h-[38%] sm:h-[34%] player-card-scrim pointer-events-none z-10" />

                    {/* Bottom Info: Jersey Number & Name & Position */}
                    <div className="relative z-10 p-2.5 sm:p-4 flex items-center gap-2 sm:gap-3">
                      <span className="text-3xl sm:text-5xl md:text-6xl font-black font-mono text-amber-400 leading-none shrink-0 drop-shadow-md">
                        {member.jerseyNumber}
                      </span>
                      <div className="min-w-0 space-y-0.5">
                        <h3 className="text-sm sm:text-xl md:text-2xl font-black text-white group-hover:text-amber-300 transition-colors uppercase leading-tight">
                          {formatBoxDisplayName(member.nickname || member.fullName)}
                        </h3>
                        <p className="text-[7px] sm:text-[8px] md:text-[9px] text-amber-400/90 font-bold uppercase tracking-widest leading-none">
                          {normalizePos(member.position)}
                        </p>
                      </div>
                    </div>
                    </Link>
                  </ScrollReveal>
                ))}
              </div>
            )}
          </section>

          {/* JOIN COMMUNITY & LOGIN CTA SECTION */}
          <section className="max-w-7xl mx-auto px-2 sm:px-6 lg:px-8">
            <ScrollReveal>
              <div className="glass-panel p-6 sm:p-10 rounded-3xl border border-slate-200 bg-gradient-to-br from-amber-50/70 via-white to-blue-50/70 text-center space-y-6 shadow-md">
              <div className="space-y-2 max-w-xl mx-auto">
                <span className="text-[10px] font-black uppercase tracking-widest text-amber-600">
                  GABUNG SOCCER COMMUNITY
                </span>
                <h3 className="text-xl sm:text-3xl font-black uppercase text-slate-900">
                  Ingin Bergabung Bermain Bersama Kami?
                </h3>
                <p className="text-xs sm:text-sm text-slate-600">
                  Dapatkan pengalaman fun match mingguan, statistik resmi web, nomor punggung eksklusif, dan kesempatan ditarik bermain di Skuad Utama {currentTeamName}!
                </p>
              </div>

              <div className="flex flex-wrap justify-center gap-3">
                <button
                  onClick={() => setShowRegModal(true)}
                  className="px-6 py-3 rounded-xl font-extrabold uppercase white-blue-btn text-xs shadow-md shadow-blue-500/20"
                >
                  Daftar Jadi Member Sekarang
                </button>
                <button
                  onClick={() => setShowLoginModal(true)}
                  className="px-6 py-3 rounded-xl font-bold uppercase text-slate-800 bg-white border border-slate-300 hover:border-amber-500 hover:text-amber-600 transition-all text-xs shadow-xs"
                >
                  Login Portal Member
                </button>
                <Link
                  href="/community"
                  className="px-6 py-3 rounded-xl font-bold uppercase text-slate-600 hover:text-slate-900 bg-slate-100 border border-slate-200 text-xs"
                >
                  Lihat Detail Paket & Biaya →
                </Link>
              </div>
              </div>
            </ScrollReveal>
          </section>

        </div>
      )}

      {/* REGISTRATION & LOGIN MODALS */}
      {isCommunityEnabled && (
        <>
          <CommunityRegistrationModal
            isOpen={showRegModal}
            onClose={() => setShowRegModal(false)}
            onOpenLogin={() => {
              setShowRegModal(false);
              setShowLoginModal(true);
            }}
            onSuccess={() => {
              setShowRegModal(false);
              setMessage({
                type: 'success',
                text: 'Pendaftaran berhasil terkirim! Bukti pembayaran Anda sedang diverifikasi oleh admin (maksimal 1x24 jam). Akun & kata sandi akan dikonfirmasi via WhatsApp.',
              });
            }}
          />
          <CommunityLoginModal
            isOpen={showLoginModal}
            onClose={() => setShowLoginModal(false)}
            onOpenRegister={() => {
              setShowLoginModal(false);
              setShowRegModal(true);
            }}
            onSuccess={() => {
              setShowLoginModal(false);
              window.location.reload();
            }}
          />
        </>
      )}

    </div>
  );
}
