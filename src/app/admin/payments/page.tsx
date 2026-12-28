'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Wallet,
  Calendar,
  Shirt,
  FileText,
  Check,
  Plus,
  Trash2,
  Save,
  Copy,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  UserPlus,
  Loader2,
  Receipt,
  Coins,
  X,
} from 'lucide-react';
import { useSystemSetting } from '@/context/SystemSettingContext';
import { WIB_TIMEZONE } from '@/lib/date';
import type {
  PaymentRecord,
  PaymentRecordType,
  PaymentPlayerItem,
  PaymentInstallment,
} from '@/lib/payments';

interface MatchData {
  id: string;
  opponentName: string;
  matchDate: string;
  competition: string;
  stage?: string | null;
  seasonName?: string | null;
  venue?: string | null;
  lineups?: Array<{
    playerId: string;
    isStarter: boolean;
    player?: {
      id: string;
      name: string;
      number: number;
      photoUrl?: string;
      position?: string;
      isGuest?: boolean;
    };
  }>;
  attendances?: Array<{
    playerId: string;
    status: string;
    playerType?: string;
    playerName?: string | null;
    player?: {
      id: string;
      name: string;
      number: number;
      photoUrl?: string;
      position?: string;
      isGuest?: boolean;
    };
  }>;
}

interface ClubPlayer {
  id: string;
  name: string;
  number: number;
  photoUrl?: string;
  position?: string;
  status?: string;
  isGuest?: boolean;
}

function formatRupiah(amount: number): string {
  const n = Math.round(Number(amount) || 0);
  const abs = Math.abs(n);
  const formatted = abs.toLocaleString('id-ID');
  return n < 0 ? `-Rp ${formatted}` : `Rp ${formatted}`;
}

function parseNumericInput(val: string): number {
  const digits = val.replace(/[^0-9]/g, '');
  return digits ? parseInt(digits, 10) : 0;
}

function getPlayerPaidTotal(item: PaymentPlayerItem): number {
  if (!Array.isArray(item.installments) || item.installments.length === 0) return 0;
  return item.installments.reduce((sum, ins) => sum + (Number(ins.amount) || 0), 0);
}

export default function AdminPaymentsPage() {
  const { teamName, playerDefaultPhoto } = useSystemSetting();
  const defaultPhoto = playerDefaultPhoto || '/playertemplate.webp';

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [copiedWa, setCopiedWa] = useState(false);

  // Master data
  const [records, setRecords] = useState<PaymentRecord[]>([]);
  const [matches, setMatches] = useState<MatchData[]>([]);
  const [clubPlayers, setClubPlayers] = useState<ClubPlayer[]>([]);

  // Active editor state
  const [activeRecordId, setActiveRecordId] = useState<string | null>(null);
  const [paymentType, setPaymentType] = useState<PaymentRecordType>('MATCH');
  const [title, setTitle] = useState('');
  const [selectedMatchId, setSelectedMatchId] = useState('');

  // MATCH & OTHER config
  const [fieldPrice, setFieldPrice] = useState<number>(0);
  const [pricePerPerson, setPricePerPerson] = useState<number>(0);

  // JERSEY config
  const [jerseyCount, setJerseyCount] = useState<number>(0);
  const [unitPrice, setUnitPrice] = useState<number>(0);
  const [sponsorDiscount, setSponsorDiscount] = useState<number>(0);

  // Notes & player checklist items
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<PaymentPlayerItem[]>([]);

  // Installment drawer state (for JERSEY & OTHER)
  const [expandedPlayerId, setExpandedPlayerId] = useState<string | null>(null);
  const [installmentInput, setInstallmentInput] = useState<string>('');
  const [installmentNote, setInstallmentNote] = useState<string>('');

  // Add manual / club player picker
  const [showAddPlayer, setShowAddPlayer] = useState(false);
  const [manualPlayerName, setManualPlayerName] = useState('');
  const [selectedAddClubPlayerId, setSelectedAddClubPlayerId] = useState('');

  // Load initial data
  useEffect(() => {
    const loadAll = async () => {
      try {
        const [recRes, matchRes, playerRes] = await Promise.all([
          fetch('/api/admin/payments'),
          fetch('/api/matches'),
          fetch('/api/players'),
        ]);

        const [recData, matchData, playerData] = await Promise.all([
          recRes.ok ? recRes.json() : { records: [] },
          matchRes.ok ? matchRes.json() : [],
          playerRes.ok ? playerRes.json() : [],
        ]);

        if (Array.isArray(recData?.records)) setRecords(recData.records);
        if (Array.isArray(matchData)) setMatches(matchData);
        if (Array.isArray(playerData)) {
          setClubPlayers(
            playerData.filter(
              (p: any) => p.id !== 'unknown-player' && p.name !== 'Tidak Diketahui'
            )
          );
        }
      } catch (err) {
        console.error('Gagal memuat data catatan pembayaran:', err);
      } finally {
        setLoading(false);
      }
    };
    loadAll();
  }, []);

  const formatMatchOptionLabel = (m: MatchData) => {
    const d = new Date(m.matchDate);
    const dateStr = !isNaN(d.getTime())
      ? d.toLocaleDateString('id-ID', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          timeZone: WIB_TIMEZONE,
        })
      : '';
    const seasonTag = m.seasonName ? `[${m.seasonName}] ` : '';
    const stageStr = m.stage ? ` • ${m.stage}` : '';
    return `${seasonTag}vs ${m.opponentName}${stageStr}${dateStr ? ` (${dateStr})` : ''}`;
  };

  // Build player list for a selected match (lineup starters -> lineup subs -> confirmed attendance fallback)
  const buildPlayersFromMatch = (
    match: MatchData,
    existingItems: PaymentPlayerItem[] = []
  ): PaymentPlayerItem[] => {
    const existingMap = new Map(existingItems.map((it) => [it.playerId, it]));
    const seen = new Set<string>();
    const result: PaymentPlayerItem[] = [];

    const lineups = Array.isArray(match.lineups) ? match.lineups : [];
    const sortedLineups = [...lineups].sort((a, b) => {
      if (a.isStarter !== b.isStarter) return a.isStarter ? -1 : 1;
      return (a.player?.number || 0) - (b.player?.number || 0);
    });

    for (const l of sortedLineups) {
      const p = l.player;
      const pid = p?.id || l.playerId;
      if (!pid || pid === 'unknown-player' || seen.has(pid)) continue;
      seen.add(pid);
      const prev = existingMap.get(pid);
      result.push({
        playerId: pid,
        name: p?.name || prev?.name || 'Pemain',
        number: p?.number ?? prev?.number ?? 0,
        photoUrl: p?.photoUrl || prev?.photoUrl || defaultPhoto,
        position: p?.position || prev?.position || '',
        isLoan: Boolean(p?.isGuest || prev?.isLoan),
        isStarter: Boolean(l.isStarter),
        paid: Boolean(prev?.paid),
        paidAt: prev?.paidAt || null,
        installments: prev?.installments || [],
      });
    }

    // If match has confirmed attendances not yet in lineup (e.g. upcoming match), include them too
    const confirmedAttendances = (match.attendances || []).filter(
      (a) => a.status === 'CONFIRMED' && a.playerId && a.playerId !== 'unknown-player'
    );
    for (const att of confirmedAttendances) {
      const p = att.player;
      const pid = p?.id || att.playerId;
      if (!pid || seen.has(pid)) continue;
      seen.add(pid);
      const prev = existingMap.get(pid);
      result.push({
        playerId: pid,
        name: p?.name || att.playerName || prev?.name || 'Pemain',
        number: p?.number ?? prev?.number ?? 0,
        photoUrl: p?.photoUrl || prev?.photoUrl || defaultPhoto,
        position: p?.position || prev?.position || '',
        isLoan: Boolean(
          p?.isGuest ||
            att.playerType === 'LOAN' ||
            att.playerType === 'GUEST' ||
            prev?.isLoan
        ),
        isStarter: false,
        paid: Boolean(prev?.paid),
        paidAt: prev?.paidAt || null,
        installments: prev?.installments || [],
      });
    }

    // Preserve any manually added players saved previously
    for (const prev of existingItems) {
      if (!seen.has(prev.playerId)) {
        seen.add(prev.playerId);
        result.push(prev);
      }
    }

    return result;
  };

  const buildDefaultClubPlayerItems = (): PaymentPlayerItem[] => {
    const active = clubPlayers
      .filter((p) => !p.isGuest && (p.status || 'Active').toUpperCase() !== 'INACTIVE')
      .sort((a, b) => (a.number || 0) - (b.number || 0));

    return active.map((p) => ({
      playerId: p.id,
      name: p.name,
      number: p.number || 0,
      photoUrl: p.photoUrl || defaultPhoto,
      position: p.position || '',
      isLoan: false,
      paid: false,
      paidAt: null,
      installments: [],
    }));
  };

  // Switch between PERTANDINGAN / JERSEY / LAINNYA
  const handleChangePaymentType = (nextType: PaymentRecordType) => {
    setPaymentType(nextType);
    setActiveRecordId(null);
    setExpandedPlayerId(null);
    setSaveMessage('');

    if (nextType === 'MATCH') {
      setSelectedMatchId('');
      setTitle('');
      setFieldPrice(0);
      setPricePerPerson(0);
      setNotes('');
      setItems([]);
    } else if (nextType === 'JERSEY') {
      const defaultItems = buildDefaultClubPlayerItems();
      setSelectedMatchId('');
      setTitle(`Jersey ${teamName || 'Tim'} ${new Date().getFullYear()}`);
      setJerseyCount(defaultItems.length);
      setUnitPrice(0);
      setSponsorDiscount(0);
      setNotes('');
      setItems(defaultItems);
    } else {
      const defaultItems = buildDefaultClubPlayerItems();
      setSelectedMatchId('');
      setTitle('');
      setFieldPrice(0);
      setPricePerPerson(0);
      setNotes('');
      setItems(defaultItems);
    }
  };

  // Select a match from dropdown
  const handleSelectMatch = (matchId: string) => {
    setSelectedMatchId(matchId);
    setExpandedPlayerId(null);
    setSaveMessage('');

    if (!matchId) {
      setActiveRecordId(null);
      setTitle('');
      setItems([]);
      return;
    }

    const match = matches.find((m) => m.id === matchId);
    if (!match) return;

    const existing = records.find((r) => r.type === 'MATCH' && r.matchId === matchId);
    if (existing) {
      setActiveRecordId(existing.id);
      setTitle(existing.title || formatMatchOptionLabel(match));
      setFieldPrice(Number(existing.config?.fieldPrice) || 0);
      setPricePerPerson(Number(existing.config?.pricePerPerson) || 0);
      setNotes(existing.config?.notes || '');
      setItems(buildPlayersFromMatch(match, existing.items || []));
    } else {
      setActiveRecordId(null);
      setTitle(formatMatchOptionLabel(match));
      setFieldPrice(0);
      setPricePerPerson(0);
      setNotes('');
      setItems(buildPlayersFromMatch(match, []));
    }
  };

  // Open an existing saved record from history bar
  const handleLoadRecord = (rec: PaymentRecord) => {
    setActiveRecordId(rec.id);
    setPaymentType(rec.type);
    setTitle(rec.title);
    setNotes(rec.config?.notes || '');
    setExpandedPlayerId(null);
    setSaveMessage('');

    if (rec.type === 'MATCH') {
      setSelectedMatchId(rec.matchId || '');
      setFieldPrice(Number(rec.config?.fieldPrice) || 0);
      setPricePerPerson(Number(rec.config?.pricePerPerson) || 0);
      const match = matches.find((m) => m.id === rec.matchId);
      setItems(match ? buildPlayersFromMatch(match, rec.items || []) : rec.items || []);
    } else if (rec.type === 'JERSEY') {
      setSelectedMatchId('');
      setJerseyCount(Number(rec.config?.jerseyCount) || rec.items?.length || 0);
      setUnitPrice(Number(rec.config?.unitPrice) || 0);
      setSponsorDiscount(Number(rec.config?.sponsorDiscount) || 0);
      setItems(rec.items || []);
    } else {
      setSelectedMatchId('');
      setFieldPrice(Number(rec.config?.fieldPrice) || 0);
      setPricePerPerson(Number(rec.config?.pricePerPerson) || 0);
      setItems(rec.items || []);
    }
  };

  // Jersey pricing computations
  const jerseyCalc = useMemo(() => {
    const qty = Math.max(0, Number(jerseyCount) || 0);
    const price = Math.max(0, Number(unitPrice) || 0);
    const sponsor = Math.max(0, Number(sponsorDiscount) || 0);
    const grossTotal = qty * price;
    const netTotal = Math.max(0, grossTotal - sponsor);
    const divisor = qty > 0 ? qty : items.length;
    const perPlayerTarget =
      divisor > 0 ? Math.max(0, Math.round(netTotal / divisor)) : Math.max(0, price);
    const sponsorPerJersey = divisor > 0 ? Math.round(sponsor / divisor) : 0;

    return {
      qty,
      price,
      sponsor,
      grossTotal,
      netTotal,
      perPlayerTarget,
      sponsorPerJersey,
    };
  }, [jerseyCount, unitPrice, sponsorDiscount, items.length]);

  // Helper: check if a jersey player is auto-checked as paid
  const isJerseyPlayerPaid = (item: PaymentPlayerItem) => {
    const paidSum = getPlayerPaidTotal(item);
    if (jerseyCalc.perPlayerTarget > 0) {
      return paidSum >= jerseyCalc.perPlayerTarget;
    }
    return Boolean(item.paid);
  };

  // Summary calculations (live updates on every checkmark or installment!)
  const summary = useMemo(() => {
    const totalPlayers = items.length;

    if (paymentType === 'JERSEY') {
      let paidCount = 0;
      let partialCount = 0;
      let unpaidCount = 0;
      let totalCollected = 0;

      for (const it of items) {
        const paidAmt = getPlayerPaidTotal(it);
        totalCollected += paidAmt;
        const lunas = isJerseyPlayerPaid(it);
        if (lunas) {
          paidCount++;
        } else if (paidAmt > 0) {
          partialCount++;
        } else {
          unpaidCount++;
        }
      }

      const expectedFromPlayers = totalPlayers * jerseyCalc.perPlayerTarget;
      const remainingFromPlayers = Math.max(0, expectedFromPlayers - totalCollected);
      const balanceVsVendor = totalCollected - jerseyCalc.netTotal;

      return {
        totalPlayers,
        paidCount,
        partialCount,
        unpaidCount,
        totalCollected,
        targetExpense: jerseyCalc.netTotal,
        expectedFromPlayers,
        remainingFromPlayers,
        balance: balanceVsVendor,
      };
    }

    // MATCH & OTHER
    const paidCount = items.filter((it) => it.paid).length;
    const unpaidCount = totalPlayers - paidCount;
    const totalCollected = paidCount * (Number(pricePerPerson) || 0);
    const expectedFromPlayers = totalPlayers * (Number(pricePerPerson) || 0);
    const remainingFromPlayers = unpaidCount * (Number(pricePerPerson) || 0);
    const balance = totalCollected - (Number(fieldPrice) || 0);

    return {
      totalPlayers,
      paidCount,
      partialCount: 0,
      unpaidCount,
      totalCollected,
      targetExpense: Number(fieldPrice) || 0,
      expectedFromPlayers,
      remainingFromPlayers,
      balance,
    };
  }, [items, paymentType, fieldPrice, pricePerPerson, jerseyCalc]);

  // Toggle paid checkmark for MATCH / OTHER
  const toggleMatchPaid = (playerId: string) => {
    setItems((prev) =>
      prev.map((it) =>
        it.playerId === playerId
          ? {
              ...it,
              paid: !it.paid,
              paidAt: !it.paid ? new Date().toISOString() : null,
            }
          : it
      )
    );
  };

  // Toggle quick lunas for JERSEY (1-tap pay remaining or clear)
  const toggleJerseyQuickLunas = (playerId: string) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.playerId !== playerId) return it;
        const paidAmt = getPlayerPaidTotal(it);
        const target = jerseyCalc.perPlayerTarget;

        if (target > 0 && paidAmt >= target) {
          // Uncheck: reset installments
          return { ...it, paid: false, paidAt: null, installments: [] };
        }

        if (target > 0) {
          const remaining = Math.max(0, target - paidAmt);
          const newInstallment: PaymentInstallment = {
            id: `ins-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            amount: remaining,
            date: new Date().toISOString(),
            note: paidAmt > 0 ? 'Pelunasan' : 'Bayar Lunas',
          };
          return {
            ...it,
            paid: true,
            paidAt: new Date().toISOString(),
            installments: [...(it.installments || []), newInstallment],
          };
        }

        return {
          ...it,
          paid: !it.paid,
          paidAt: !it.paid ? new Date().toISOString() : null,
        };
      })
    );
  };

  // Add installment to a player (JERSEY)
  const handleAddInstallment = (playerId: string, customAmount?: number, customNote?: string) => {
    const amount = customAmount !== undefined ? customAmount : parseNumericInput(installmentInput);
    if (!amount || amount <= 0) return;

    const noteText = (customNote !== undefined ? customNote : installmentNote).trim();
    const newIns: PaymentInstallment = {
      id: `ins-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      amount,
      date: new Date().toISOString(),
      note: noteText || undefined,
    };

    setItems((prev) =>
      prev.map((it) => {
        if (it.playerId !== playerId) return it;
        const nextList = [...(it.installments || []), newIns];
        const nextTotal = nextList.reduce((s, x) => s + (Number(x.amount) || 0), 0);
        const nowLunas = jerseyCalc.perPlayerTarget > 0 && nextTotal >= jerseyCalc.perPlayerTarget;
        return {
          ...it,
          installments: nextList,
          paid: nowLunas,
          paidAt: nowLunas ? it.paidAt || new Date().toISOString() : null,
        };
      })
    );

    setInstallmentInput('');
    setInstallmentNote('');
  };

  // Delete an installment from a player (JERSEY)
  const handleDeleteInstallment = (playerId: string, installmentId: string) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.playerId !== playerId) return it;
        const nextList = (it.installments || []).filter((x) => x.id !== installmentId);
        const nextTotal = nextList.reduce((s, x) => s + (Number(x.amount) || 0), 0);
        const stillLunas = jerseyCalc.perPlayerTarget > 0 && nextTotal >= jerseyCalc.perPlayerTarget;
        return {
          ...it,
          installments: nextList,
          paid: stillLunas,
          paidAt: stillLunas ? it.paidAt : null,
        };
      })
    );
  };

  // Add player to checklist (from club squad or manual guest)
  const handleAddPlayerToList = () => {
    if (selectedAddClubPlayerId) {
      const p = clubPlayers.find((cp) => cp.id === selectedAddClubPlayerId);
      if (!p) return;
      if (items.some((it) => it.playerId === p.id)) {
        alert('Pemain ini sudah ada di daftar.');
        return;
      }
      setItems((prev) => [
        ...prev,
        {
          playerId: p.id,
          name: p.name,
          number: p.number || 0,
          photoUrl: p.photoUrl || defaultPhoto,
          position: p.position || '',
          isLoan: Boolean(p.isGuest),
          paid: false,
          paidAt: null,
          installments: [],
        },
      ]);
      setSelectedAddClubPlayerId('');
      setShowAddPlayer(false);
      return;
    }

    const cleanName = manualPlayerName.trim();
    if (!cleanName) return;
    setItems((prev) => [
      ...prev,
      {
        playerId: `manual-${Date.now()}`,
        name: cleanName,
        number: 0,
        photoUrl: defaultPhoto,
        position: '',
        isLoan: true,
        paid: false,
        paidAt: null,
        installments: [],
      },
    ]);
    setManualPlayerName('');
    setShowAddPlayer(false);
  };

  const handleRemovePlayerFromList = (playerId: string) => {
    setItems((prev) => prev.filter((it) => it.playerId !== playerId));
    if (expandedPlayerId === playerId) setExpandedPlayerId(null);
  };

  // Save payment record to DB
  const handleSaveRecord = async () => {
    const finalTitle = title.trim();
    if (!finalTitle) {
      alert(
        paymentType === 'MATCH'
          ? 'Pilih pertandingan terlebih dahulu.'
          : 'Isi judul catatan pembayaran terlebih dahulu.'
      );
      return;
    }

    setSaving(true);
    setSaveMessage('');

    try {
      const normalizedItems =
        paymentType === 'JERSEY'
          ? items.map((it) => ({
              ...it,
              paid: isJerseyPlayerPaid(it),
            }))
          : items;

      const selectedMatch = matches.find((m) => m.id === selectedMatchId);

      const res = await fetch('/api/admin/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: activeRecordId,
          type: paymentType,
          title: finalTitle,
          matchId: paymentType === 'MATCH' ? selectedMatchId || null : null,
          seasonName: selectedMatch?.seasonName || String(new Date().getFullYear()),
          config:
            paymentType === 'JERSEY'
              ? {
                  jerseyCount,
                  unitPrice,
                  sponsorDiscount,
                  notes,
                }
              : {
                  fieldPrice,
                  pricePerPerson,
                  notes,
                },
          items: normalizedItems,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        alert(data.error || 'Gagal menyimpan catatan pembayaran');
        return;
      }

      if (data.record?.id) setActiveRecordId(data.record.id);
      if (Array.isArray(data.records)) setRecords(data.records);
      setSaveMessage('Catatan pembayaran berhasil disimpan!');
      setTimeout(() => setSaveMessage(''), 3000);
    } catch {
      alert('Terjadi kesalahan jaringan saat menyimpan');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRecord = async (id: string) => {
    if (!confirm('Hapus catatan pembayaran ini secara permanen?')) return;
    try {
      const res = await fetch(`/api/admin/payments?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.records)) {
        setRecords(data.records);
        if (activeRecordId === id) {
          setActiveRecordId(null);
          if (paymentType === 'MATCH') setSelectedMatchId('');
          setItems([]);
          setTitle('');
        }
      }
    } catch {
      alert('Gagal menghapus catatan');
    }
  };

  // Copy formatted WhatsApp payment report
  const handleCopyWhatsApp = async () => {
    const club = (teamName || 'TIM').toUpperCase();
    const lines: string[] = [];

    if (paymentType === 'JERSEY') {
      lines.push(`*CATATAN PEMBAYARAN JERSEY — ${club}*`);
      lines.push(`📌 ${title || 'Jersey Tim'}`);
      lines.push(`Jumlah Jersey: ${jerseyCalc.qty} pcs`);
      lines.push(`Harga Satuan: ${formatRupiah(jerseyCalc.price)}`);
      if (jerseyCalc.sponsor > 0) {
        lines.push(`Potongan Sponsor: -${formatRupiah(jerseyCalc.sponsor)}`);
      }
      lines.push(`Tagihan/Pemain: ${formatRupiah(jerseyCalc.perPlayerTarget)}`);
      lines.push('');
      items.forEach((it, i) => {
        const amt = getPlayerPaidTotal(it);
        const lunas = isJerseyPlayerPaid(it);
        const statusStr = lunas
          ? '✅ LUNAS'
          : amt > 0
            ? `🟡 Cicil ${formatRupiah(amt)} (Sisa ${formatRupiah(Math.max(0, jerseyCalc.perPlayerTarget - amt))})`
            : '⬜ Belum';
        lines.push(`${i + 1}. ${it.name} — ${statusStr}`);
      });
      lines.push('');
      lines.push(`💰 Terkumpul: *${formatRupiah(summary.totalCollected)}*`);
      lines.push(`🧾 Total Tagihan Bersih: ${formatRupiah(jerseyCalc.netTotal)}`);
      lines.push(
        summary.balance < 0
          ? `❗ Kurang / Nombok: *${formatRupiah(Math.abs(summary.balance))}*`
          : summary.balance > 0
            ? `✅ Lebihan: *+${formatRupiah(summary.balance)}*`
            : `✅ Status: *PAS / LUNAS*`
      );
    } else {
      lines.push(
        `*CATATAN PEMBAYARAN ${paymentType === 'MATCH' ? 'PERTANDINGAN' : 'KLUB'} — ${club}*`
      );
      lines.push(`📌 ${title || 'Catatan Pembayaran'}`);
      lines.push(
        `${paymentType === 'MATCH' ? 'Harga Lapang' : 'Total Biaya'}: ${formatRupiah(fieldPrice)}`
      );
      lines.push(`Iuran/Orang: ${formatRupiah(pricePerPerson)}`);
      lines.push('');
      items.forEach((it, i) => {
        lines.push(`${i + 1}. ${it.name} — ${it.paid ? '✅ Sudah Bayar' : '⬜ Belum'}`);
      });
      lines.push('');
      lines.push(`✅ Sudah Bayar: ${summary.paidCount}/${summary.totalPlayers} pemain`);
      lines.push(`💰 Total Terkumpul: *${formatRupiah(summary.totalCollected)}*`);
      lines.push(
        summary.balance < 0
          ? `❗ Total Nombok: *${formatRupiah(Math.abs(summary.balance))}*`
          : summary.balance > 0
            ? `✅ Total Lebihan: *+${formatRupiah(summary.balance)}*`
            : `✅ Status: *PAS / LUNAS*`
      );
    }

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedWa(true);
      setTimeout(() => setCopiedWa(false), 2200);
    } catch {
      alert('Gagal menyalin ke clipboard');
    }
  };

  const availableClubPlayersToAdd = clubPlayers.filter(
    (cp) => !items.some((it) => it.playerId === cp.id)
  );

  const filteredSavedRecords = records.filter((r) => r.type === paymentType);

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-8 space-y-4 sm:space-y-6">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <Link
          href="/admin/dashboard"
          className="inline-flex items-center gap-1.5 text-xs font-semibold sm:font-bold text-slate-700 sm:text-white/90 hover:text-blue-600 sm:hover:text-white bg-white sm:bg-slate-900/50 sm:backdrop-blur-md px-3 py-1.5 rounded-xl border border-slate-200 sm:border-white/15 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Kembali ke Dashboard
        </Link>

        <div className="flex items-center gap-2">
          {items.length > 0 && (
            <button
              type="button"
              onClick={handleCopyWhatsApp}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-emerald-50 text-slate-700 hover:text-emerald-700 border border-slate-200 text-xs font-bold shadow-xs transition-colors cursor-pointer"
            >
              {copiedWa ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" /> Tersalin!
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" /> Salin WA
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={handleSaveRecord}
            disabled={saving || (paymentType === 'MATCH' && !selectedMatchId)}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-extrabold uppercase tracking-wider shadow-md transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            Simpan
          </button>
        </div>
      </div>

      {/* Main Container Card */}
      <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 shadow-lg overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 sm:py-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-700 text-white flex items-center justify-center shadow-md shrink-0">
              <Wallet className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base sm:text-xl font-black uppercase text-slate-900 tracking-tight">
                Catatan Pembayaran
              </h1>
              <p className="text-[11px] text-slate-500 font-medium">
                Kelola patungan lapang pertandingan, cicilan jersey, dan iuran lainnya.
              </p>
            </div>
          </div>

          {saveMessage && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{saveMessage}</span>
            </div>
          )}
        </div>

        {/* Step 1: Mode Selector (PERTANDINGAN / JERSEY / LAINNYA) */}
        <div className="px-4 sm:px-6 pt-4 pb-3 bg-slate-50/70 border-b border-slate-200/80 space-y-3">
          <div>
            <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-2">
              Pilih Jenis Catatan Pembayaran
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { key: 'MATCH' as PaymentRecordType, label: 'Pertandingan', icon: Calendar },
                { key: 'JERSEY' as PaymentRecordType, label: 'Jersey', icon: Shirt },
                { key: 'OTHER' as PaymentRecordType, label: 'Lainnya', icon: FileText },
              ].map((opt) => {
                const Icon = opt.icon;
                const active = paymentType === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => handleChangePaymentType(opt.key)}
                    className={`flex items-center justify-center gap-1.5 sm:gap-2 px-3 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider border transition-all cursor-pointer ${
                      active
                        ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-blue-300 hover:text-blue-600'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                    <span className="truncate">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Saved Records Quick Pills for this type */}
          {filteredSavedRecords.length > 0 && (
            <div className="pt-1">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Catatan Tersimpan ({filteredSavedRecords.length})
                </span>
                {paymentType !== 'MATCH' && (
                  <button
                    type="button"
                    onClick={() => handleChangePaymentType(paymentType)}
                    className="text-[10px] font-extrabold text-blue-600 hover:text-blue-700 inline-flex items-center gap-0.5 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" /> Buat Baru
                  </button>
                )}
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                {filteredSavedRecords.map((rec) => {
                  const isActive = activeRecordId === rec.id;
                  return (
                    <div
                      key={rec.id}
                      className={`inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-full text-[11px] font-bold border shrink-0 transition-colors ${
                        isActive
                          ? 'bg-blue-50 border-blue-400 text-blue-700'
                          : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleLoadRecord(rec)}
                        className="truncate max-w-[200px] cursor-pointer text-left"
                      >
                        {rec.title}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteRecord(rec.id)}
                        className="p-0.5 rounded-full text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        title="Hapus catatan"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Form Body */}
        <div className="p-4 sm:p-6 space-y-5">
          {loading ? (
            <div className="py-12 text-center text-slate-500 text-xs font-semibold flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-blue-600" /> Memuat data...
            </div>
          ) : (
            <>
              {/* ═══════════════════════════════════════════════════ */}
              {/* FORM PENGATURAN ATAS (Sesuai Pilihan Kategori)       */}
              {/* ═══════════════════════════════════════════════════ */}
              {paymentType === 'MATCH' && (
                <div className="space-y-4">
                  {/* Dropdown Pilih Pertandingan */}
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-600 mb-1.5">
                      Pilih Pertandingan
                    </label>
                    <select
                      value={selectedMatchId}
                      onChange={(e) => handleSelectMatch(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 text-base sm:text-xs font-bold text-slate-900 focus:border-blue-500 outline-none cursor-pointer"
                    >
                      <option value="">-- Pilih Daftar Pertandingan --</option>
                      {matches.map((m) => (
                        <option key={m.id} value={m.id}>
                          {formatMatchOptionLabel(m)}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Form Harga Lapang & Harga Per Orang */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                      <label className="block text-[10px] font-black uppercase tracking-wider text-slate-600">
                        Harga Lapang (Rp)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={fieldPrice ? fieldPrice.toLocaleString('id-ID') : ''}
                        onChange={(e) => setFieldPrice(parseNumericInput(e.target.value))}
                        placeholder="Contoh: 450.000"
                        className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 text-base sm:text-sm font-black font-mono text-slate-900 focus:border-blue-500 outline-none"
                      />
                    </div>

                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="block text-[10px] font-black uppercase tracking-wider text-slate-600">
                          Harga Per Orang (Rp)
                        </label>
                        {fieldPrice > 0 && items.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setPricePerPerson(Math.ceil(fieldPrice / items.length / 1000) * 1000)
                            }
                            className="text-[10px] font-bold text-blue-600 hover:underline cursor-pointer"
                          >
                            Bagi Rata (~{formatRupiah(Math.ceil(fieldPrice / items.length / 1000) * 1000)})
                          </button>
                        )}
                      </div>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={pricePerPerson ? pricePerPerson.toLocaleString('id-ID') : ''}
                        onChange={(e) => setPricePerPerson(parseNumericInput(e.target.value))}
                        placeholder="Contoh: 35.000"
                        className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 text-base sm:text-sm font-black font-mono text-slate-900 focus:border-blue-500 outline-none"
                      />
                    </div>
                  </div>
                </div>
              )}

              {paymentType === 'JERSEY' && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-600 mb-1.5">
                      Judul / Batch Jersey
                    </label>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Contoh: Jersey Home Musim 2026"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 text-base sm:text-xs font-bold text-slate-900 focus:border-blue-500 outline-none"
                    />
                  </div>

                  {/* Form Jumlah Jersey, Harga Satuan, Potongan Sponsor */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="block text-[10px] font-black uppercase tracking-wider text-slate-600">
                          Jumlah Jersey
                        </label>
                        {items.length > 0 && jerseyCount !== items.length && (
                          <button
                            type="button"
                            onClick={() => setJerseyCount(items.length)}
                            className="text-[10px] font-bold text-blue-600 hover:underline cursor-pointer"
                          >
                            Ikuti Pemain ({items.length})
                          </button>
                        )}
                      </div>
                      <input
                        type="number"
                        min="0"
                        value={jerseyCount || ''}
                        onChange={(e) => setJerseyCount(Math.max(0, parseInt(e.target.value) || 0))}
                        placeholder="Contoh: 18"
                        className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 text-base sm:text-sm font-black font-mono text-slate-900 focus:border-blue-500 outline-none"
                      />
                    </div>

                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                      <label className="block text-[10px] font-black uppercase tracking-wider text-slate-600">
                        Harga Satuan (Rp)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={unitPrice ? unitPrice.toLocaleString('id-ID') : ''}
                        onChange={(e) => setUnitPrice(parseNumericInput(e.target.value))}
                        placeholder="Contoh: 150.000"
                        className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 text-base sm:text-sm font-black font-mono text-slate-900 focus:border-blue-500 outline-none"
                      />
                    </div>

                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                      <label className="block text-[10px] font-black uppercase tracking-wider text-slate-600">
                        Potongan Sponsor (Rp)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={sponsorDiscount ? sponsorDiscount.toLocaleString('id-ID') : ''}
                        onChange={(e) => setSponsorDiscount(parseNumericInput(e.target.value))}
                        placeholder="Contoh: 500.000"
                        className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 text-base sm:text-sm font-black font-mono text-slate-900 focus:border-blue-500 outline-none"
                      />
                    </div>
                  </div>

                  {/* Quick Tagihan Per Pemain Info Bar */}
                  <div className="px-4 py-2.5 rounded-xl bg-blue-50 border border-blue-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-blue-800">
                      Tagihan Bersih Per Pemain (Otomatis Lunas saat terpenuhi):
                    </span>
                    <span className="font-black font-mono text-blue-700 text-sm">
                      {formatRupiah(jerseyCalc.perPlayerTarget)}
                      {jerseyCalc.sponsorPerJersey > 0 && (
                        <span className="text-[10px] font-semibold text-emerald-700 ml-1.5">
                          (Hemat {formatRupiah(jerseyCalc.sponsorPerJersey)}/jersey)
                        </span>
                      )}
                    </span>
                  </div>
                </div>
              )}

              {paymentType === 'OTHER' && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-600 mb-1.5">
                      Nama Catatan Pembayaran
                    </label>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Contoh: Kas Bulanan / Daftar Turnamen / Beli Bola"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 text-base sm:text-xs font-bold text-slate-900 focus:border-blue-500 outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                      <label className="block text-[10px] font-black uppercase tracking-wider text-slate-600">
                        Total Biaya / Target (Rp)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={fieldPrice ? fieldPrice.toLocaleString('id-ID') : ''}
                        onChange={(e) => setFieldPrice(parseNumericInput(e.target.value))}
                        placeholder="Contoh: 500.000"
                        className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 text-base sm:text-sm font-black font-mono text-slate-900 focus:border-blue-500 outline-none"
                      />
                    </div>

                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="block text-[10px] font-black uppercase tracking-wider text-slate-600">
                          Iuran Per Orang (Rp)
                        </label>
                        {fieldPrice > 0 && items.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setPricePerPerson(Math.ceil(fieldPrice / items.length / 1000) * 1000)
                            }
                            className="text-[10px] font-bold text-blue-600 hover:underline cursor-pointer"
                          >
                            Bagi Rata
                          </button>
                        )}
                      </div>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={pricePerPerson ? pricePerPerson.toLocaleString('id-ID') : ''}
                        onChange={(e) => setPricePerPerson(parseNumericInput(e.target.value))}
                        placeholder="Contoh: 25.000"
                        className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 text-base sm:text-sm font-black font-mono text-slate-900 focus:border-blue-500 outline-none"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* ═══════════════════════════════════════════════════ */}
              {/* DAFTAR PEMAIN (Gaya Starting + Ceklis / Cicilan)     */}
              {/* ═══════════════════════════════════════════════════ */}
              <div className="rounded-2xl border border-slate-200 overflow-hidden">
                {/* Section Header */}
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-xs sm:text-sm font-black uppercase text-slate-900">
                      Daftar Pemain ({items.length})
                    </h2>
                    <p className="text-[10px] text-slate-500 font-medium">
                      {paymentType === 'JERSEY'
                        ? 'Klik Cicilan untuk mencatat angsuran — ceklis menyala otomatis saat lunas.'
                        : 'Ceklis di ujung kanan bagi pemain yang sudah membayar.'}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {paymentType !== 'JERSEY' && items.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const allPaid = items.every((it) => it.paid);
                          setItems((prev) =>
                            prev.map((it) => ({
                              ...it,
                              paid: !allPaid,
                              paidAt: !allPaid ? new Date().toISOString() : null,
                            }))
                          );
                        }}
                        className="px-2.5 py-1 rounded-lg bg-white hover:bg-blue-50 text-slate-600 hover:text-blue-700 border border-slate-200 text-[10px] font-bold cursor-pointer transition-colors"
                      >
                        {items.every((it) => it.paid) ? 'Reset Ceklis' : 'Ceklis Semua'}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setShowAddPlayer((v) => !v)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[10px] font-bold cursor-pointer transition-colors"
                    >
                      <UserPlus className="w-3 h-3" /> Tambah Pemain
                    </button>
                  </div>
                </div>

                {/* Inline Add Player Bar */}
                {showAddPlayer && (
                  <div className="p-3 bg-blue-50/50 border-b border-blue-200/70 flex flex-col sm:flex-row gap-2">
                    <select
                      value={selectedAddClubPlayerId}
                      onChange={(e) => {
                        setSelectedAddClubPlayerId(e.target.value);
                        if (e.target.value) setManualPlayerName('');
                      }}
                      className="flex-1 px-3 py-2 rounded-xl bg-white border border-slate-300 text-base sm:text-xs font-medium text-slate-900 outline-none"
                    >
                      <option value="">-- Pilih dari Skuad Klub --</option>
                      {availableClubPlayersToAdd.map((cp) => (
                        <option key={cp.id} value={cp.id}>
                          #{cp.number} {cp.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={manualPlayerName}
                      onChange={(e) => {
                        setManualPlayerName(e.target.value);
                        if (e.target.value) setSelectedAddClubPlayerId('');
                      }}
                      placeholder="Atau ketik nama pemain tamu..."
                      className="flex-1 px-3 py-2 rounded-xl bg-white border border-slate-300 text-base sm:text-xs font-medium text-slate-900 outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleAddPlayerToList}
                      className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer shrink-0"
                    >
                      Tambahkan
                    </button>
                  </div>
                )}

                {/* Player Rows (Starting-like UI) */}
                {items.length === 0 ? (
                  <div className="py-10 px-4 text-center space-y-1.5">
                    <Receipt className="w-8 h-8 text-slate-300 mx-auto" />
                    <p className="text-xs font-semibold text-slate-500">
                      {paymentType === 'MATCH' && !selectedMatchId
                        ? 'Pilih pertandingan di dropdown atas untuk memunculkan semua pemain yang ikut.'
                        : 'Belum ada pemain di daftar pembayaran ini.'}
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {items.map((item) => {
                      const paidAmt = getPlayerPaidTotal(item);
                      const isLunas =
                        paymentType === 'JERSEY' ? isJerseyPlayerPaid(item) : Boolean(item.paid);
                      const remainingJersey = Math.max(0, jerseyCalc.perPlayerTarget - paidAmt);
                      const isExpanded = expandedPlayerId === item.playerId;

                      return (
                        <div key={item.playerId} className="transition-colors">
                          <div
                            className={`flex items-center gap-2.5 sm:gap-3 px-3 sm:px-4 py-2.5 ${
                              isLunas ? 'bg-emerald-50/40' : 'hover:bg-slate-50/70'
                            }`}
                          >
                            {/* Avatar (sama seperti Starting) */}
                            <div className="w-8 h-8 rounded-full overflow-hidden border border-slate-200 shrink-0 bg-slate-100">
                              <img
                                src={
                                  item.photoUrl && item.photoUrl !== '/playertemplate.webp'
                                    ? item.photoUrl
                                    : defaultPhoto
                                }
                                alt={item.name}
                                className="w-full h-full object-cover object-top scale-[1.35] origin-top"
                              />
                            </div>

                            {/* Squad Number */}
                            <span className="w-5 text-center text-xs font-black text-blue-600 font-mono shrink-0">
                              {item.number || '—'}
                            </span>

                            {/* Player Name + Progress */}
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                                  {item.name}
                                </span>
                                {item.isLoan && (
                                  <span className="text-[9px] px-1 py-0.2 rounded bg-amber-100 text-amber-700 border border-amber-300 font-bold">
                                    Loan
                                  </span>
                                )}
                                {paymentType === 'MATCH' && item.isStarter !== undefined && (
                                  <span className="text-[9px] text-slate-400 font-semibold uppercase">
                                    {item.isStarter ? 'Starter' : 'Sub'}
                                  </span>
                                )}
                              </div>

                              {paymentType === 'JERSEY' && (
                                <p className="text-[10px] font-medium mt-0.5">
                                  {isLunas ? (
                                    <span className="text-emerald-600 font-bold">
                                      Lunas ({formatRupiah(paidAmt)})
                                    </span>
                                  ) : paidAmt > 0 ? (
                                    <span className="text-amber-600 font-semibold">
                                      Cicil {formatRupiah(paidAmt)} • Sisa{' '}
                                      {formatRupiah(remainingJersey)}
                                    </span>
                                  ) : (
                                    <span className="text-slate-400">
                                      Belum bayar
                                      {jerseyCalc.perPlayerTarget > 0
                                        ? ` • Tagihan ${formatRupiah(jerseyCalc.perPlayerTarget)}`
                                        : ''}
                                    </span>
                                  )}
                                </p>
                              )}
                            </div>

                            {/* Right Controls: Cicilan (Jersey) + Ceklis Sudah Bayar + Hapus */}
                            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                              {paymentType === 'JERSEY' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setExpandedPlayerId(isExpanded ? null : item.playerId);
                                    setInstallmentInput('');
                                    setInstallmentNote('');
                                  }}
                                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] sm:text-xs font-bold border transition-colors cursor-pointer ${
                                    isExpanded
                                      ? 'bg-blue-600 text-white border-blue-600'
                                      : paidAmt > 0 && !isLunas
                                        ? 'bg-amber-50 text-amber-700 border-amber-300 hover:bg-amber-100'
                                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-blue-300 hover:text-blue-700'
                                  }`}
                                >
                                  <Coins className="w-3 h-3" />
                                  <span>
                                    Cicilan
                                    {(item.installments?.length || 0) > 0
                                      ? ` (${item.installments!.length})`
                                      : ''}
                                  </span>
                                  {isExpanded ? (
                                    <ChevronUp className="w-3 h-3" />
                                  ) : (
                                    <ChevronDown className="w-3 h-3" />
                                  )}
                                </button>
                              )}

                              {/* Ceklis Sudah Bayar (Otomatis menyala di Jersey jika lunas) */}
                              <button
                                type="button"
                                onClick={() =>
                                  paymentType === 'JERSEY'
                                    ? toggleJerseyQuickLunas(item.playerId)
                                    : toggleMatchPaid(item.playerId)
                                }
                                title={
                                  isLunas
                                    ? 'Sudah Lunas (klik untuk batalkan)'
                                    : 'Tandai Lunas / Sudah Bayar'
                                }
                                className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg border-2 flex items-center justify-center transition-all cursor-pointer ${
                                  isLunas
                                    ? 'bg-emerald-500 border-emerald-500 text-white shadow-xs'
                                    : 'bg-white border-slate-300 text-transparent hover:border-emerald-400'
                                }`}
                              >
                                <Check className="w-4 h-4 stroke-[3]" />
                              </button>

                              {/* Hapus pemain dari list */}
                              <button
                                type="button"
                                onClick={() => handleRemovePlayerFromList(item.playerId)}
                                title="Keluarkan dari daftar"
                                className="p-1 rounded-lg text-slate-300 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Expandable Cicilan Panel (Khusus Mode JERSEY) */}
                          {paymentType === 'JERSEY' && isExpanded && (
                            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200/70 space-y-3">
                              {/* Existing Installments */}
                              {(item.installments || []).length > 0 ? (
                                <div className="space-y-1.5">
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                                    Riwayat Cicilan ({item.name})
                                  </span>
                                  {(item.installments || []).map((ins, idx) => (
                                    <div
                                      key={ins.id}
                                      className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs"
                                    >
                                      <div className="min-w-0">
                                        <span className="font-black font-mono text-emerald-700">
                                          #{idx + 1} · {formatRupiah(ins.amount)}
                                        </span>
                                        {ins.note && (
                                          <span className="text-slate-500 ml-1.5">({ins.note})</span>
                                        )}
                                        <span className="text-[10px] text-slate-400 block">
                                          {new Date(ins.date).toLocaleDateString('id-ID', {
                                            day: 'numeric',
                                            month: 'short',
                                            year: 'numeric',
                                            timeZone: WIB_TIMEZONE,
                                          })}
                                        </span>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleDeleteInstallment(item.playerId, ins.id)
                                        }
                                        className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                                        title="Hapus cicilan"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <p className="text-[11px] text-slate-500 italic">
                                  Belum ada cicilan tercatat untuk {item.name}.
                                </p>
                              )}

                              {/* Add New Installment Form */}
                              <div className="flex flex-col sm:flex-row gap-2">
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  value={installmentInput}
                                  onChange={(e) => {
                                    const num = parseNumericInput(e.target.value);
                                    setInstallmentInput(num ? num.toLocaleString('id-ID') : '');
                                  }}
                                  placeholder="Nominal cicilan (Rp)..."
                                  className="flex-1 px-3 py-2 rounded-xl bg-white border border-slate-300 text-base sm:text-xs font-mono font-bold text-slate-900 outline-none focus:border-blue-500"
                                />
                                <input
                                  type="text"
                                  value={installmentNote}
                                  onChange={(e) => setInstallmentNote(e.target.value)}
                                  placeholder="Catatan (opsional, mis. DP)"
                                  className="flex-1 px-3 py-2 rounded-xl bg-white border border-slate-300 text-base sm:text-xs text-slate-900 outline-none focus:border-blue-500"
                                />
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleAddInstallment(item.playerId)}
                                    className="flex-1 sm:flex-none px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer"
                                  >
                                    + Catat
                                  </button>
                                  {remainingJersey > 0 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleAddInstallment(
                                          item.playerId,
                                          remainingJersey,
                                          paidAmt > 0 ? 'Pelunasan' : 'Bayar Lunas'
                                        )
                                      }
                                      className="flex-1 sm:flex-none px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                                    >
                                      Lunasi ({formatRupiah(remainingJersey)})
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* ═══════════════════════════════════════════════════ */}
              {/* RINCIAN HITUNGAN PEMBAYARAN (LIVE)                  */}
              {/* ═══════════════════════════════════════════════════ */}
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
                  <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-slate-900">
                    Rincian Pembayaran
                  </h3>
                  <span className="text-[10px] sm:text-xs font-bold text-slate-500">
                    {summary.paidCount}/{summary.totalPlayers} Lunas
                    {paymentType === 'JERSEY' && summary.partialCount > 0
                      ? ` • ${summary.partialCount} Cicil`
                      : ''}
                    {summary.unpaidCount > 0 ? ` • ${summary.unpaidCount} Belum` : ''}
                  </span>
                </div>

                {/* Breakdown Rows */}
                <div className="space-y-2 text-xs sm:text-sm">
                  {paymentType === 'JERSEY' ? (
                    <>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600 font-medium">
                          Total Harga Kotor ({jerseyCalc.qty} × {formatRupiah(jerseyCalc.price)})
                        </span>
                        <span className="font-bold font-mono text-slate-900">
                          {formatRupiah(jerseyCalc.grossTotal)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600 font-medium">Potongan Sponsor</span>
                        <span className="font-bold font-mono text-emerald-600">
                          -{formatRupiah(jerseyCalc.sponsor)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between border-t border-slate-200 pt-2">
                        <span className="text-slate-700 font-bold">Total Tagihan Bersih</span>
                        <span className="font-black font-mono text-slate-900">
                          {formatRupiah(jerseyCalc.netTotal)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600 font-medium">Tagihan Per Pemain</span>
                        <span className="font-bold font-mono text-blue-600">
                          {formatRupiah(jerseyCalc.perPlayerTarget)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600 font-medium">
                          Total Terkumpul (Lunas + Cicilan)
                        </span>
                        <span className="font-black font-mono text-emerald-700">
                          {formatRupiah(summary.totalCollected)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600 font-medium">
                          Sisa Belum Dibayar Pemain
                        </span>
                        <span className="font-bold font-mono text-amber-600">
                          {formatRupiah(summary.remainingFromPlayers)}
                        </span>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600 font-medium">
                          Total Terkumpul ({summary.paidCount} ceklis ×{' '}
                          {formatRupiah(pricePerPerson)})
                        </span>
                        <span className="font-black font-mono text-emerald-700">
                          {formatRupiah(summary.totalCollected)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600 font-medium">
                          {paymentType === 'MATCH' ? 'Harga Lapang' : 'Total Biaya / Target'}
                        </span>
                        <span className="font-bold font-mono text-slate-900">
                          {formatRupiah(fieldPrice)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600 font-medium">
                          Sisa Belum Bayar ({summary.unpaidCount} pemain ×{' '}
                          {formatRupiah(pricePerPerson)})
                        </span>
                        <span className="font-bold font-mono text-amber-600">
                          {formatRupiah(summary.remainingFromPlayers)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600 font-medium">
                          Potensi Total Jika Semua Bayar ({summary.totalPlayers} pemain)
                        </span>
                        <span className="font-bold font-mono text-slate-700">
                          {formatRupiah(summary.expectedFromPlayers)}
                        </span>
                      </div>
                    </>
                  )}
                </div>

                {/* TOTAL NOMBOK / LEBIHAN HIGHLIGHT BOX */}
                <div
                  className={`p-3.5 sm:p-4 rounded-xl border flex items-center justify-between gap-3 ${
                    summary.balance < 0
                      ? 'bg-rose-50 border-rose-300 text-rose-800'
                      : summary.balance > 0
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                        : 'bg-blue-50 border-blue-300 text-blue-800'
                  }`}
                >
                  <div>
                    <span className="text-[10px] sm:text-xs font-black uppercase tracking-wider block">
                      {summary.balance < 0
                        ? 'TOTAL NOMBOK / KURANG'
                        : summary.balance > 0
                          ? 'TOTAL LEBIHAN (MASUK KAS)'
                          : 'STATUS PEMBAYARAN'}
                    </span>
                    <span className="text-[10px] opacity-80 font-medium">
                      {summary.balance < 0
                        ? 'Selisih kekurangan uang terkumpul terhadap total biaya'
                        : summary.balance > 0
                          ? 'Selisih kelebihan uang terkumpul di atas total biaya'
                          : 'Uang terkumpul pas 100% menutupi total biaya'}
                    </span>
                  </div>
                  <span className="text-lg sm:text-2xl font-black font-mono shrink-0">
                    {summary.balance < 0
                      ? formatRupiah(Math.abs(summary.balance))
                      : summary.balance > 0
                        ? `+${formatRupiah(summary.balance)}`
                        : 'PAS'}
                  </span>
                </div>

                {/* Optional Notes */}
                <div className="pt-1">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Catatan Tambahan (Opsional)
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Contoh: Uang dipegang bendahara / sudah DP lapang Rp 100.000..."
                    className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-base sm:text-xs text-slate-800 outline-none focus:border-blue-400"
                  />
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
