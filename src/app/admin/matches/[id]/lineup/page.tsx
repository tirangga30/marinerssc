'use client';

import React, { useState, useEffect, use, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft, Save, Plus, Edit, Trash2, CheckCircle2, Activity,
  Clock, Zap, Shield, Star, AlertCircle, GripVertical, X,
  UserCheck, Upload, Loader2, Play, Pause, RotateCcw, Flag, Users, UserPlus, UserX, Lock, Unlock,
  ChevronDown, ChevronUp
} from 'lucide-react';
import { formatWibDate, formatWibTime } from '@/lib/date';
import { resolvePlayerForSeason, resolveNonSquadMatchStatus } from '@/lib/seasonPlayer';
import { useSystemSetting } from '@/context/SystemSettingContext';
import {
  ManualMatchClock,
  MatchControlMode,
  computeManualClockSnapshot,
} from '@/lib/manualMatchClockUtils';

interface Player {
  id: string;
  name: string;
  number: number;
  position: string;
  photoUrl: string;
  status?: string;
  isGuest: boolean;
  guestMatchId?: string | null;
  seasonData?: any;
  seasons?: Array<{ id: string; name: string; year?: number }>;
  member?: {
    id: string;
    isPermanent: boolean;
    tier?: string;
  } | null;
}

interface MatchLineupInput {
  playerId: string;
  isStarter: boolean;
  pitchPosition: string;
  positionName: string;
  x?: number;
  y?: number;
}

interface PitchPlayer {
  playerId: string;
  x: number;
  y: number;
  positionName: string;
  pitchPosition: string;
}

interface MatchEventInput {
  playerId: string;
  assistPlayerId?: string;
  type: string;
  minute: number;
  description: string;
  createdAt?: string | Date;
}

const PITCH_POSITIONS = [
  { key: 'GK', fullLabel: 'Goalkeeper', x: 50, y: 88 },
  { key: 'LB', fullLabel: 'Left Back', x: 15, y: 70 },
  { key: 'CB1', fullLabel: 'Center Back 1', x: 36, y: 72 },
  { key: 'CB2', fullLabel: 'Center Back 2', x: 64, y: 72 },
  { key: 'RB', fullLabel: 'Right Back', x: 85, y: 70 },
  { key: 'CM1', fullLabel: 'Central Mid 1', x: 25, y: 50 },
  { key: 'CM2', fullLabel: 'Central Mid 2', x: 50, y: 48 },
  { key: 'CAM', fullLabel: 'Attacking Mid', x: 75, y: 50 },
  { key: 'LW', fullLabel: 'Left Winger', x: 15, y: 22 },
  { key: 'ST', fullLabel: 'Striker', x: 50, y: 14 },
  { key: 'RW', fullLabel: 'Right Winger', x: 85, y: 22 },
];

const isMatchTimeEvent = (type: string) => ['kickoff_1', 'kickoff_2', 'halftime', 'fulltime'].includes(type);
const isNoPlayerEvent = (type: string) =>
  type === 'opponent_goal' || type === 'opponent_own_goal' || type === 'opponent_penalty';

const EVENT_TYPES = [
  { value: 'goal',              label: 'Gol',                  color: '#22c55e' },
  { value: 'opponent_goal',     label: 'Gol Lawan',            color: '#ef4444' },
  { value: 'opponent_own_goal', label: 'Gol BD Lawan',         color: '#10b981' },
  { value: 'opponent_penalty',  label: 'Penalti Lawan',        color: '#e11d48' },
  { value: 'yellow_card',       label: 'Kartu Kuning',         color: '#eab308' },
  { value: 'red_card',          label: 'Kartu Merah',          color: '#ef4444' },
  { value: 'sub',               label: 'Pergantian',           color: '#38bdf8' },
  { value: 'gk_sub',            label: 'Ganti Kiper',          color: '#14b8a6' },
  { value: 'own_goal',          label: 'Gol Bunuh Diri',       color: '#f97316' },
  { value: 'penalty',           label: 'Penalti',              color: '#a855f7' },
  { value: 'halftime',          label: 'Halftime',             color: '#38bdf8' },
  { value: 'kickoff_2',         label: 'Kickoff Babak 2',      color: '#06b6d4' },
  { value: 'fulltime',          label: 'Fulltime',             color: '#38bdf8' },
];

const EventIcon = ({ type }: { type: string }) => {
  if (type === 'kickoff_1' || type === 'kickoff_2') {
    return <Play className="w-3.5 h-3.5 text-cyan-400 shrink-0 inline-block align-middle fill-cyan-400" />;
  }
  if (type === 'goal') {
    return <i className="fa-regular fa-futbol text-amber-400 shrink-0 inline-block align-middle" />;
  }
  if (type === 'opponent_goal') {
    return <i className="fa-regular fa-futbol text-rose-500 shrink-0 inline-block align-middle" />;
  }
  if (type === 'opponent_own_goal') {
    return <i className="fa-regular fa-futbol text-emerald-500 shrink-0 inline-block align-middle" />;
  }
  if (type === 'opponent_penalty') {
    return (
      <span className="relative inline-flex items-center shrink-0 align-middle mr-1">
        <i className="fa-regular fa-futbol text-rose-500 text-xs" />
        <span className="absolute -top-1.5 -right-2 w-3 h-3 rounded-full bg-rose-500 text-white font-black text-[7px] flex items-center justify-center leading-none shadow-xs">
          P
        </span>
      </span>
    );
  }
  if (type === 'own_goal') {
    return <i className="fa-regular fa-futbol text-red-500 shrink-0 inline-block align-middle" />;
  }
  if (type === 'penalty') {
    return (
      <span className="relative inline-flex items-center shrink-0 align-middle mr-1">
        <i className="fa-regular fa-futbol text-amber-400 text-xs" />
        <span className="absolute -top-1.5 -right-2 w-3 h-3 rounded-full bg-amber-400 text-slate-950 font-black text-[7px] flex items-center justify-center leading-none shadow-xs">
          P
        </span>
      </span>
    );
  }
  if (type === 'sub') {
    return <i className="fa-solid fa-right-left text-sky-400 shrink-0 inline-block align-middle" />;
  }
  if (type === 'gk_sub') {
    return <img src="/gk_gloves.png" alt="Kiper" className="w-3.5 h-3.5 object-contain shrink-0 inline-block align-middle" />;
  }
  if (type === 'yellow_card') {
    return <span className="w-2.5 h-3.5 bg-amber-400 rounded-[1px] inline-block shrink-0 align-middle shadow-xs border border-amber-300/40" title="Kartu Kuning" />;
  }
  if (type === 'second_yellow') {
    return (
      <span className="relative inline-flex items-center shrink-0 align-middle ml-1" title="Kartu Kuning 2x (Kartu Merah)">
        {/* Darker yellow card behind */}
        <span className="w-2.5 h-3.5 bg-amber-500 rounded-[1px] border border-amber-600/50 shadow-xs" style={{ transform: 'translate(-2px, -1px)' }} />
        {/* Red card in front */}
        <span className="w-2.5 h-3.5 bg-red-600 rounded-[1px] border border-red-400/40 shadow-xs absolute top-0 left-0" />
      </span>
    );
  }
  if (type === 'red_card') {
    return <span className="w-2.5 h-3.5 bg-red-600 rounded-[1px] inline-block shrink-0 align-middle shadow-xs border border-red-400/40" title="Kartu Merah" />;
  }
  if (type === 'halftime' || type === 'fulltime') {
    return <Clock className="w-3.5 h-3.5 text-sky-400 shrink-0 inline-block align-middle" />;
  }
  return null;
};

export default function MatchLineupBuilderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: matchId } = use(params);
  const router = useRouter();
  const { teamName, teamLogo, playerDefaultPhoto, isCommunityEnabled } = useSystemSetting();
  const defaultPlayerTemplate = playerDefaultPhoto || '/playertemplate.webp';

  const [players, setPlayers] = useState<Player[]>([]);
  const [matchData, setMatchData] = useState<any>(null);
  const [matchDetails, setMatchDetails] = useState({
    status: 'scheduled',
    formation: 'Belum Tersedia',
    homeScore: '',
    awayScore: '',
    duration: 60,
    extraTime: 0,
    isLiveEnabled: false,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  const [starters, setStarters] = useState<PitchPlayer[]>([]);
  const [benchPlayerIds, setBenchPlayerIds] = useState<string[]>([]);
  const [eventsList, setEventsList] = useState<MatchEventInput[]>([]);

  // Drag state
  const [dragPlayerId, setDragPlayerId] = useState<string | null>(null);
  const [dragFromPitch, setDragFromPitch] = useState<boolean>(false);

  const [newEvent, setNewEvent] = useState({
    playerId: '', assistPlayerId: '', type: 'goal', minute: '1', description: '',
  });

  const getManualEventMinute = (nowMs: number = Date.now()) => {
    if (!manualClock) return 1;
    const snap = computeManualClockSnapshot(manualClock, nowMs);
    return Math.max(1, Math.ceil(snap.totalSeconds / 60));
  };

  const getCurrentMatchMinute = () => {
    if (matchMode === 'manual') {
      return getManualEventMinute();
    }
    const ftEvent = eventsList.find((e) => e.type === 'fulltime');
    if (ftEvent) {
      return ftEvent.minute;
    }
    if (matchDetails.status === 'finished') {
      return matchDetails.duration || 60;
    }

    const htEvent = eventsList.find((e) => e.type === 'halftime');
    const k2Event = eventsList.find((e) => e.type === 'kickoff_2');

    if (htEvent && !k2Event) {
      return htEvent.minute;
    }

    const now = new Date().getTime();
    const matchStartMs = matchData?.matchDate ? new Date(matchData.matchDate).getTime() : now;

    if (k2Event) {
      const k2Time = k2Event.createdAt ? new Date(k2Event.createdAt).getTime() : now;
      const elapsedMin = Math.floor((now - k2Time) / 60000);
      const halfDur = Math.floor((matchDetails.duration || 60) / 2);
      const startMin = k2Event.minute || (halfDur + 1);
      return startMin + elapsedMin;
    }

    if (now < matchStartMs) return 1;
    let elapsed = Math.floor((now - matchStartMs) / 60000) + 1;
    return elapsed;
  };

  // Manual Match Mode & Clock State
  const [matchMode, setMatchMode] = useState<MatchControlMode>('live');
  const [manualClock, setManualClock] = useState<ManualMatchClock | null>(null);
  const [clockBusy, setClockBusy] = useState(false);
  const [manualSetMinInput, setManualSetMinInput] = useState('0');
  const [manualClockTick, setManualClockTick] = useState<number>(Date.now());

  useEffect(() => {
    if (matchMode !== 'manual') return;
    const t = setInterval(() => setManualClockTick(Date.now()), 1000);
    return () => clearInterval(t);
  }, [matchMode]);

  useEffect(() => {
    if (matchMode === 'manual' && ['halftime', 'kickoff_2', 'fulltime'].includes(newEvent.type)) {
      setNewEvent((prev) => ({ ...prev, type: 'goal' }));
    }
  }, [matchMode, newEvent.type]);

  const manualSnap = React.useMemo(() => {
    if (!manualClock || matchMode !== 'manual') return null;
    return computeManualClockSnapshot(manualClock, manualClockTick);
  }, [manualClock, matchMode, manualClockTick]);

  const handleManualClockAction = async (
    action: string,
    extra: Record<string, any> = {}
  ) => {
    setClockBusy(true);
    try {
      const res = await fetch(`/api/matches/${matchId}/clock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          duration: matchDetails.duration,
          ...extra,
        }),
      });
      const data = await res.json();
      if (res.ok && data.clock) {
        setManualClock(data.clock);
        setManualClockTick(Date.now());
        if (Array.isArray(data.events)) {
          setEventsList(
            data.events.map((e: any) => ({
              playerId: e.playerId,
              assistPlayerId: e.assistPlayerId || undefined,
              type: e.type,
              minute: e.minute,
              description: e.description || '',
              createdAt: e.createdAt,
            }))
          );
        }
        if (data.clock.mode === 'manual') {
          const snap = computeManualClockSnapshot(data.clock);
          setMatchDetails((prev) => ({
            ...prev,
            status: snap.effectiveStatus,
            isLiveEnabled: true,
          }));
          setManualSetMinInput(String(snap.minute));
        }
      } else {
        alert(data.error || 'Gagal memperbarui waktu manual');
      }
    } catch (err: any) {
      alert(err?.message || 'Gagal menghubungi server');
    } finally {
      setClockBusy(false);
    }
  };

  const handleMatchModeChange = async (nextMode: MatchControlMode) => {
    setMatchMode(nextMode);
    setMatchDetails((prev) => ({
      ...prev,
      isLiveEnabled: nextMode !== 'non_live',
    }));
    await handleManualClockAction('set_mode', { mode: nextMode });
  };

  // Mobile Screen Lock, Collapsible Roster & Touch Drag for Tactical Pitch
  const [isPitchScrollLocked, setIsPitchScrollLocked] = useState(false);
  const [isRosterOpenMobile, setIsRosterOpenMobile] = useState(true);
  const [touchDraggingPlayerId, setTouchDraggingPlayerId] = useState<string | null>(null);
  const pitchRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isPitchScrollLocked) return;
    const prevOverflow = document.body.style.overflow;
    const prevTouchAction = document.body.style.touchAction;
    document.body.style.overflow = 'hidden';
    document.body.style.touchAction = 'none';
    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.style.touchAction = prevTouchAction;
    };
  }, [isPitchScrollLocked]);

  const handleStarterTouchMove = (playerId: string, e: React.TouchEvent) => {
    const touch = e.touches[0];
    const pitchEl = pitchRef.current;
    if (!touch || !pitchEl) return;
    if (isPitchScrollLocked || touchDraggingPlayerId === playerId) {
      e.stopPropagation();
    }
    const rect = pitchEl.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = Math.max(4, Math.min(96, ((touch.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(4, Math.min(96, ((touch.clientY - rect.top) / rect.height) * 100));
    setStarters((prev) =>
      prev.map((s) => (s.playerId === playerId ? { ...s, x, y } : s))
    );
  };

  // Real-time Scoreboard live timer state for Admin Lineup Builder
  const [liveTimerDisplay, setLiveTimerDisplay] = useState<{
    phase: string;
    text: string;
    boxText: string | null;
  }>({ phase: 'BELUM KICKOFF', text: '00:00', boxText: null });

  useEffect(() => {
    if (!matchDetails.isLiveEnabled) return;

    const updateAdminTimer = () => {
      const ht = eventsList.find((e) => e.type === 'halftime');
      const k2 = eventsList.find((e) => e.type === 'kickoff_2');
      const ft = eventsList.find((e) => e.type === 'fulltime');

      if (ft || matchDetails.status === 'finished') {
        setLiveTimerDisplay({ phase: 'FULL TIME', text: '00:00', boxText: 'FULLTIME' });
        return;
      }
      if (ht && !k2) {
        setLiveTimerDisplay({ phase: 'HALFTIME', text: '00:00', boxText: 'HALFTIME' });
        return;
      }

      const nowMs = new Date().getTime();
      const matchStartMs = matchData?.matchDate ? new Date(matchData.matchDate).getTime() : nowMs;

      if (nowMs < matchStartMs) {
        setLiveTimerDisplay({ phase: 'BELUM KICKOFF', text: '00:00', boxText: null });
        return;
      }

      let totalSec = 0;
      let phaseLabel = 'BABAK 1';

      if (k2) {
        phaseLabel = 'BABAK 2';
        const k2Time = k2.createdAt ? new Date(k2.createdAt).getTime() : nowMs;
        const elapsedSec = Math.max(0, Math.floor((nowMs - k2Time) / 1000));
        const halfDur = Math.floor((matchDetails.duration || 60) / 2);
        const k2BaseSec = ((k2.minute || (halfDur + 1)) - 1) * 60;
        totalSec = k2BaseSec + elapsedSec;
      } else {
        phaseLabel = 'BABAK 1';
        totalSec = Math.max(0, Math.floor((nowMs - matchStartMs) / 1000));
      }

      const m = Math.floor(totalSec / 60);
      const s = totalSec % 60;
      const formatted = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;

      setLiveTimerDisplay({
        phase: phaseLabel,
        text: formatted,
        boxText: null,
      });
    };

    updateAdminTimer();
    const timer = setInterval(updateAdminTimer, 1000);
    return () => clearInterval(timer);
  }, [matchDetails.isLiveEnabled, matchDetails.duration, matchDetails.status, matchData?.matchDate, eventsList]);

  const [activeTab, setActiveTab] = useState<'lineup' | 'events'>('lineup');
  const [rosterTab, setRosterTab] = useState<'main' | 'members' | 'guests'>('main');
  const [communityMembers, setCommunityMembers] = useState<any[]>([]);
  const [matchAttendances, setMatchAttendances] = useState<any[]>([]);
  const [invitingMemberId, setInvitingMemberId] = useState<string | null>(null);

  const [editingGuestPlayer, setEditingGuestPlayer] = useState<Player | null>(null);
  const [showNonSquadModal, setShowNonSquadModal] = useState(false);
  const [nonSquadReasons, setNonSquadReasons] = useState<Record<string, string>>({});

  const openAddGuestModal = () => {
    setEditingGuestPlayer(null);
    setGuestFormData({ name: '', number: '', position: 'FORWARD', photoUrl: defaultPlayerTemplate });
    setShowGuestModal(true);
  };

  const openEditGuestModal = (player: Player) => {
    setEditingGuestPlayer(player);
    setGuestFormData({
      name: player.name,
      number: player.number.toString(),
      position: player.position,
      photoUrl: (player.photoUrl && player.photoUrl !== '/playertemplate.webp') ? player.photoUrl : defaultPlayerTemplate,
    });
    setShowGuestModal(true);
  };

  const [showGuestModal, setShowGuestModal] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [addingGuest, setAddingGuest] = useState(false);
  const [guestFormData, setGuestFormData] = useState({
    name: '',
    number: '',
    position: 'FORWARD',
    photoUrl: defaultPlayerTemplate,
  });

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    const formData = new FormData();
    formData.append('file', file);
    formData.append('folder', 'players');
    formData.append('position', guestFormData.position);
    formData.append('number', guestFormData.number);
    formData.append('playerName', guestFormData.name);

    try {
      const res = await fetch('/api/upload', { method: 'POST', body: formData });
      if (res.ok) {
        const data = await res.json();
        setGuestFormData({ ...guestFormData, photoUrl: data.url });
      } else {
        alert('Gagal mengunggah gambar');
      }
    } catch {
      alert('Terjadi kesalahan saat mengunggah');
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteGuest = async (playerId: string, playerName: string) => {
    if (!confirm(`Hapus pemain loan ${playerName}?`)) return;
    try {
      const res = await fetch(`/api/players/${playerId}`, { method: 'DELETE' });
      if (res.ok) {
        setPlayers((prev) => prev.filter((p) => p.id !== playerId));
        // Remove from pitch or bench if they were there
        setStarters((prev) => prev.filter((p) => p.playerId !== playerId));
        setBenchPlayerIds((prev) => prev.filter((id) => id !== playerId));
      } else {
        alert('Gagal menghapus pemain');
      }
    } catch (e) {
      console.error(e);
    }
  };

  const posNameMap: Record<string, string> = {
    'GK': 'Goalkeeper',
    'DF': 'Defender',
    'MF': 'Midfielder',
    'FW': 'Forward',
    'GOALKEEPER': 'Goalkeeper',
    'DEFENDER': 'Defender',
    'MIDFIELDER': 'Midfielder',
    'FORWARD': 'Forward',
  };

  const formatPosition = (pos: string) => {
    if (!pos) return '';
    const upper = pos.toUpperCase();
    if (posNameMap[upper]) return posNameMap[upper];
    if (posNameMap[pos]) return posNameMap[pos];
    return pos.charAt(0).toUpperCase() + pos.slice(1).toLowerCase();
  };

  const handleAddGuest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!guestFormData.name.trim() || !guestFormData.number) return;
    setAddingGuest(true);
    try {
      const url = editingGuestPlayer ? `/api/players/${editingGuestPlayer.id}` : '/api/players';
      const method = editingGuestPlayer ? 'PUT' : 'POST';

      const isDefault =
        !guestFormData.photoUrl ||
        guestFormData.photoUrl === defaultPlayerTemplate ||
        guestFormData.photoUrl === '/playertemplate.webp';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...guestFormData,
          photoUrl: isDefault ? '/playertemplate.webp' : guestFormData.photoUrl,
          isGuest: true,
          guestMatchId: editingGuestPlayer ? (editingGuestPlayer.guestMatchId || null) : matchId,
        })
      });
      if (res.ok) {
        const savedPlayer = await res.json();
        if (editingGuestPlayer) {
          setPlayers((prev) => prev.map((p) => (p.id === savedPlayer.id ? savedPlayer : p)));
        } else {
          setPlayers((prev) => [...prev, savedPlayer]);
          if (hasAttendanceSystem) {
            try {
              await fetch(`/api/admin/matches/${matchId}/attendance`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  action: 'ADD_SQUAD_PLAYER',
                  playerId: savedPlayer.id,
                }),
              });
              const attRes = await fetch(`/api/admin/matches/${matchId}/attendance`);
              if (attRes.ok) {
                const attData = await attRes.json();
                if (attData.attendances) setMatchAttendances(attData.attendances);
              }
            } catch (errAtt) {
              console.warn('Failed to auto-confirm new guest player attendance:', errAtt);
            }
          }
        }
        setShowGuestModal(false);
        setEditingGuestPlayer(null);
        setGuestFormData({ name: '', number: '', position: 'FORWARD', photoUrl: defaultPlayerTemplate });
      } else {
        const err = await res.json();
        alert(err.error || 'Gagal menyimpan pemain loan');
      }
    } catch (e) {
      console.error(e);
      alert('Terjadi kesalahan jaringan');
    } finally {
      setAddingGuest(false);
    }
  };

  const handleInviteMember = async (memberId: string) => {
    setInvitingMemberId(memberId);
    try {
      const res = await fetch(`/api/admin/matches/${matchId}/attendance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'INVITE_MEMBER', memberId }),
      });
      if (res.ok) {
        const [attRes, pRes] = await Promise.all([
          fetch(`/api/admin/matches/${matchId}/attendance`),
          fetch('/api/players?matchId=' + matchId),
        ]);
        const attData = await attRes.json();
        const pData = await pRes.json();
        if (attData.attendances) setMatchAttendances(attData.attendances);
        if (pData) setPlayers(Array.isArray(pData) ? pData.map((p: any) => resolvePlayerForSeason(p, matchData?.seasonName)) : pData);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setInvitingMemberId(null);
    }
  };

  useEffect(() => {
    async function loadData() {
      try {
        const [playersRes, matchRes, attRes, memRes, clockRes] = await Promise.all([
          fetch('/api/players?matchId=' + matchId),
          fetch(`/api/matches/${matchId}`),
          fetch(`/api/admin/matches/${matchId}/attendance`),
          fetch('/api/admin/members?status=ACTIVE'),
          fetch(`/api/matches/${matchId}/clock`, { cache: 'no-store' }).catch(() => null),
        ]);
        if (!playersRes.ok || !matchRes.ok) throw new Error('Gagal fetch data');

        const playersData = await playersRes.json();
        const matchInfo = await matchRes.json();
        const attData = attRes.ok ? await attRes.json() : null;
        const memData = memRes.ok ? await memRes.json() : null;
        const clockData = clockRes && clockRes.ok ? await clockRes.json() : null;

        if (clockData?.clock) {
          setManualClock(clockData.clock);
          setMatchMode(clockData.clock.mode as MatchControlMode);
          const snap = computeManualClockSnapshot(clockData.clock);
          setManualSetMinInput(String(snap.minute));
        } else {
          setMatchMode(matchInfo.isLiveEnabled === false ? 'non_live' : 'live');
        }

        const resolvedPlayers = Array.isArray(playersData)
          ? playersData.map((p: any) => resolvePlayerForSeason(p, matchInfo.seasonName))
          : playersData;

        setPlayers(resolvedPlayers);
        setMatchData(matchInfo);
        if (attData?.attendances) {
          setMatchAttendances(attData.attendances);
          const rMap: Record<string, string> = {};
          attData.attendances.forEach((att: any) => {
            if (att.playerId && att.declineReason) {
              rMap[att.playerId] = att.declineReason;
            }
          });
          setNonSquadReasons(rMap);
        }
        if (memData?.members) setCommunityMembers(memData.members);

        setMatchDetails({
          status: matchInfo.status || 'scheduled',
          formation: matchInfo.formation || 'Belum Tersedia',
          homeScore: matchInfo.homeScore !== null ? matchInfo.homeScore.toString() : '',
          awayScore: matchInfo.awayScore !== null ? matchInfo.awayScore.toString() : '',
          duration: matchInfo.duration || 60,
          extraTime: matchInfo.extraTime || 0,
          isLiveEnabled: Boolean(matchInfo.isLiveEnabled),
        });

        if (matchInfo.lineups?.length > 0) {
          const sArr: PitchPlayer[] = [];
          const bIds: string[] = [];
          matchInfo.lineups.forEach((l: any) => {
            if (l.isStarter) {
              let cx = l.x, cy = l.y;
              if (cx == null || cy == null) {
                const preset = PITCH_POSITIONS.find(p => p.key === l.pitchPosition);
                if (preset) { cx = preset.x; cy = preset.y; }
                else { cx = 50; cy = 50; }
              }
              sArr.push({ playerId: l.playerId, x: cx, y: cy, pitchPosition: l.pitchPosition, positionName: l.positionName });
            }
            else bIds.push(l.playerId);
          });
          setStarters(sArr);
          setBenchPlayerIds(bIds);
        }

        if (matchInfo.events?.length > 0) {
          setEventsList(
            matchInfo.events.map((e: any) => ({
              playerId: e.playerId,
              assistPlayerId: e.assistPlayerId || '',
              type: e.type,
              minute: e.minute,
              description: e.description || '',
              createdAt: e.createdAt ? new Date(e.createdAt) : undefined,
            }))
          );
        }
      } catch (err) {
        console.error('Gagal memuat data:', err);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [matchId]);

  /* ─── Drag helpers ─── */
  const handleDragStart = (playerId: string, fromPitch: boolean, e?: React.DragEvent) => {
    setDragPlayerId(playerId);
    setDragFromPitch(fromPitch);
    if (e?.dataTransfer) {
      e.dataTransfer.setData('text/plain', playerId);
      e.dataTransfer.effectAllowed = 'move';
    }
  };

  const handleDropOnPitch = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const pId = dragPlayerId || e.dataTransfer?.getData('text/plain');
    if (!pId) return;

    const rect = e.currentTarget.getBoundingClientRect();
    let x = ((e.clientX - rect.left) / rect.width) * 100;
    let y = ((e.clientY - rect.top) / rect.height) * 100;

    if (!dragFromPitch && starters.length >= 11) {
      alert('Gagal! Maksimal hanya boleh ada 11 pemain (starter) di lapangan.');
      setDragPlayerId(null);
      setDragFromPitch(false);
      return;
    }

    x = Math.max(0, Math.min(100, x));
    y = Math.max(0, Math.min(100, y));

    setStarters((prev) => {
      const filtered = prev.filter((p) => p.playerId !== pId);

      let posName = 'Midfielder';
      let pKey = 'CM';
      if (y > 70) { posName = 'Defender'; pKey = 'CB'; }
      else if (y > 85) { posName = 'Goalkeeper'; pKey = 'GK'; }
      else if (y < 30) { posName = 'Attacker'; pKey = 'ST'; }

      const existing = prev.find((p) => p.playerId === pId);
      if (existing) {
        posName = existing.positionName;
        pKey = existing.pitchPosition;
      }

      return [...filtered, { playerId: pId, x, y, positionName: posName, pitchPosition: pKey }];
    });

    if (!dragFromPitch) {
      setBenchPlayerIds((prev) => prev.filter((id) => id !== pId));
    }
    setDragPlayerId(null);
    setDragFromPitch(false);
  };

  const handleDropOnBench = (e?: React.DragEvent) => {
    const pId = dragPlayerId || e?.dataTransfer?.getData('text/plain');
    if (!pId) return;
    if (dragFromPitch) {
      setStarters((prev) => prev.filter((p) => p.playerId !== pId));
    }
    setBenchPlayerIds((prev) =>
      prev.includes(pId) ? prev : [...prev, pId]
    );
    setDragPlayerId(null);
    setDragFromPitch(false);
  };

  const handleDropOnRoster = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const pId = dragPlayerId || e.dataTransfer?.getData('text/plain');
    if (!pId) return;
    setStarters((prev) => prev.filter((p) => p.playerId !== pId));
    setBenchPlayerIds((prev) => prev.filter((id) => id !== pId));
    setDragPlayerId(null);
    setDragFromPitch(false);
  };

  const removeStarter = (playerId: string) => {
    setStarters((prev) => prev.filter((p) => p.playerId !== playerId));
  };

  const removeBenchPlayer = (playerId: string) => {
    setBenchPlayerIds((prev) => prev.filter((id) => id !== playerId));
  };

  const handleScoreChange = (type: 'home' | 'away', val: string) => {
    setMatchDetails(prev => {
      let parsedVal = val;
      if (val !== '' && parseInt(val) < 0) parsedVal = '0';
      return {
        ...prev,
        [type === 'home' ? 'homeScore' : 'awayScore']: parsedVal,
      };
    });
  };

  const manualScoreSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const persistManualLiveChanges = async (overrides: {
    events?: MatchEventInput[];
    homeScore?: string;
    awayScore?: string;
    status?: string;
  } = {}) => {
    if (manualScoreSaveTimerRef.current) {
      clearTimeout(manualScoreSaveTimerRef.current);
      manualScoreSaveTimerRef.current = null;
    }
    const lineupsPayload: MatchLineupInput[] = [];
    starters.forEach((s) => {
      lineupsPayload.push({
        playerId: s.playerId,
        isStarter: true,
        pitchPosition: s.pitchPosition,
        positionName: s.positionName,
        x: s.x,
        y: s.y,
      });
    });
    benchPlayerIds.forEach((pId) => {
      lineupsPayload.push({ playerId: pId, isStarter: false, pitchPosition: 'SUB', positionName: 'Cadangan' });
    });

    const nextEvents = overrides.events ?? eventsList;
    const nextHome = overrides.homeScore !== undefined ? overrides.homeScore : matchDetails.homeScore;
    const nextAway = overrides.awayScore !== undefined ? overrides.awayScore : matchDetails.awayScore;
    const nextStatus = overrides.status ?? getEffectiveStatus();

    try {
      await fetch(`/api/matches/${matchId}/lineup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lineups: lineupsPayload,
          events: nextEvents,
          status: nextStatus,
          formation: matchDetails.formation,
          homeScore: nextHome,
          awayScore: nextAway,
          duration: matchDetails.duration,
          isLiveEnabled: true,
          matchMode: 'manual',
          nonSquadReasons,
        }),
      });
    } catch (err) {
      console.warn('Auto-sync manual live update failed:', err);
    }
  };

  const stepManualScore = (side: 'home' | 'away', delta: number) => {
    const currentHome =
      matchDetails.homeScore === '' || matchDetails.homeScore === null ? 0 : Math.max(0, parseInt(matchDetails.homeScore, 10) || 0);
    const currentAway =
      matchDetails.awayScore === '' || matchDetails.awayScore === null ? 0 : Math.max(0, parseInt(matchDetails.awayScore, 10) || 0);
    const nextHome = String(side === 'home' ? Math.max(0, currentHome + delta) : currentHome);
    const nextAway = String(side === 'away' ? Math.max(0, currentAway + delta) : currentAway);

    setMatchDetails((prev) => ({
      ...prev,
      homeScore: nextHome,
      awayScore: nextAway,
    }));

    if (manualScoreSaveTimerRef.current) {
      clearTimeout(manualScoreSaveTimerRef.current);
    }
    manualScoreSaveTimerRef.current = setTimeout(() => {
      persistManualLiveChanges({ homeScore: nextHome, awayScore: nextAway });
    }, 350);
  };

  const getPlayerById = (id?: string) => {
    if (!id || id === 'unknown' || id === 'unknown-player') {
      return { id: 'unknown-player', name: 'Tidak Diketahui', number: 0, position: '-' } as any;
    }
    return players.find((p) => p.id === id);
  };

  // Analisis anomali urutan pergantian pemain (Starter mulai di lapangan, re-entry diperbolehkan asal keluar/merah dulu baru masuk/hijau)
  const analyzeSubEvents = (list: MatchEventInput[]) => {
    const starterSet = new Set(starters.map((s) => s.playerId));
    const onPitch = new Map<string, boolean>();
    starterSet.forEach((id) => onPitch.set(id, true));

    const anomaliesByRef = new Map<MatchEventInput, string[]>();
    const indexedSubs = list
      .map((ev, origIdx) => ({ ev, origIdx }))
      .filter((x) => x.ev.type === 'sub')
      .sort((a, b) => (a.ev.minute - b.ev.minute) || (a.origIdx - b.origIdx));

    for (const { ev } of indexedSubs) {
      const reasons: string[] = [];
      const inId = ev.playerId;
      const outId = ev.assistPlayerId || '';
      const inName = getPlayerById(inId)?.name || 'Pemain Masuk';
      const outName = outId ? (getPlayerById(outId)?.name || 'Pemain Keluar') : '';

      if (inId && onPitch.get(inId) === true) {
        if (starterSet.has(inId)) {
          reasons.push(`${inName} sedang bermain (Starting/di lapangan), harus KELUAR (merah) dulu sebelum bisa MASUK (hijau) lagi`);
        } else {
          reasons.push(`${inName} sudah berada di lapangan (hijau 2x berturut-turut tanpa keluar/merah dulu)`);
        }
      }
      if (outId && onPitch.get(outId) !== true) {
        reasons.push(`${outName} sedang di cadangan / tidak di lapangan, tidak bisa langsung KELUAR (merah)`);
      }

      if (reasons.length > 0) {
        anomaliesByRef.set(ev, reasons);
      }

      if (inId) onPitch.set(inId, true);
      if (outId) onPitch.set(outId, false);
    }

    return anomaliesByRef;
  };

  const subAnomaliesMap = analyzeSubEvents(eventsList);

  const previewSubAnomaly = (() => {
    if (newEvent.type !== 'sub' || !newEvent.playerId || !newEvent.assistPlayerId) return null;
    if (newEvent.playerId === newEvent.assistPlayerId) {
      return { reasons: ['Pemain masuk dan pemain keluar tidak boleh orang yang sama.'], canAutoSwap: false };
    }
    const candidate: MatchEventInput = {
      playerId: newEvent.playerId,
      assistPlayerId: newEvent.assistPlayerId,
      type: 'sub',
      minute: matchMode === 'manual' ? getManualEventMinute(manualClockTick) : (parseInt(newEvent.minute) || 0),
      description: '',
    };
    const resNormal = analyzeSubEvents([...eventsList, candidate]);
    const normalReasons = resNormal.get(candidate) || [];
    if (normalReasons.length === 0) return null;

    const swapped: MatchEventInput = {
      ...candidate,
      playerId: newEvent.assistPlayerId,
      assistPlayerId: newEvent.playerId,
    };
    const resSwapped = analyzeSubEvents([...eventsList, swapped]);
    const swappedReasons = resSwapped.get(swapped) || [];
    return {
      reasons: normalReasons,
      canAutoSwap: swappedReasons.length === 0,
    };
  })();

  const addEvent = () => {
    const isTimeEv = isMatchTimeEvent(newEvent.type);
    const isNoPlayerEv = isNoPlayerEvent(newEvent.type);
    if (!isTimeEv && !isNoPlayerEv && !newEvent.playerId) {
      alert('Pilih pemain untuk event ini');
      return;
    }

    if (newEvent.type === 'sub' && !newEvent.assistPlayerId) {
      alert('Pilih pemain yang digantikan (keluar) untuk event pergantian pemain');
      return;
    }

    if (newEvent.type === 'gk_sub' && !newEvent.assistPlayerId) {
      alert('Pilih kiper yang digantikan untuk event pergantian kiper');
      return;
    }

    let targetPlayerId = newEvent.playerId;
    let targetAssistPlayerId = newEvent.assistPlayerId;
    const resolvedMinute = matchMode === 'manual' ? getManualEventMinute() : (parseInt(newEvent.minute) || 0);

    if (newEvent.type === 'sub') {
      if (targetPlayerId === targetAssistPlayerId) {
        alert('Pemain masuk dan pemain keluar tidak boleh sama!');
        return;
      }
      const candidate: MatchEventInput = {
        playerId: targetPlayerId,
        assistPlayerId: targetAssistPlayerId,
        type: 'sub',
        minute: resolvedMinute,
        description: '',
      };
      const checkNormal = analyzeSubEvents([...eventsList, candidate]);
      const normalIssues = checkNormal.get(candidate) || [];

      if (normalIssues.length > 0) {
        const swapped: MatchEventInput = {
          ...candidate,
          playerId: targetAssistPlayerId,
          assistPlayerId: targetPlayerId,
        };
        const checkSwapped = analyzeSubEvents([...eventsList, swapped]);
        const swappedClean = (checkSwapped.get(swapped) || []).length === 0;

        const inName = getPlayerById(targetPlayerId)?.name || 'Pemain A';
        const outName = getPlayerById(targetAssistPlayerId)?.name || 'Pemain B';

        if (swappedClean) {
          const shouldSwap = confirm(
            `⚠️ PERINGATAN PERGANTIAN KEMUNGKINAN TERBALIK!\n\n` +
            `• ${normalIssues.join('\n• ')}\n\n` +
            `Klik OK untuk OTOMATIS MENUKAR:\n` +
            `Masuk (Hijau): ${outName}  ↔  Keluar (Merah): ${inName}\n\n` +
            `Klik Cancel untuk batal dan cek ulang manual.`
          );
          if (!shouldSwap) return;
          const tmp = targetPlayerId;
          targetPlayerId = targetAssistPlayerId;
          targetAssistPlayerId = tmp;
        } else {
          const forceAdd = confirm(
            `⚠️ PERINGATAN ANOMALI PERGANTIAN PEMAIN!\n\n` +
            `• ${normalIssues.join('\n• ')}\n\n` +
            `Pastikan tidak ada simbol HIJAU pertama pada Starter atau HIJAU 2x berturut-turut tanpa MERAH dulu.\n\n` +
            `Klik Cancel untuk perbaiki (disarankan), atau OK jika tetap ingin mencatat event ini.`
          );
          if (!forceAdd) return;
        }
      }
    }

    if (isNoPlayerEv) {
      targetPlayerId = 'unknown-player';
    } else if (!targetPlayerId && isTimeEv) {
      targetPlayerId = players[0]?.id || '';
    }

    let finalType = newEvent.type;

    // Otomatis ubah menjadi second_yellow (Kartu Kuning 2x / Merah) jika pemain sudah memiliki kartu kuning
    if (newEvent.type === 'yellow_card') {
      const existingYellow = eventsList.some(
        (e) => e.playerId === targetPlayerId && (e.type === 'yellow_card' || e.type === 'second_yellow')
      );
      if (existingYellow) {
        finalType = 'second_yellow';
      }
    }

    if (newEvent.type === 'red_card' || finalType === 'second_yellow') {
      const existingRed = eventsList.some(
        (e) => e.playerId === targetPlayerId && (e.type === 'red_card' || e.type === 'second_yellow')
      );
      if (existingRed) {
        alert('Gagal! Pemain ini sudah menerima kartu merah.');
        return;
      }
    }

    if (
      newEvent.type === 'goal' ||
      newEvent.type === 'penalty' ||
      newEvent.type === 'opponent_own_goal' ||
      newEvent.type === 'own_goal' ||
      newEvent.type === 'opponent_goal' ||
      newEvent.type === 'opponent_penalty'
    ) {
      const isHome = matchData?.isHome;
      const teamScoreStr = isHome ? matchDetails.homeScore : matchDetails.awayScore;
      const opponentScoreStr = isHome ? matchDetails.awayScore : matchDetails.homeScore;
      const teamScore = parseInt(teamScoreStr) || 0;
      const opponentScore = parseInt(opponentScoreStr) || 0;

      if (newEvent.type === 'goal' || newEvent.type === 'penalty' || newEvent.type === 'opponent_own_goal') {
        const currentTeamGoals = eventsList.filter(
          (e) => e.type === 'goal' || e.type === 'penalty' || e.type === 'opponent_own_goal'
        ).length;
        if (currentTeamGoals >= teamScore) {
          alert(`Gagal! Jumlah gol ${teamName || 'tim'} melebihi skor yang diinputkan.`);
          return;
        }
      }

      if (newEvent.type === 'own_goal' || newEvent.type === 'opponent_goal' || newEvent.type === 'opponent_penalty') {
        const currentOpponentGoals = eventsList.filter(
          (e) => e.type === 'own_goal' || e.type === 'opponent_goal' || e.type === 'opponent_penalty'
        ).length;
        if (currentOpponentGoals >= opponentScore) {
          alert('Gagal! Jumlah gol lawan melebihi skor lawan yang diinputkan.');
          return;
        }
      }
    }

    if (finalType === 'fulltime') {
      setMatchDetails((prev) => ({ ...prev, status: 'finished' }));
    }

    const keepAssist = finalType === 'goal' || finalType === 'sub' || finalType === 'gk_sub';
    const keepDescription =
      matchMode !== 'manual' && finalType !== 'sub' && finalType !== 'gk_sub' && !isNoPlayerEvent(finalType);

    const nextEvents: MatchEventInput[] = [
      ...eventsList,
      {
        playerId: targetPlayerId,
        assistPlayerId: keepAssist ? (targetAssistPlayerId || undefined) : undefined,
        type: finalType,
        minute: resolvedMinute,
        description: keepDescription ? newEvent.description : '',
        createdAt: new Date(),
      },
    ];
    setEventsList(nextEvents);
    const defaultNextMin = matchMode === 'manual' || matchDetails.isLiveEnabled ? String(getCurrentMatchMinute()) : '1';
    setNewEvent({ playerId: '', assistPlayerId: '', type: 'goal', minute: defaultNextMin, description: '' });

    if (matchMode === 'manual') {
      persistManualLiveChanges({ events: nextEvents });
    }
  };

  const handleDeleteEvent = (indexToDelete: number) => {
    const evToDelete = eventsList[indexToDelete];
    const updatedEvents = eventsList.filter((_, i) => i !== indexToDelete);
    setEventsList(updatedEvents);

    let nextStatusForSync = matchDetails.status;
    if (evToDelete?.type === 'fulltime') {
      const hasRemainingFT = updatedEvents.some((e) => e.type === 'fulltime');
      if (!hasRemainingFT) {
        if (matchMode === 'manual') {
          nextStatusForSync = 'live';
          setMatchDetails((prev) => ({ ...prev, status: 'live' }));
        } else {
          const start = matchData?.matchDate ? new Date(matchData.matchDate).getTime() : 0;
          const now = new Date().getTime();
          const durationMs = (matchDetails.duration || 60) * 60 * 1000;
          const end = start + durationMs;

          if (matchDetails.isLiveEnabled !== false) {
            setMatchDetails((prev) => ({ ...prev, status: now >= start ? 'live' : 'scheduled' }));
          } else {
            setMatchDetails((prev) => ({
              ...prev,
              status: (now >= start && now <= end) ? 'live' : (now > end ? 'finished' : 'scheduled'),
            }));
          }
        }
      }
    }

    if (matchMode === 'manual') {
      persistManualLiveChanges({ events: updatedEvents, status: nextStatusForSync });
    }
  };

  const getEffectiveStatus = () => {
    const hasFulltime = eventsList.some((e) => e.type === 'fulltime');
    if (hasFulltime) return 'finished';
    if (matchMode === 'manual') {
      if (manualClock) {
        return computeManualClockSnapshot(manualClock).effectiveStatus;
      }
      return matchDetails.status || 'scheduled';
    }
    if (!matchData?.matchDate) return 'scheduled';

    const start = new Date(matchData.matchDate).getTime();
    if (isNaN(start)) return 'scheduled';
    const now = new Date().getTime();

    if (now < start) return 'scheduled';

    if (matchDetails.isLiveEnabled !== false) {
      return 'live';
    } else {
      const durationMs = (matchDetails.duration || 60) * 60 * 1000;
      const end = start + durationMs;
      if (now >= end) return 'finished';
      return 'live';
    }
  };

  const handleSaveAll = async () => {
    setSaving(true);
    const lineupsPayload: MatchLineupInput[] = [];
    starters.forEach((s) => {
      lineupsPayload.push({
        playerId: s.playerId,
        isStarter: true,
        pitchPosition: s.pitchPosition,
        positionName: s.positionName,
        x: s.x,
        y: s.y
      });
    });
    benchPlayerIds.forEach((pId) => {
      lineupsPayload.push({ playerId: pId, isStarter: false, pitchPosition: 'SUB', positionName: 'Cadangan' });
    });

    const effectiveStatus = getEffectiveStatus();

    try {
      const res = await fetch(`/api/matches/${matchId}/lineup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lineups: lineupsPayload,
          events: eventsList,
          status: effectiveStatus,
          formation: matchDetails.formation,
          homeScore: matchDetails.homeScore,
          awayScore: matchDetails.awayScore,
          duration: matchDetails.duration,
          isLiveEnabled: matchMode !== 'non_live',
          matchMode,
          nonSquadReasons,
        }),
      });
      if (res.ok) {
        setMatchDetails((prev) => ({ ...prev, status: effectiveStatus }));
        setSaveSuccess(true);
        setTimeout(() => {
          setSaveSuccess(false);
          router.refresh();
        }, 2000);
      } else {
        const errJson = await res.json().catch(() => ({}));
        alert(`Gagal menyimpan lineup: ${errJson.error || res.statusText}`);
      }
    } catch (err: any) {
      alert(`Terjadi kesalahan jaringan: ${err?.message || err}`);
    }
    finally { setSaving(false); }
  };

  const starterCount = starters.length;
  const pitchedIds = new Set(starters.map((s) => s.playerId));
  const benchSet = new Set(benchPlayerIds);
  const availablePlayers = players.filter((p) => !pitchedIds.has(p.id) && !benchSet.has(p.id));

  const getPosWeight = (pos: string): number => {
    const p = (pos || '').toUpperCase();
    if (p === 'GK' || p === 'GOALKEEPER') return 1;
    if (p === 'DF' || p === 'DEFENDER' || p.includes('CB') || p.includes('LB') || p.includes('RB')) return 2;
    if (p === 'MF' || p === 'MIDFIELDER' || p.includes('CM') || p.includes('CAM') || p.includes('CDM')) return 3;
    if (p === 'FW' || p === 'FORWARD' || p.includes('ST') || p.includes('LW') || p.includes('RW')) return 4;
    return 5;
  };

  const sortRosterList = (list: Player[]) => {
    return [...list].sort((a, b) => {
      const wA = getPosWeight(a.position);
      const wB = getPosWeight(b.position);
      if (wA !== wB) return wA - wB;
      return a.number - b.number;
    });
  };

  useEffect(() => {
    if (isCommunityEnabled === false && rosterTab === 'members') {
      setRosterTab('main');
    }
  }, [isCommunityEnabled, rosterTab]);

  const isInviteMode = matchData?.sendWhatsAppInvite !== false;
  const hasAttendanceSystem =
    isInviteMode &&
    matchAttendances.some(
      (a) =>
        a.status === 'CONFIRMED' ||
        a.status === 'INVITED' ||
        Boolean(a.invitedAt) ||
        Boolean(a.declinedAt)
    );
  const confirmedPlayerIds = new Set(
    matchAttendances
      .filter((a) => a.status === 'CONFIRMED' && Boolean(a.playerId))
      .map((a) => a.playerId!)
  );

  const isInactiveOrInjuredPlayer = (p: Player) => {
    const st = (p.status || '').trim().toLowerCase();
    return st === 'inactive' || st === 'injured' || st === 'cedera';
  };

  const hasAnySeasonRoster = players.some(
    (p) => !p.isGuest && Array.isArray(p.seasons) && p.seasons.length > 0
  );

  const isEligibleMainSquadPlayer = (p: Player) => {
    if (p.isGuest || (p.member && !p.member.isPermanent)) return false;

    if ((matchData?.seasonName || matchData?.seasonId) && hasAnySeasonRoster) {
      const isAttended = matchAttendances.some((a) => a.playerId === p.id);
      const inThisSeason =
        Array.isArray(p.seasons) &&
        p.seasons.some(
          (s: any) =>
            (matchData.seasonName && s.name === matchData.seasonName) ||
            (matchData.seasonId && s.id === matchData.seasonId)
        );
      if (!inThisSeason && !isAttended) return false;
    }

    return true;
  };

  const isMatchFinished = getEffectiveStatus() === 'finished';

  const mainSquadAvailable = sortRosterList(
    availablePlayers.filter((p) => {
      if (!isEligibleMainSquadPlayer(p)) return false;
      if (isInactiveOrInjuredPlayer(p)) return false;
      if (hasAttendanceSystem && !isMatchFinished) {
        return confirmedPlayerIds.has(p.id);
      }
      return true;
    })
  );
  const guestPlayersAvailable = sortRosterList(
    availablePlayers.filter((p) => {
      if (!p.isGuest) return false;
      if (isInactiveOrInjuredPlayer(p)) return false;
      if (hasAttendanceSystem && !isMatchFinished) {
        return confirmedPlayerIds.has(p.id);
      }
      return true;
    })
  );

  // Pemain Luar Skuad: Semua pemain skuad utama musim ini (bukan loan) yang TIDAK masuk starting dan TIDAK masuk cadangan.
  // Termasuk pemain yang tidak di-invite, yang berhalangan hadir, maupun yang tidak masuk line-up match ini.
  const nonSquadPlayers = sortRosterList(
    players.filter((p) => {
      if (pitchedIds.has(p.id)) return false;
      if (benchSet.has(p.id)) return false;
      return isEligibleMainSquadPlayer(p);
    })
  );

  const activeMatchPlayerIds = new Set([...pitchedIds, ...benchSet]);
  const matchPlayers = players.filter((p) => activeMatchPlayerIds.has(p.id));

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center space-y-4">
          <div className="w-14 h-14 border-4 border-sky-500/30 border-t-sky-400 rounded-full animate-spin mx-auto" />
          <p className="text-sky-400 font-bold uppercase tracking-widest text-sm">Memuat Lineup Builder...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen">

      {/* ═══ TOP STICKY HEADER ═══ */}
      <div className="sticky top-0 z-40 border-b border-slate-200 backdrop-blur-xl bg-white/90">
        <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
          <Link
            href="/admin/matches"
            className="inline-flex items-center gap-1.5 text-xs font-bold uppercase text-slate-600 hover:text-blue-700 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Manajemen Pertandingan</span>
            <span className="sm:hidden">Kembali</span>
          </Link>

          <div className="flex items-center gap-2">
            <div className={`px-3 py-1 rounded-full text-[10px] font-black uppercase border transition-colors ${starterCount === 11
                ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                : 'bg-blue-50 border-blue-200 text-blue-700'
              }`}>
              {starterCount}/11 Starter
            </div>

            {/* Tombol Navigasi Status Pemain Luar Skuad (Disamping Kiri Tombol Simpan) */}
            <button
              type="button"
              onClick={() => setShowNonSquadModal(true)}
              className="px-3 sm:px-4 py-2 rounded-xl font-extrabold uppercase text-xs flex items-center gap-2 border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 transition-all shadow-xs cursor-pointer"
              title="Atur status pemain yang tidak masuk skuad (misal: Cedera, Akumulasi Kartu, Izin, dll)"
            >
              <UserX className="w-4 h-4 text-amber-600" />
              <span className="hidden sm:inline">Status Luar Skuad</span>
              <span className="sm:hidden">Luar Skuad</span>
              {Object.values(nonSquadReasons).filter((r) => r && r.trim() !== '' && r.trim() !== 'Tidak terdaftar' && r.trim() !== 'Tidak masuk skuad').length > 0 && (
                <span className="w-4 h-4 rounded-full bg-amber-500 text-white font-black text-[9px] flex items-center justify-center font-mono">
                  {Object.values(nonSquadReasons).filter((r) => r && r.trim() !== '' && r.trim() !== 'Tidak terdaftar' && r.trim() !== 'Tidak masuk skuad').length}
                </span>
              )}
            </button>

            <button
              onClick={handleSaveAll}
              disabled={saving || saveSuccess}
              className={`px-5 py-2 rounded-xl font-extrabold uppercase text-xs flex items-center gap-2 shadow-lg transition-all disabled:opacity-70 cursor-pointer ${saveSuccess
                  ? 'bg-emerald-600 text-white shadow-emerald-600/25'
                  : 'bg-blue-600 hover:bg-blue-500 text-white shadow-blue-600/25'
                }`}
            >
              {saving ? (
                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : saveSuccess ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              {saveSuccess ? 'Tersimpan!' : saving ? 'Menyimpan...' : 'Simpan'}
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 py-5 space-y-5">

        {/* ═══ SCOREBOARD ═══ */}
        <div className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 flex flex-col items-center justify-center gap-4 relative overflow-hidden shadow-xs">
          <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-transparent via-blue-500 to-transparent opacity-50" />
          <div className="text-[10px] uppercase font-bold text-slate-500 tracking-widest text-center flex flex-col items-center gap-1.5">
            <span className="text-slate-900 font-black tracking-wider text-xs">{matchData?.competition ? matchData.competition : 'Pertandingan'}</span>
            {matchData?.matchDate && (
              <span className="flex items-center gap-1.5 text-xs font-bold text-blue-700 bg-blue-50 px-3 py-1 rounded-full border border-blue-200 shadow-inner my-0.5">
                <Clock className="w-3.5 h-3.5 text-blue-600" />
                {formatWibDate(matchData.matchDate, {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })} • {formatWibTime(matchData.matchDate)}
              </span>
            )}
            <div className="flex flex-wrap items-center justify-center gap-3 bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700">
              <label className="flex items-center gap-1.5 cursor-pointer">
                Waktu Laga:
                <select
                  value={matchDetails.duration}
                  onChange={e => setMatchDetails(prev => ({ ...prev, duration: parseInt(e.target.value) || 60 }))}
                  className="bg-white border border-slate-300 text-slate-900 rounded px-2 py-0.5 text-center outline-none focus:border-blue-500 text-xs"
                  title="Waktu Laga (menit)"
                >
                  {[10, 20, 30, 40, 50, 60, 70, 80, 90].map(val => (
                    <option key={val} value={val}>{val} menit</option>
                  ))}
                </select>
              </label>

              <span className="text-slate-400 hidden sm:inline">|</span>

              <label className="flex items-center gap-1.5 cursor-pointer">
                Mode Pertandingan:
                <select
                  value={matchMode}
                  onChange={e => handleMatchModeChange(e.target.value as MatchControlMode)}
                  className="bg-white border border-slate-300 text-slate-900 rounded px-2 py-0.5 text-center outline-none focus:border-blue-500 text-xs"
                  title="Pilih Mode Pertandingan"
                >
                  <option value="live">Live Score (Otomatis)</option>
                  <option value="non_live">Non Live Score</option>
                  <option value="manual">Manual (Full Kontrol Admin)</option>
                </select>
              </label>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-6 justify-center w-full max-w-3xl px-1">
            {/* Home Team */}
            <div className="flex-1 flex flex-col sm:flex-row items-center justify-end gap-1.5 sm:gap-4 text-center sm:text-right min-w-0">
              <span className="font-bold uppercase text-slate-900 text-[11px] sm:text-lg line-clamp-2 sm:line-clamp-1 order-2 sm:order-1 max-w-[110px] sm:max-w-none">
                {(matchData?.isHome ? (teamName || 'TEAM') : matchData?.opponentName)?.toUpperCase()}
              </span>
              <img
                src={matchData?.isHome ? (teamLogo || '/defaultteam.webp') : (matchData?.opponentLogo || '/defaultteam.webp')}
                alt="Home"
                className="w-10 sm:w-16 h-10 sm:h-16 object-contain drop-shadow-md order-1 sm:order-2 shrink-0"
              />
            </div>

            {/* Score Inputs */}
            {matchMode === 'manual' ? (
              <div className="flex items-center gap-3 sm:gap-5 bg-slate-100 px-3.5 sm:px-6 py-2.5 sm:py-3.5 rounded-2xl border border-slate-200 shadow-inner shrink-0">
                {/* Home Score Stepper */}
                <div className="flex flex-col items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => stepManualScore('home', 1)}
                    aria-label="Tambah skor kandang"
                    className="w-14 sm:w-18 h-9 sm:h-10 rounded-xl bg-white hover:bg-blue-50 active:scale-95 border border-slate-200 text-slate-700 hover:text-blue-600 flex items-center justify-center transition-all cursor-pointer shadow-2xs"
                  >
                    <ChevronUp className="w-5 h-5 sm:w-6 sm:h-6 stroke-[2.5]" />
                  </button>
                  <span className="min-w-[3.5rem] sm:min-w-[4.5rem] py-0.5 text-slate-900 text-4xl sm:text-5xl font-black font-mono text-center leading-none select-none">
                    {matchDetails.homeScore === '' ? '0' : matchDetails.homeScore}
                  </span>
                  <button
                    type="button"
                    onClick={() => stepManualScore('home', -1)}
                    aria-label="Kurangi skor kandang"
                    className="w-14 sm:w-18 h-9 sm:h-10 rounded-xl bg-white hover:bg-rose-50 active:scale-95 border border-slate-200 text-slate-700 hover:text-rose-600 flex items-center justify-center transition-all cursor-pointer shadow-2xs"
                  >
                    <ChevronDown className="w-5 h-5 sm:w-6 sm:h-6 stroke-[2.5]" />
                  </button>
                </div>

                <span className="text-slate-400 font-black text-3xl sm:text-4xl leading-none select-none">:</span>

                {/* Away Score Stepper */}
                <div className="flex flex-col items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => stepManualScore('away', 1)}
                    aria-label="Tambah skor tamu"
                    className="w-14 sm:w-18 h-9 sm:h-10 rounded-xl bg-white hover:bg-blue-50 active:scale-95 border border-slate-200 text-slate-700 hover:text-blue-600 flex items-center justify-center transition-all cursor-pointer shadow-2xs"
                  >
                    <ChevronUp className="w-5 h-5 sm:w-6 sm:h-6 stroke-[2.5]" />
                  </button>
                  <span className="min-w-[3.5rem] sm:min-w-[4.5rem] py-0.5 text-slate-900 text-4xl sm:text-5xl font-black font-mono text-center leading-none select-none">
                    {matchDetails.awayScore === '' ? '0' : matchDetails.awayScore}
                  </span>
                  <button
                    type="button"
                    onClick={() => stepManualScore('away', -1)}
                    aria-label="Kurangi skor tamu"
                    className="w-14 sm:w-18 h-9 sm:h-10 rounded-xl bg-white hover:bg-rose-50 active:scale-95 border border-slate-200 text-slate-700 hover:text-rose-600 flex items-center justify-center transition-all cursor-pointer shadow-2xs"
                  >
                    <ChevronDown className="w-5 h-5 sm:w-6 sm:h-6 stroke-[2.5]" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 sm:gap-3 bg-slate-100 px-2 sm:px-4 py-1.5 sm:py-3 rounded-xl border border-slate-200 shadow-inner shrink-0 relative group">
                {matchData?.matchDate && new Date() < new Date(matchData.matchDate) && (
                  <div className="absolute -top-10 left-1/2 -translate-x-1/2 whitespace-nowrap bg-amber-500 text-slate-950 text-[10px] font-bold px-3 py-1.5 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-10 shadow-xl">
                    Skor belum bisa diisi (Laga Belum Dimulai)
                  </div>
                )}
                <input
                  type="number"
                  min="0"
                  placeholder="-"
                  value={matchDetails.homeScore}
                  onChange={(e) => handleScoreChange('home', e.target.value)}
                  disabled={matchData?.matchDate && new Date() < new Date(matchData.matchDate)}
                  className="w-9 sm:w-14 bg-transparent text-slate-900 text-xl sm:text-4xl font-black font-mono text-center outline-none focus:text-blue-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  title={matchData?.matchDate && new Date() < new Date(matchData.matchDate) ? "Skor baru bisa diisi setelah jam laga terlewati" : "Skor Kandang"}
                />
                <span className="text-slate-400 font-bold text-lg sm:text-2xl">-</span>
                <input
                  type="number"
                  min="0"
                  placeholder="-"
                  value={matchDetails.awayScore}
                  onChange={(e) => handleScoreChange('away', e.target.value)}
                  disabled={matchData?.matchDate && new Date() < new Date(matchData.matchDate)}
                  className="w-9 sm:w-14 bg-transparent text-slate-900 text-xl sm:text-4xl font-black font-mono text-center outline-none focus:text-blue-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  title={matchData?.matchDate && new Date() < new Date(matchData.matchDate) ? "Skor baru bisa diisi setelah jam laga terlewati" : "Skor Tamu"}
                />
              </div>
            )}

            {/* Away Team */}
            <div className="flex-1 flex flex-col sm:flex-row items-center justify-start gap-1.5 sm:gap-4 text-center sm:text-left min-w-0">
              <img
                src={!matchData?.isHome ? (teamLogo || '/defaultteam.webp') : (matchData?.opponentLogo || '/defaultteam.webp')}
                alt="Away"
                className="w-10 sm:w-16 h-10 sm:h-16 object-contain drop-shadow-md order-1 shrink-0"
              />
              <span className="font-bold uppercase text-slate-900 text-[11px] sm:text-lg line-clamp-2 sm:line-clamp-1 order-2 max-w-[110px] sm:max-w-none">
                {(!matchData?.isHome ? (teamName || 'TEAM') : matchData?.opponentName)?.toUpperCase()}
              </span>
            </div>
          </div>

          {/* ── KONTROL WAKTU MANUAL (Play / Stop / HT / Babak 2 / FT / Set Menit) ── */}
          {matchMode === 'manual' && (
            <div className="w-full max-w-xl mt-1 p-3 rounded-2xl bg-slate-50 border border-blue-200/80 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                      manualSnap?.isRunning ? 'bg-red-500 animate-ping' : 'bg-slate-400'
                    }`}
                  />
                  <span className="text-[10px] font-black uppercase tracking-widest text-blue-700">
                    {manualSnap?.babakLabel || 'BELUM MULAI'}
                  </span>
                  <span className="text-slate-300">|</span>
                  <span className="text-base sm:text-lg font-black font-mono text-slate-900">
                    {manualSnap?.timeString || '00:00'}
                  </span>
                  <span
                    className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded ${
                      manualSnap?.isRunning
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {manualSnap?.isRunning ? 'BERJALAN' : 'BERHENTI'}
                  </span>
                </div>

                {/* Atur Menit Manual */}
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-bold text-slate-500 uppercase">Menit:</span>
                  <input
                    type="number"
                    min="0"
                    max="180"
                    value={manualSetMinInput}
                    onChange={(e) => setManualSetMinInput(e.target.value)}
                    className="w-14 px-2 py-1 rounded-lg bg-white border border-slate-300 text-xs font-mono font-bold text-center text-slate-900"
                  />
                  <button
                    type="button"
                    disabled={clockBusy}
                    onClick={() =>
                      handleManualClockAction('set_time', {
                        minutes: parseInt(manualSetMinInput, 10) || 0,
                        seconds: 0,
                      })
                    }
                    className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-bold uppercase cursor-pointer disabled:opacity-50"
                  >
                    Set
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {manualSnap?.isRunning ? (
                  <button
                    type="button"
                    disabled={clockBusy}
                    onClick={() => handleManualClockAction('pause')}
                    className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-[11px] font-black uppercase flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    <Pause className="w-3.5 h-3.5 fill-current" /> Stop / Pause
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={clockBusy}
                    onClick={() => handleManualClockAction('play')}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black uppercase flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" /> Play Waktu
                  </button>
                )}

                <button
                  type="button"
                  disabled={clockBusy}
                  onClick={() => handleManualClockAction('halftime')}
                  className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-[10px] font-black uppercase cursor-pointer disabled:opacity-50"
                >
                  Halftime
                </button>

                <button
                  type="button"
                  disabled={clockBusy}
                  onClick={() => handleManualClockAction('second_half')}
                  className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-blue-700 border border-blue-200 text-[10px] font-black uppercase cursor-pointer disabled:opacity-50"
                >
                  Babak 2
                </button>

                <button
                  type="button"
                  disabled={clockBusy}
                  onClick={() => handleManualClockAction('fulltime')}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-[10px] font-black uppercase flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Flag className="w-3 h-3" /> Full Time
                </button>

                <button
                  type="button"
                  disabled={clockBusy}
                  onClick={() => {
                    if (confirm('Reset waktu manual kembali ke 00:00 (Belum Mulai)?')) {
                      handleManualClockAction('reset');
                    }
                  }}
                  className="px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[10px] font-black uppercase flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <RotateCcw className="w-3 h-3" /> Reset
                </button>
              </div>
            </div>
          )}

          {/* Realtime Timer display for Auto Live Score mode */}
          {matchMode === 'live' && matchDetails.isLiveEnabled && (
            <div className="flex flex-col items-center justify-center gap-1 mt-1">
              <div className="flex items-center gap-1.5 bg-slate-100 px-3 py-1 rounded-full border border-slate-200 shadow-inner">
                <span className="w-2 h-2 rounded-full bg-red-500 animate-ping shrink-0" />
                <span className="text-[10px] font-black text-blue-700 uppercase tracking-widest">{liveTimerDisplay.phase}</span>
                <span className="text-slate-400">|</span>
                {liveTimerDisplay.boxText ? (
                  <span className="text-xs font-black font-mono text-amber-600 animate-pulse">{liveTimerDisplay.boxText}</span>
                ) : (
                  <span className="text-xs font-black font-mono text-red-600">{liveTimerDisplay.text}</span>
                )}
              </div>
            </div>
          )}

          <p className="text-[9px] font-bold px-2.5 py-1 rounded mt-0.5 bg-blue-50 text-blue-700 border border-blue-200">
            {(() => {
              const st = getEffectiveStatus();
              if (st === 'finished') {
                if (matchDetails.homeScore === '' || matchDetails.awayScore === '' || matchDetails.homeScore === null || matchDetails.awayScore === null) {
                  return 'SKOR BELUM DIINPUT';
                }
                return 'Laga Selesai (Full Time)';
              }
              if (st === 'live') return 'Laga Sedang Berlangsung';
              return 'Laga Belum Dimulai';
            })()}
          </p>
        </div>

        {/* ═══ MOBILE TABS ═══ */}
        <div className="flex lg:hidden gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200">
          {(['lineup', 'events'] as const).map((tab) => (
            <button key={tab} onClick={() => setActiveTab(tab)}
              className={`flex-1 py-2 rounded-lg text-[11px] font-bold uppercase transition-all ${activeTab === tab ? 'bg-blue-600 text-white shadow-md' : 'text-slate-600 hover:text-slate-900'
                }`}>
              {tab === 'lineup' ? <><Shield className="w-3 h-3 inline mr-1" />Susunan Pemain</> : <><Zap className="w-3 h-3 inline mr-1" />Event ({eventsList.length})</>}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">

          {/* ═══════════════════════════════════
              LEFT COLUMN: PITCH + BENCH
          ════════════════════════════════════ */}
          <div className={`lg:col-span-7 space-y-4 ${activeTab === 'events' ? 'hidden lg:block' : ''}`}>

            {/* ─── DRAG HINT ─── */}
            <p className="text-[10px] text-slate-600 font-medium flex items-center gap-1.5">
              <GripVertical className="w-3 h-3 text-slate-400" />
              Seret pemain dari daftar ke posisi di lapangan • Seret antar posisi untuk menukar • Lepas ke area bench untuk keluarkan
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

              {/* ── FOOTBALL PITCH (Direct White Lines - No Outer Box) ── */}
              <div>
                {/* Pitch Header Controls */}
                <div className="py-1 px-1 flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Shield className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    <span className="text-xs font-black uppercase text-slate-900">Lapangan</span>
                    <input
                      type="text"
                      placeholder="Formasi (2-3-2)"
                      value={matchDetails.formation}
                      onChange={(e) => setMatchDetails({ ...matchDetails, formation: e.target.value })}
                      className="w-16 sm:w-20 bg-white border border-slate-300 text-slate-900 text-[10px] font-mono font-bold text-center rounded px-1 py-0.5 outline-none focus:border-blue-500 transition-colors ml-2"
                    />
                  </div>

                  {/* Khusus Mobile: Tombol Gembok untuk Mengunci Pergerakan Layar saat Atur Lineup */}
                  <button
                    type="button"
                    onClick={() => setIsPitchScrollLocked((prev) => !prev)}
                    title={isPitchScrollLocked ? 'Buka Kunci Layar' : 'Kunci Pergerakan Layar'}
                    aria-label={isPitchScrollLocked ? 'Buka Kunci Layar' : 'Kunci Pergerakan Layar'}
                    className={`md:hidden inline-flex items-center justify-center w-8 h-7 rounded-lg border transition-all cursor-pointer shrink-0 ${
                      isPitchScrollLocked
                        ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-sm'
                        : 'bg-white text-slate-600 border-slate-300 hover:border-blue-400'
                    }`}
                  >
                    {isPitchScrollLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                  </button>
                </div>

                {/* Pitch area — Modern Solid White-Grey Pitch */}
                <div
                  ref={pitchRef}
                  onContextMenu={(e) => e.preventDefault()}
                  className={`relative w-full select-none rounded-2xl overflow-hidden shadow-xs border-2 transition-colors bg-slate-100 ${
                    isPitchScrollLocked ? 'border-amber-400 touch-none' : 'border-slate-300'
                  }`}
                  style={{
                    paddingBottom: '115%',
                    WebkitTouchCallout: 'none',
                    WebkitUserSelect: 'none',
                  }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={handleDropOnPitch}
                >
                  {/* SVG Pitch Lines */}
                  <svg className="absolute inset-0 w-full h-full" viewBox="0 0 100 115" preserveAspectRatio="none">
                    <rect x="2" y="2" width="96" height="111" rx="0.5" fill="none" stroke="rgba(100,116,139,0.5)" strokeWidth="0.5" />
                    <line x1="2" y1="57.5" x2="98" y2="57.5" stroke="rgba(100,116,139,0.4)" strokeWidth="0.4" />
                    <circle cx="50" cy="57.5" r="10" fill="none" stroke="rgba(100,116,139,0.4)" strokeWidth="0.4" />
                    <circle cx="50" cy="57.5" r="0.7" fill="rgba(100,116,139,0.7)" />
                    {/* Top penalty area */}
                    <rect x="22" y="2" width="56" height="18" fill="none" stroke="rgba(100,116,139,0.4)" strokeWidth="0.4" />
                    <rect x="35" y="2" width="30" height="7" fill="none" stroke="rgba(100,116,139,0.4)" strokeWidth="0.4" />
                    {/* Bottom penalty area */}
                    <rect x="22" y="95" width="56" height="18" fill="none" stroke="rgba(100,116,139,0.4)" strokeWidth="0.4" />
                    <rect x="35" y="106" width="30" height="7" fill="none" stroke="rgba(100,116,139,0.4)" strokeWidth="0.4" />
                  </svg>

                  {/* Attack Arrow */}
                  <div className="absolute top-2 left-1/2 -translate-x-1/2 opacity-40 pointer-events-none">
                    <svg width="12" height="14" viewBox="0 0 12 14">
                      <path d="M6 0L12 8H8v6H4V8H0Z" fill="#64748b" />
                    </svg>
                  </div>

                  {/* Player Tokens */}
                  {starters.map((starter) => {
                    const player = getPlayerById(starter.playerId);
                    if (!player) return null;

                    return (
                      <div
                        key={player.id}
                        draggable
                        onDragStart={(e) => handleDragStart(player.id, true, e)}
                        onDragEnd={() => { setDragPlayerId(null); setDragFromPitch(false); }}
                        onTouchStart={(e) => {
                          e.stopPropagation();
                          setTouchDraggingPlayerId(player.id);
                        }}
                        onTouchMove={(e) => handleStarterTouchMove(player.id, e)}
                        onTouchEnd={() => setTouchDraggingPlayerId(null)}
                        onContextMenu={(e) => e.preventDefault()}
                        className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-0.5 z-10 cursor-grab active:cursor-grabbing group select-none touch-none ${
                          touchDraggingPlayerId === player.id ? 'scale-110 z-30' : ''
                        }`}
                        style={{
                          left: `${starter.x}%`,
                          top: `${starter.y}%`,
                          WebkitTouchCallout: 'none',
                          WebkitUserSelect: 'none',
                        }}
                      >
                        {/* Token circle */}
                        <div
                          className="w-10 h-10 rounded-full border-2 border-blue-500 bg-slate-900 shadow-lg shadow-blue-600/30 hover:scale-110 flex items-center justify-center transition-all overflow-hidden select-none"
                        >
                          <img
                            src={(player.photoUrl && player.photoUrl !== '/playertemplate.webp') ? player.photoUrl : defaultPlayerTemplate}
                            alt={player.name}
                            draggable={false}
                            className="w-full h-full object-cover object-top scale-[1.35] origin-top pointer-events-none select-none"
                            style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none' }}
                          />
                        </div>
                        {/* Name chip with squad number on the left */}
                        <div className="mt-0.5 z-10 px-1 py-px rounded text-[7px] font-black leading-none whitespace-nowrap max-w-[64px] truncate bg-slate-950/90 text-sky-300 border border-sky-500/30 flex items-center gap-0.5">
                          <span className="text-sky-400 font-mono">{player.number}</span>
                          <span className="truncate">{player.name.split(' ')[0]}</span>
                        </div>
                        {/* Clear X button when filled */}
                        <button
                          onClick={() => removeStarter(player.id)}
                          className="absolute -top-1.5 -right-1.5 w-3.5 h-3.5 bg-red-500 rounded-full text-white flex items-center justify-center opacity-0 group-hover:opacity-100 hover:opacity-100 focus:opacity-100 transition-opacity z-20"
                          style={{ fontSize: '7px' }}
                          title="Keluarkan dari posisi"
                        >
                          ×
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            {/* ── PLAYER ROSTER (drag source & drop target with tabs) ── */}
              <div
                className={`rounded-2xl bg-white border overflow-hidden flex flex-col transition-all shadow-xs ${
                  dragPlayerId ? 'border-blue-500 bg-blue-50/30 ring-2 ring-blue-500/20' : 'border-slate-200'
                }`}
                onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }}
                onDragEnter={(e) => e.preventDefault()}
                onDrop={handleDropOnRoster}
              >
                {/* Roster Header Tabs */}
                <div className="px-2 py-2 border-b border-slate-200 bg-slate-100 flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => { setRosterTab('main'); setIsRosterOpenMobile(true); }}
                    className={`flex-1 py-1.5 px-2 rounded-xl text-[9px] sm:text-[10px] font-extrabold uppercase transition-all flex items-center justify-center gap-1 cursor-pointer ${rosterTab === 'main'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                      }`}
                  >
                    <Star className="w-3 h-3 text-sky-400" />
                    Skuad ({mainSquadAvailable.length})
                  </button>

                  {isCommunityEnabled !== false && (
                    <button
                      type="button"
                      onClick={() => { setRosterTab('members'); setIsRosterOpenMobile(true); }}
                      className={`flex-1 py-1.5 px-2 rounded-xl text-[9px] sm:text-[10px] font-extrabold uppercase transition-all flex items-center justify-center gap-1 cursor-pointer ${rosterTab === 'members'
                          ? 'bg-amber-600 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                        }`}
                    >
                      <Users className="w-3 h-3 text-amber-400" />
                      Member ({communityMembers.length})
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => { setRosterTab('guests'); setIsRosterOpenMobile(true); }}
                    className={`flex-1 py-1.5 px-2 rounded-xl text-[9px] sm:text-[10px] font-extrabold uppercase transition-all flex items-center justify-center gap-1 cursor-pointer ${rosterTab === 'guests'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                      }`}
                  >
                    <UserCheck className="w-3 h-3 text-emerald-400" />
                    Loan ({guestPlayersAvailable.length})
                  </button>

                  {/* Khusus Mobile: Tombol Buka / Tutup Box Skuad & Loan */}
                  <button
                    type="button"
                    onClick={() => setIsRosterOpenMobile((prev) => !prev)}
                    title={isRosterOpenMobile ? 'Tutup daftar Skuad & Loan' : 'Buka daftar Skuad & Loan'}
                    aria-label={isRosterOpenMobile ? 'Tutup daftar Skuad & Loan' : 'Buka daftar Skuad & Loan'}
                    className="md:hidden shrink-0 px-2 py-1.5 rounded-xl bg-white border border-slate-300 text-slate-700 hover:text-blue-600 hover:border-blue-400 flex items-center justify-center cursor-pointer transition-colors"
                  >
                    {isRosterOpenMobile ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                <div
                  className={`${isRosterOpenMobile ? 'block' : 'hidden md:block'} p-2 space-y-1.5 overflow-y-auto flex-1 max-h-[calc(115%+32px)]`}
                  onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }}
                  onDragEnter={(e) => e.preventDefault()}
                  onDrop={handleDropOnRoster}
                >
                  {/* TAB 1: SKUAD UTAMA */}
                  {rosterTab === 'main' && (
                    <>
                      {mainSquadAvailable.length === 0 ? (
                        <p className="text-[10px] text-slate-500 text-center py-6 px-3">
                          {dragPlayerId
                            ? '📥 Lepas pemain di sini untuk kembalikan ke skuad utama'
                            : hasAttendanceSystem && !isMatchFinished
                            ? 'Belum ada pemain skuad utama yang konfirmasi hadir (IKUT).'
                            : 'Semua pemain skuad utama sudah ditempatkan.'}
                        </p>
                      ) : (
                        mainSquadAvailable.map((p) => (
                          <div
                            key={p.id}
                            draggable
                            onDragStart={(e) => handleDragStart(p.id, false, e)}
                            onDragEnd={() => { setDragPlayerId(null); setDragFromPitch(false); }}
                            className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border cursor-grab active:cursor-grabbing transition-all select-none shadow-xs ${dragPlayerId === p.id
                                ? 'opacity-40 scale-95'
                                : 'bg-white border-slate-200 hover:border-blue-400 hover:bg-blue-50/40'
                              }`}
                          >
                            <GripVertical className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            {/* Foto Pemain */}
                            <div className="w-7 h-7 rounded-full overflow-hidden border border-slate-200 shrink-0 bg-slate-100 pointer-events-none">
                              <img
                                src={(p.photoUrl && p.photoUrl !== '/playertemplate.webp') ? p.photoUrl : defaultPlayerTemplate}
                                alt={p.name}
                                draggable={false}
                                className="w-full h-full object-cover object-top pointer-events-none select-none"
                                style={{ WebkitTouchCallout: 'none' }}
                              />
                            </div>
                            <span className="font-mono font-black text-xs text-blue-700 shrink-0 min-w-[20px] text-center">
                              {p.number}
                            </span>
                            <span className="flex-1 min-w-0">
                              <span className="block text-xs font-bold text-slate-900 truncate">{p.name}</span>
                              <span className="text-[9px] text-slate-600 font-medium">{formatPosition(p.position)}</span>
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setBenchPlayerIds((prev) => (prev.includes(p.id) ? prev : [...prev, p.id]));
                              }}
                              className="p-1.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-600 hover:text-white transition-colors border border-blue-200 cursor-pointer shrink-0"
                              title="Masukkan ke Cadangan Match Ini"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))
                      )}
                    </>
                  )}

                  {/* TAB 2: MEMBER KOMUNITAS (DENGAN STATUS UNDANGAN & MERAH JIKA DITOLAK) */}
                  {rosterTab === 'members' && (
                    <div className="space-y-2">
                      {communityMembers.length === 0 ? (
                        <p className="text-[10px] text-slate-500 text-center py-6">
                          Belum ada data member komunitas aktif.
                        </p>
                      ) : (
                        communityMembers.map((m) => {
                          const att = matchAttendances.find((a) => a.memberId === m.id);
                          const attStatus = att ? att.status : 'NOT_INVITED';
                          const isInviting = invitingMemberId === m.id;

                          // Find if already converted to player
                          const matchedPlayer = players.find(
                            (p) =>
                              (m.playerId && p.id === m.playerId) ||
                              (att?.playerId && p.id === att.playerId) ||
                              p.name.toLowerCase() === m.fullName.toLowerCase() ||
                              (m.nickname && p.name.toLowerCase() === m.nickname.toLowerCase())
                          );
                          const isPitched = matchedPlayer ? pitchedIds.has(matchedPlayer.id) : false;
                          const isBenched = matchedPlayer ? benchSet.has(matchedPlayer.id) : false;
                          const isDraggable = attStatus === 'CONFIRMED' && Boolean(matchedPlayer) && !isPitched && !isBenched;

                          return (
                            <div
                              key={m.id}
                              draggable={isDraggable}
                              onDragStart={(e) => {
                                if (matchedPlayer) handleDragStart(matchedPlayer.id, false, e);
                              }}
                              onDragEnd={() => { setDragPlayerId(null); setDragFromPitch(false); }}
                              className={`p-2 rounded-xl border transition-all text-xs select-none ${
                                isDraggable ? 'cursor-grab active:cursor-grabbing hover:border-emerald-400' : ''
                              } ${
                                dragPlayerId === matchedPlayer?.id
                                  ? 'opacity-40 scale-95'
                                  : attStatus === 'DECLINED'
                                  ? 'bg-rose-50 border-rose-300 text-rose-900'
                                  : attStatus === 'CONFIRMED'
                                  ? isPitched
                                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900 opacity-60'
                                    : isBenched
                                    ? 'bg-blue-50 border-blue-300 text-blue-900'
                                    : 'bg-emerald-50 border-emerald-400 text-emerald-950 shadow-xs'
                                  : attStatus === 'INVITED'
                                  ? 'bg-amber-50 border-amber-300 text-amber-950'
                                  : 'bg-white border-slate-200 text-slate-800'
                              }`}
                            >
                              <div className="flex items-center gap-2">
                                {isDraggable && (
                                  <GripVertical className="w-3 h-3 text-emerald-600 shrink-0" />
                                )}
                                <img
                                  src={m.photoUrl || '/defaultplayer.webp'}
                                  alt={m.fullName}
                                  className="w-7 h-7 rounded-full object-cover bg-slate-100 border border-slate-200 shrink-0"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center justify-between">
                                    <span className="font-bold text-[10px] truncate block text-slate-900">
                                      {m.nickname || m.fullName}
                                    </span>
                                    <span className="text-[10px] font-black text-amber-700 shrink-0">
                                      #{m.jerseyNumber}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1 mt-0.5">
                                    <span className="text-[8px] font-extrabold uppercase px-1 rounded bg-slate-100 text-blue-700">
                                      {m.position}
                                    </span>
                                    <span className="text-[8px] text-slate-600">{m.tier}</span>
                                    {isPitched && (
                                      <span className="text-[7.5px] font-bold text-emerald-700 ml-auto">
                                        • Di Lapangan
                                      </span>
                                    )}
                                    {isBenched && (
                                      <span className="text-[7.5px] font-bold text-blue-700 ml-auto">
                                        • Cadangan
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              {/* Status & Actions */}
                              <div className="mt-1.5 pt-1.5 border-t border-slate-200 flex items-center justify-between gap-1 text-[9px]">
                                {attStatus === 'NOT_INVITED' && (
                                  <button
                                    type="button"
                                    onClick={() => handleInviteMember(m.id)}
                                    disabled={isInviting}
                                    className="w-full py-1 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700 font-bold uppercase transition-all flex items-center justify-center gap-1 cursor-pointer"
                                  >
                                    <UserPlus className="w-2.5 h-2.5" />
                                    {isInviting ? 'Memanggil...' : 'Panggil ke Laga Ini'}
                                  </button>
                                )}

                                {attStatus === 'INVITED' && (
                                  <div className="w-full flex items-center justify-between">
                                    <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 font-bold uppercase text-[8px] border border-amber-200">
                                      Menunggu Konfirmasi
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => handleInviteMember(m.id)}
                                      className="text-slate-500 hover:text-rose-600 text-[8px] cursor-pointer"
                                    >
                                      Batal
                                    </button>
                                  </div>
                                )}

                                {attStatus === 'CONFIRMED' && (
                                  <div className="w-full flex items-center justify-between gap-1">
                                    <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-black uppercase text-[8px] border border-emerald-300 flex items-center gap-1">
                                      <CheckCircle2 className="w-2.5 h-2.5 text-emerald-600" /> Terkonfirmasi
                                    </span>
                                    {matchedPlayer && !isPitched && !isBenched && (
                                      <div className="flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setStarters((prev) => [
                                              ...prev.filter((p) => p.playerId !== matchedPlayer.id),
                                              { playerId: matchedPlayer.id, x: 50, y: 50, positionName: 'Midfielder', pitchPosition: 'CM' },
                                            ]);
                                          }}
                                          className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 hover:bg-emerald-200 text-[8px] font-bold cursor-pointer"
                                          title="Masukkan langsung ke Lapangan"
                                        >
                                          + Starter
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setBenchPlayerIds((prev) => [...prev, matchedPlayer.id])}
                                          className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 hover:bg-blue-200 text-[8px] font-bold cursor-pointer"
                                          title="Masukkan ke Cadangan"
                                        >
                                          + Bench
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                )}

                                {attStatus === 'DECLINED' && (
                                  <div className="w-full flex items-center justify-between">
                                    <span className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 font-black uppercase text-[8px] border border-rose-300">
                                      ✗ Ditolak oleh Member
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => handleInviteMember(m.id)}
                                      className="text-blue-600 hover:underline text-[8px] font-bold cursor-pointer"
                                    >
                                      Undang Lagi
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}

                  {/* TAB 3: PEMAIN LOAN (DIGABUNGKAN) */}
                  {rosterTab === 'guests' && (
                    <>
                      {guestPlayersAvailable.length === 0 ? (
                        <div className="text-center py-5 space-y-2">
                          <p className="text-[10px] text-slate-500">
                            {hasAttendanceSystem && !isMatchFinished
                              ? 'Belum ada pemain loan yang masuk daftar ikut (konfirmasi hadir).'
                              : 'Belum ada pemain loan.'}
                          </p>
                        </div>
                      ) : (
                        guestPlayersAvailable.map((p) => {
                          const isThisMatch = p.guestMatchId === matchId || (hasAttendanceSystem && confirmedPlayerIds.has(p.id));
                          return (
                            <div
                              key={p.id}
                              draggable
                              onDragStart={(e) => handleDragStart(p.id, false, e)}
                              onDragEnd={() => { setDragPlayerId(null); setDragFromPitch(false); }}
                              className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border cursor-grab active:cursor-grabbing transition-all select-none shadow-xs ${dragPlayerId === p.id
                                  ? 'opacity-40 scale-95'
                                  : isThisMatch
                                    ? 'bg-white border-emerald-300 hover:border-emerald-500 hover:bg-emerald-50/30'
                                    : 'bg-white border-amber-300 hover:border-amber-500 hover:bg-amber-50/30'
                                }`}
                            >
                              <GripVertical className={`w-3 h-3 shrink-0 ${isThisMatch ? 'text-emerald-500' : 'text-amber-500'}`} />
                              {/* Foto Pemain */}
                              <div className={`w-7 h-7 rounded-full overflow-hidden border shrink-0 bg-slate-100 ${isThisMatch ? 'border-emerald-300' : 'border-amber-300'}`}>
                                <img src={(p.photoUrl && p.photoUrl !== '/playertemplate.webp') ? p.photoUrl : defaultPlayerTemplate} alt={p.name} className="w-full h-full object-cover object-top" />
                              </div>
                              <span className={`font-mono font-black text-[11px] shrink-0 min-w-[18px] text-center ${isThisMatch ? 'text-emerald-700' : 'text-amber-700'}`}>
                                {p.number}
                              </span>
                              <span className="flex-1 min-w-0 flex items-center justify-between gap-1">
                                <span className="block min-w-0">
                                  <span className="block text-[10px] font-bold truncate text-slate-900">{p.name}</span>
                                  <span className={`text-[8px] ${isThisMatch ? 'text-emerald-700' : 'text-amber-700'}`}>
                                    {formatPosition(p.position)} • {isThisMatch ? 'Loan Match Ini' : 'Loan'}
                                  </span>
                                </span>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setBenchPlayerIds((prev) => [...prev, p.id]);
                                    }}
                                    className="p-1 rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white transition-colors border border-emerald-300 cursor-pointer"
                                    title="Masukkan ke Cadangan Match Ini"
                                  >
                                    <Plus className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => { e.stopPropagation(); openEditGuestModal(p); }}
                                    className="p-1 rounded bg-blue-50 text-blue-700 hover:bg-blue-600 hover:text-white transition-colors cursor-pointer"
                                    title="Edit Pemain Loan"
                                  >
                                    <Edit className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => { e.stopPropagation(); handleDeleteGuest(p.id, p.name); }}
                                    className="p-1 rounded bg-rose-50 text-rose-600 hover:bg-rose-600 hover:text-white transition-colors cursor-pointer"
                                    title="Hapus Pemain Loan"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </div>
                              </span>
                            </div>
                          );
                        })
                      )}

                      {/* Guest Player Add Button */}
                      <div className="mt-3 pt-3 border-t border-slate-200">
                        <button
                          onClick={openAddGuestModal}
                          className="w-full bg-emerald-50 border border-emerald-300 hover:bg-emerald-100 text-emerald-800 rounded-xl px-2 py-2 text-[10px] font-extrabold uppercase transition-colors flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5 text-emerald-600" /> Tambah Pemain Loan Baru
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* ── BENCH ZONE (drop target) ── */}
            <div
              className={`rounded-2xl border-2 border-dashed overflow-hidden transition-all ${dragPlayerId ? 'border-blue-400 bg-blue-50/20' : 'border-slate-300 bg-slate-50'
                }`}
              onDragOver={(e) => e.preventDefault()}
              onDrop={handleDropOnBench}
            >
              <div className="px-3 py-2 border-b border-slate-200 bg-slate-100/70 flex items-center gap-2">
                <span className="text-xs font-black uppercase text-slate-900">Pemain Cadangan (Bench)</span>
                <span className="text-[9px] text-slate-600 font-medium">— Seret pemain ke sini untuk jadikan cadangan</span>
                <span className="ml-auto text-[9px] px-1.5 py-0.5 rounded bg-white text-slate-700 font-mono border border-slate-200">
                  {benchPlayerIds.length}
                </span>
              </div>
              <div className="p-2 flex flex-wrap gap-1.5 min-h-[48px]">
                {benchPlayerIds.length === 0 ? (
                  <p className="text-[10px] text-slate-500 w-full text-center py-2">
                    {dragPlayerId ? '📥 Lepas di sini untuk jadi cadangan' : 'Belum ada pemain cadangan'}
                  </p>
                ) : (
                  benchPlayerIds.map((pId) => {
                    const p = getPlayerById(pId);
                    if (!p) return null;
                    return (
                      <div
                        key={pId}
                        draggable
                        onDragStart={(e) => handleDragStart(p.id, false, e)}
                        onDragEnd={() => { setDragPlayerId(null); setDragFromPitch(false); }}
                        className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-800 cursor-grab active:cursor-grabbing select-none shadow-xs hover:border-blue-400 transition-all"
                      >
                        <div className="w-7 h-7 rounded-full overflow-hidden border border-slate-200 shrink-0 bg-slate-100">
                          <img src={(p.photoUrl && p.photoUrl !== '/playertemplate.webp') ? p.photoUrl : defaultPlayerTemplate} alt={p.name} className="w-full h-full object-cover object-top" />
                        </div>
                        <span className="font-mono font-black text-xs text-blue-700 shrink-0 min-w-[16px] text-center">{p.number}</span>
                        <div className="flex flex-col min-w-0 pr-1">
                          <span className="text-[10px] font-bold text-slate-900 truncate max-w-[80px] leading-tight">{p.name.split(' ')[0]}</span>
                          <span className="text-[8.5px] font-semibold text-slate-600 leading-none mt-0.5">
                            {formatPosition(p.position)}
                          </span>
                        </div>
                        <button
                          onClick={() => removeBenchPlayer(p.id)}
                          className="ml-0.5 text-slate-400 hover:text-rose-500 transition-colors shrink-0 cursor-pointer"
                          title="Keluarkan dari cadangan"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

          </div>

          {/* ═══════════════════════════════════
              RIGHT COLUMN: EVENT LOGGER
          ════════════════════════════════════ */}
          <div className={`lg:col-span-5 space-y-4 ${activeTab === 'lineup' ? 'hidden lg:block' : ''}`}>

            {/* ── EVENT FORM ── */}
            <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-xs">
              <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-2">
                <Clock className="w-4 h-4 text-blue-600" />
                <h2 className="text-sm font-black uppercase text-slate-900">Catat Event Laga</h2>
              </div>

              <div className="p-4 space-y-3">
                {/* Event type grid */}
                <div>
                  <label className="text-[9px] font-bold text-slate-700 uppercase block mb-1.5">Tipe Event</label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(matchMode === 'manual'
                      ? EVENT_TYPES.filter((et) => !['halftime', 'kickoff_2', 'fulltime'].includes(et.value))
                      : EVENT_TYPES
                    ).map((et) => (
                      <button
                        key={et.value}
                        type="button"
                        onClick={() => setNewEvent({ ...newEvent, type: et.value })}
                        className={`px-2 py-2 rounded-xl text-[9px] font-bold border transition-all text-left leading-tight flex items-center gap-1.5 cursor-pointer ${newEvent.type === et.value
                            ? 'bg-blue-50 border-blue-400 text-blue-700 shadow-xs'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300'
                          }`}
                      >
                        <EventIcon type={et.value} />
                        <span>{et.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Player selectors */}
                {!isMatchTimeEvent(newEvent.type) && !isNoPlayerEvent(newEvent.type) && (
                  <div>
                    <label className="text-[9px] font-bold text-slate-700 uppercase block mb-1">
                      {newEvent.type === 'own_goal'
                        ? 'Pemain yang Melakukan Gol Bunuh Diri *'
                        : newEvent.type === 'gk_sub'
                          ? 'Kiper Baru (Masuk Gawang) *'
                          : newEvent.type === 'sub'
                            ? 'Pemain Masuk (Hijau / Cadangan) *'
                            : 'Pemain Utama *'}
                    </label>
                    <select
                      value={newEvent.playerId}
                      onChange={(e) => setNewEvent({ ...newEvent, playerId: e.target.value })}
                      className="w-full p-2 rounded-xl bg-white border border-slate-300 text-xs text-slate-900 focus:border-blue-500 outline-none"
                    >
                      <option value="">
                        {newEvent.type === 'gk_sub'
                          ? '-- Pilih Kiper Baru --'
                          : newEvent.type === 'sub'
                            ? '-- Pilih Pemain Masuk --'
                            : '-- Pilih Pemain --'}
                      </option>
                      {(newEvent.type === 'goal' || newEvent.type === 'penalty' || newEvent.type === 'own_goal') && (
                        <option value="unknown-player">Tidak Diketahui</option>
                      )}
                      {matchPlayers.map((p) => (
                        <option key={p.id} value={p.id}>{p.number}. {p.name} ({p.position})</option>
                      ))}
                    </select>
                  </div>
                )}

                {newEvent.type === 'goal' && (
                  <div>
                    <label className="text-[9px] font-bold text-slate-700 uppercase block mb-1">Assist (Opsional)</label>
                    <select
                      value={newEvent.assistPlayerId}
                      onChange={(e) => setNewEvent({ ...newEvent, assistPlayerId: e.target.value })}
                      className="w-full p-2 rounded-xl bg-white border border-slate-300 text-xs text-slate-900 focus:border-blue-500 outline-none"
                    >
                      <option value="">-- Tidak ada assist --</option>
                      <option value="unknown-player">Tidak Diketahui</option>
                      {matchPlayers.filter(p => p.id !== newEvent.playerId).map((p) => (
                        <option key={p.id} value={p.id}>{p.number}. {p.name}</option>
                      ))}
                    </select>
                  </div>
                )}

                {(newEvent.type === 'sub' || newEvent.type === 'gk_sub') && (
                  <div>
                    <label className="text-[9px] font-bold text-slate-700 uppercase block mb-1">
                      {newEvent.type === 'gk_sub'
                        ? 'Kiper Sebelumnya (Digantikan) *'
                        : 'Pemain Keluar / Digantikan (Merah / Di Lapangan) *'}
                    </label>
                    <select
                      value={newEvent.assistPlayerId}
                      onChange={(e) => setNewEvent({ ...newEvent, assistPlayerId: e.target.value })}
                      className="w-full p-2 rounded-xl bg-white border border-slate-300 text-xs text-slate-900 focus:border-blue-500 outline-none"
                    >
                      <option value="">{newEvent.type === 'gk_sub' ? '-- Pilih Kiper Keluar --' : '-- Pilih Pemain Keluar --'}</option>
                      {matchPlayers.filter(p => p.id !== newEvent.playerId).map((p) => (
                        <option key={p.id} value={p.id}>{p.number}. {p.name}</option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Peringatan langsung jika form pergantian terdeteksi terbalik / anomali */}
                {previewSubAnomaly && (
                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 space-y-1.5">
                    <div className="flex items-start gap-1.5 text-[10px] font-bold leading-snug">
                      <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <p className="uppercase font-black text-amber-800">
                          {previewSubAnomaly.canAutoSwap
                            ? 'Kemungkinan Pergantian Terbalik!'
                            : 'Peringatan Anomali Pergantian!'}
                        </p>
                        {previewSubAnomaly.reasons.map((r, i) => (
                          <p key={i} className="font-semibold text-amber-900/90 mt-0.5">• {r}</p>
                        ))}
                      </div>
                    </div>
                    {previewSubAnomaly.canAutoSwap && (
                      <button
                        type="button"
                        onClick={() =>
                          setNewEvent((prev) => ({
                            ...prev,
                            playerId: prev.assistPlayerId,
                            assistPlayerId: prev.playerId,
                          }))
                        }
                        className="w-full py-1.5 px-2.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-black uppercase text-[10px] cursor-pointer transition-colors"
                      >
                        ⇄ Tukar Pemain Masuk &amp; Keluar
                      </button>
                    )}
                  </div>
                )}

                {matchMode !== 'manual' && (
                  <div className="grid grid-cols-3 gap-2">
                    <div className={isNoPlayerEvent(newEvent.type) || newEvent.type === 'sub' || newEvent.type === 'gk_sub' ? 'col-span-3' : ''}>
                      <label className="text-[9px] font-bold text-slate-700 uppercase block mb-1">Menit</label>
                      <input
                        type="number" min="1" max="999" value={newEvent.minute}
                        onChange={(e) => setNewEvent({ ...newEvent, minute: e.target.value })}
                        className="w-full p-2 rounded-xl bg-white border border-slate-300 text-xs text-slate-900 focus:border-blue-500 outline-none text-center font-mono font-bold"
                      />
                    </div>
                    {newEvent.type !== 'sub' && newEvent.type !== 'gk_sub' && !isNoPlayerEvent(newEvent.type) && (
                      <div className="col-span-2">
                        <label className="text-[9px] font-bold text-slate-700 uppercase block mb-1">Deskripsi</label>
                        <input
                          type="text" placeholder="Tendangan roket..."
                          value={newEvent.description}
                          onChange={(e) => setNewEvent({ ...newEvent, description: e.target.value })}
                          className="w-full p-2 rounded-xl bg-white border border-slate-300 text-xs text-slate-900 focus:border-blue-500 outline-none"
                        />
                      </div>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={addEvent}
                  disabled={matchMode !== 'manual' && matchData?.matchDate && new Date() < new Date(matchData.matchDate)}
                  className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-extrabold uppercase text-xs flex items-center justify-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Plus className="w-4 h-4" />
                  {matchMode === 'manual'
                    ? `Tambahkan Event (${getManualEventMinute(manualClockTick)}')`
                    : 'Tambahkan Event'}
                </button>
              </div>
            </div>

            {/* ── EVENTS LIST ── */}
            <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-xs relative">
              {matchMode !== 'manual' && matchData?.matchDate && new Date() < new Date(matchData.matchDate) && (
                <div className="absolute inset-0 z-10 bg-slate-900/60 backdrop-blur-[2px] flex items-center justify-center p-6 text-center">
                  <div className="space-y-2 max-w-[200px]">
                    <Clock className="w-8 h-8 text-sky-400 mx-auto opacity-50" />
                    <p className="text-[10px] font-bold text-white uppercase leading-relaxed">Pencatatan Event Belum Tersedia</p>
                  </div>
                </div>
              )}
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Zap className="w-4 h-4 text-blue-600" />
                  <h3 className="text-sm font-black uppercase text-slate-900">
                    Daftar Event ({eventsList.length})
                  </h3>
                </div>
                <span className="text-[9px] font-bold text-slate-400 font-mono">
                  Durasi {Number(matchDetails.duration) || 60}&apos;
                </span>
              </div>
              <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
                {(() => {
                  const dur = Math.max(2, Number(matchDetails.duration) || 60);
                  const htMin = Math.floor(dur / 2);

                  type DisplayRow =
                    | { kind: 'default'; key: string; minute: number; sortOrder: number; type: string; label: string }
                    | { kind: 'real'; key: string; minute: number; sortOrder: number; ev: MatchEventInput };

                  const rows: DisplayRow[] = [];

                  if (matchMode !== 'manual') {
                    if (!eventsList.some((e) => e.type === 'kickoff_1')) {
                      rows.push({ kind: 'default', key: 'def-ko1', minute: 1, sortOrder: 0, type: 'kickoff_1', label: 'Kick Off' });
                    }
                    if (!eventsList.some((e) => e.type === 'halftime')) {
                      rows.push({ kind: 'default', key: 'def-ht', minute: htMin, sortOrder: 2, type: 'halftime', label: 'Half Time' });
                    }
                    if (!eventsList.some((e) => e.type === 'kickoff_2')) {
                      rows.push({ kind: 'default', key: 'def-ko2', minute: htMin + 1, sortOrder: 0, type: 'kickoff_2', label: 'Kick Off Babak 2' });
                    }
                    if (!eventsList.some((e) => e.type === 'fulltime')) {
                      rows.push({ kind: 'default', key: 'def-ft', minute: dur, sortOrder: 3, type: 'fulltime', label: 'Full Time' });
                    }
                  }

                  eventsList.forEach((ev, idx) => {
                    const order =
                      ev.type === 'kickoff_1' || ev.type === 'kickoff_2'
                        ? 0
                        : ev.type === 'halftime'
                          ? 2
                          : ev.type === 'fulltime'
                            ? 3
                            : 1;
                    rows.push({ kind: 'real', key: `real-${idx}`, minute: ev.minute, sortOrder: order, ev });
                  });

                  rows.sort((a, b) => (a.minute - b.minute) || (a.sortOrder - b.sortOrder));

                  if (rows.length === 0) {
                    return (
                      <div className="px-4 py-8 text-center">
                        <p className="text-[11px] font-semibold text-slate-400">
                          Belum ada event. Klik <span className="font-bold text-emerald-600">Play Waktu</span> di atas untuk memulai Kick Off.
                        </p>
                      </div>
                    );
                  }

                  return rows.map((row) => {
                    if (row.kind === 'default') {
                      return (
                        <div
                          key={row.key}
                          className="px-4 py-2 flex items-center gap-3 bg-slate-50/70"
                        >
                          <div className="w-8 h-7 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                            <span className="text-[9px] font-black font-mono text-slate-600">{row.minute}&apos;</span>
                          </div>
                          <div className="flex-1 min-w-0 flex items-center gap-1.5 flex-wrap">
                            <EventIcon type={row.type} />
                            <span className="text-[10px] font-black uppercase tracking-wider text-slate-700">
                              {row.label}
                            </span>
                            <span className="text-[8px] px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-500 font-bold uppercase">
                              Default
                            </span>
                          </div>
                        </div>
                      );
                    }

                    const ev = row.ev;
                    const playerObj = getPlayerById(ev.playerId);
                    const assistObj = ev.assistPlayerId ? getPlayerById(ev.assistPlayerId) : null;
                    const evType =
                      ev.type === 'kickoff_1'
                        ? { value: 'kickoff_1', label: 'Kick Off', color: '#06b6d4' }
                        : EVENT_TYPES.find((et) => et.value === ev.type);
                    const subWarnings = ev.type === 'sub' ? (subAnomaliesMap.get(ev) || []) : [];

                    return (
                      <div
                        key={row.key}
                        className={`px-4 py-2.5 flex items-start gap-3 transition-colors ${
                          subWarnings.length > 0 ? 'bg-amber-50/70 hover:bg-amber-50' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0">
                          <span className="text-[9px] font-black font-mono text-blue-700">{ev.minute}&apos;</span>
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <EventIcon type={ev.type} />
                            {!isMatchTimeEvent(ev.type) && !isNoPlayerEvent(ev.type) && (
                              <span className="text-xs font-black text-slate-900 uppercase">{playerObj?.name || '—'}</span>
                            )}
                            <span
                              className="text-[8px] px-1.5 py-0.5 rounded font-bold uppercase"
                              style={{ background: `${evType?.color}20`, color: evType?.color, border: `1px solid ${evType?.color}40` }}
                            >
                              {evType?.label || ev.type}
                            </span>
                          </div>
                          {(ev.type === 'sub' || ev.type === 'gk_sub') && assistObj && (
                            <p className="text-[9px] text-slate-600 mt-0.5 flex items-center gap-1">
                              <span className="text-emerald-700 font-bold">{getPlayerById(ev.playerId)?.name}</span>
                              <i className="fa-solid fa-right-left text-blue-600 text-[8px]" />
                              <span className="text-rose-700 font-bold">{assistObj.name}</span>
                            </p>
                          )}
                          {ev.type !== 'sub' && ev.type !== 'gk_sub' && !isNoPlayerEvent(ev.type) && assistObj && (
                            <p className="text-[9px] text-slate-600 mt-0.5">Assist: {assistObj.name}</p>
                          )}
                          {ev.description && <p className="text-[9px] text-slate-500 italic truncate">{ev.description}</p>}
                          {subWarnings.length > 0 && (
                            <div className="mt-1 p-1.5 rounded-lg bg-amber-100/80 border border-amber-300 text-[9px] font-bold text-amber-900 flex items-start gap-1">
                              <AlertCircle className="w-3 h-3 text-amber-600 shrink-0 mt-0.5" />
                              <span>Anomali: {subWarnings[0]}</span>
                            </div>
                          )}
                        </div>
                        <button
                          onClick={() => handleDeleteEvent(eventsList.indexOf(ev))}
                          className="p-1 rounded text-slate-500 hover:text-red-600 hover:bg-red-50 transition-colors shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  });
                })()}
              </div>
            </div>

          </div>
        </div>
      </div>

      {/* ═══ MODAL PEMAIN LOAN ═══ */}
      {showGuestModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white border border-slate-200 rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="p-5 sm:p-6 border-b border-slate-200 flex justify-between items-center bg-slate-50">
              <h2 className="text-lg font-black uppercase text-slate-900 flex items-center gap-2">
                <UserCheck className="w-5 h-5 text-blue-600" />
                {editingGuestPlayer ? 'Edit Pemain Loan' : 'Tambah Pemain Loan'}
              </h2>
              <button onClick={() => setShowGuestModal(false)} className="p-2 bg-slate-100 rounded-full text-slate-600 hover:text-white hover:bg-red-500 transition-colors border border-slate-200 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 sm:p-6 overflow-y-auto space-y-6">
              <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 border border-slate-200">
                <div className="flex flex-col sm:flex-row items-center gap-4">
                  <div className="relative w-20 h-20 rounded-2xl overflow-hidden bg-slate-100 border-2 border-slate-200 shrink-0">
                    <img
                      src={(guestFormData.photoUrl && guestFormData.photoUrl !== '/playertemplate.webp') ? guestFormData.photoUrl : defaultPlayerTemplate}
                      alt="Preview"
                      className="w-full h-full object-cover"
                    />
                  </div>

                  <div className="flex-1 space-y-2 w-full">
                    <div className="flex items-center gap-2">
                      <label className="cursor-pointer px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold flex items-center gap-2 text-xs transition-colors">
                        {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                        {uploading ? 'Mengunggah...' : 'Upload Foto'}
                        <input type="file" accept="image/*" onChange={handleFileUpload} disabled={uploading} className="hidden" />
                      </label>

                      <button type="button" onClick={() => setGuestFormData((prev) => ({ ...prev, photoUrl: defaultPlayerTemplate }))} className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs border border-slate-200 cursor-pointer">
                        Reset
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-600">Pilih file gambar.</p>
                  </div>
                </div>
              </div>

              <form id="guestForm" onSubmit={handleAddGuest} className="space-y-4">
                <div>
                  <label className="font-bold text-slate-700 uppercase block mb-1 text-xs">Nama Lengkap</label>
                  <input type="text" required value={guestFormData.name} onChange={(e) => setGuestFormData({ ...guestFormData, name: e.target.value })} className="w-full p-2.5 rounded-xl bg-white border border-slate-300 text-slate-900 focus:border-blue-500 outline-none text-sm" />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="font-bold text-slate-700 uppercase block mb-1 text-xs">Nomor Punggung</label>
                    <input type="number" required value={guestFormData.number} onChange={(e) => setGuestFormData({ ...guestFormData, number: e.target.value })} className="w-full p-2.5 rounded-xl bg-white border border-slate-300 text-slate-900 focus:border-blue-500 outline-none text-sm" />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 uppercase block mb-1 text-xs">Posisi</label>
                    <select value={guestFormData.position} onChange={(e) => setGuestFormData({ ...guestFormData, position: e.target.value })} className="w-full p-2.5 rounded-xl bg-white border border-slate-300 text-slate-900 focus:border-blue-500 outline-none text-sm">
                      <option value="GOALKEEPER">GOALKEEPER</option>
                      <option value="DEFENDER">DEFENDER</option>
                      <option value="MIDFIELDER">MIDFIELDER</option>
                      <option value="FORWARD">FORWARD</option>
                    </select>
                  </div>
                </div>
              </form>
            </div>

            <div className="p-5 sm:p-6 border-t border-slate-200 bg-slate-50 flex justify-end gap-3">
              <button onClick={() => setShowGuestModal(false)} className="px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-sm transition-colors border border-slate-200 cursor-pointer">
                Batal
              </button>
              <button form="guestForm" type="submit" disabled={addingGuest || uploading} className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-black text-sm flex items-center gap-2 shadow-lg shadow-blue-600/30 transition-all disabled:opacity-70 disabled:cursor-not-allowed cursor-pointer">
                {addingGuest ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                {addingGuest ? 'Menyimpan...' : 'Simpan Pemain Loan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══ MODAL STATUS PEMAIN LUAR SKUAD ═══ */}
      {showNonSquadModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-950/85 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white border border-slate-200 rounded-3xl w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            {/* Modal Header */}
            <div className="p-4 sm:p-5 border-b border-slate-200 flex justify-between items-center bg-slate-50">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
                  <UserX className="w-5 h-5 text-amber-600" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base sm:text-lg font-black uppercase text-slate-900 truncate">
                    Status Pemain Luar Skuad
                  </h2>
                  <p className="text-[11px] text-slate-600 truncate">
                    Atur status untuk pemain yang tidak masuk skuad pertandingan ini
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowNonSquadModal(false)}
                className="p-2 bg-slate-100 rounded-full text-slate-600 hover:text-white hover:bg-red-500 transition-colors shrink-0 border border-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 sm:p-5 overflow-y-auto space-y-3.5">
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  Status bawaan adalah <strong>&ldquo;Tidak terdaftar&rdquo;</strong>. Anda dapat memilih opsi cepat seperti <strong>Cedera</strong>, <strong>Akumulasi Kartu</strong>, <strong>Izin</strong>, atau mengetikkan keterangan khusus.
                </span>
              </div>

              {nonSquadPlayers.length === 0 ? (
                <div className="text-center py-10 space-y-2">
                  <UserCheck className="w-8 h-8 mx-auto text-slate-400" />
                  <p className="text-xs font-semibold text-slate-600">
                    Semua pemain skuad utama telah dimasukkan ke dalam Starter atau Cadangan match ini.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {nonSquadPlayers.map((p) => {
                    const currentReason = nonSquadReasons[p.id] || '';
                    const attRec = matchAttendances.find((a) => a.playerId === p.id);
                    const displayStatus = currentReason.trim()
                      ? currentReason.trim()
                      : resolveNonSquadMatchStatus(p, matchData, attRec);

                    return (
                      <div
                        key={p.id}
                        className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 hover:border-slate-300 transition-all space-y-2.5 shadow-xs"
                      >
                        {/* Player Header Info */}
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-9 h-9 rounded-full overflow-hidden border border-slate-200 bg-slate-100 shrink-0">
                              <img
                                src={(p.photoUrl && p.photoUrl !== '/playertemplate.webp') ? p.photoUrl : defaultPlayerTemplate}
                                alt={p.name}
                                className="w-full h-full object-cover object-top"
                              />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono font-black text-blue-700 text-xs sm:text-sm">
                                  #{p.number}
                                </span>
                                <span className="font-extrabold text-slate-900 text-xs sm:text-sm truncate">
                                  {p.name}
                                </span>
                              </div>
                              <span className="text-[10px] text-slate-600 font-semibold block">
                                {formatPosition(p.position)}
                              </span>
                            </div>
                          </div>

                          {/* Live Preview Badge */}
                          <div className="shrink-0 text-right">
                            <span className="block text-[9px] uppercase tracking-wider text-slate-500 font-bold mb-0.5">
                              Tampilan di Profil
                            </span>
                            <span className="inline-block text-[10px] font-bold px-2.5 py-0.5 rounded border text-slate-700 bg-white border-slate-300">
                              {displayStatus}
                            </span>
                          </div>
                        </div>

                        {/* Quick Preset Buttons */}
                        <div className="flex items-center gap-1.5 flex-wrap pt-1">
                          {[
                            'Tidak terdaftar',
                            'Inactive',
                            'Cedera',
                            'Akumulasi Kartu',
                            'Izin',
                            'Sakit',
                            'Diistirahatkan',
                          ].map((preset) => {
                            const isSelected =
                              preset === 'Tidak terdaftar'
                                ? displayStatus === 'Tidak terdaftar'
                                : displayStatus === preset;

                            return (
                              <button
                                key={preset}
                                type="button"
                                onClick={() => {
                                  setNonSquadReasons((prev) => ({
                                    ...prev,
                                    [p.id]: preset,
                                  }));
                                }}
                                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-all cursor-pointer border ${
                                  isSelected
                                    ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-xs scale-102'
                                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                {preset}
                              </button>
                            );
                          })}
                        </div>

                        {/* Free text custom input */}
                        <div>
                          <input
                            type="text"
                            placeholder="Atau ketik keterangan bebas jika lainnya..."
                            value={currentReason === 'Tidak terdaftar' ? '' : currentReason}
                            onChange={(e) => {
                              const val = e.target.value;
                              setNonSquadReasons((prev) => ({
                                ...prev,
                                [p.id]: val,
                              }));
                            }}
                            className="w-full px-3 py-1.5 rounded-xl bg-white border border-slate-300 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-amber-500 transition-colors"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-4 sm:p-5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
              <span className="text-[11px] text-slate-600 font-semibold">
                {Object.values(nonSquadReasons).filter((r) => r && r.trim() !== '' && r.trim() !== 'Tidak terdaftar' && r.trim() !== 'Tidak masuk skuad').length > 0 ? (
                  <span className="text-amber-800">
                    {Object.values(nonSquadReasons).filter((r) => r && r.trim() !== '' && r.trim() !== 'Tidak terdaftar' && r.trim() !== 'Tidak masuk skuad').length} pemain memiliki status khusus
                  </span>
                ) : (
                  'Semua pemain berstatus default "Tidak terdaftar"'
                )}
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowNonSquadModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-colors cursor-pointer border border-slate-200"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    setShowNonSquadModal(false);
                    await handleSaveAll();
                  }}
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-black text-xs flex items-center gap-1.5 shadow-md shadow-blue-500/20 transition-all cursor-pointer disabled:opacity-70"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Simpan Status</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
