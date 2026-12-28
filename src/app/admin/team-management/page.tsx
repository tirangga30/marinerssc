'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Shield, Lock, Unlock, KeyRound, ArrowLeft, Save, Upload,
  Users, Image as ImageIcon, Sparkles, Check, AlertCircle,
  Eye, EyeOff, UserPlus, Trash2, Edit3, RefreshCw,
  QrCode, Smartphone, Radio, ExternalLink, XCircle,
  Cake, Send, Clock, Sun, Moon, MapPin, Plus
} from 'lucide-react';
import ColorWheelPicker from '@/components/admin/ColorWheelPicker';
import BmkgRegionSelector from '@/components/admin/BmkgRegionSelector';

export default function TeamManagementPage() {
  const router = useRouter();

  // PIN Gate State
  const [isUnlocked, setIsUnlocked] = useState<boolean | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [pinLoading, setPinLoading] = useState(false);
  const [showPin, setShowPin] = useState(false);

  // Active Tab
  const [activeTab, setActiveTab] = useState<'identity' | 'wallpapers' | 'venues' | 'whatsapp' | 'users' | 'security'>('identity');

  // Notification Toast
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Settings State
  const [teamName, setTeamName] = useState('TEAM');
  const [teamLogo, setTeamLogo] = useState('/defaultteam.webp');
  const [clubType, setClubType] = useState('SOCCER CLUB');
  const [clubBio, setClubBio] = useState('Klub Sepak Bola Profesional. Berkomitmen menjunjung tinggi keunggulan, sportivitas, dan meraih kejayaan di setiap kompetisi.');
  const [playerDefaultPhoto, setPlayerDefaultPhoto] = useState('/playertemplate.webp');
  const [loginWallpaper, setLoginWallpaper] = useState('/NYCOMP.webp');
  const [adminWallpaper, setAdminWallpaper] = useState('/stadium.webp');
  const [playerCardBg, setPlayerCardBg] = useState('/bgprofil2.webp');
  const [matchCardBg, setMatchCardBg] = useState('/stadium.webp');
  const [teamStatsBg, setTeamStatsBg] = useState('');
  const [themeMode, setThemeMode] = useState<'light' | 'dark'>('light');
  const [lightBgColor, setLightBgColor] = useState('#f8fafc');
  const [darkBgColor, setDarkBgColor] = useState('#0a162e');
  const [isCommunityEnabled, setIsCommunityEnabled] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);

  // WhatsApp Integration State (2 Pilihan: Tanpa WA vs Scan QR)
  const [whatsappMode, setWhatsappMode] = useState<'disabled' | 'scan'>('disabled');
  const [whatsappToken, setWhatsappToken] = useState('');
  const [whatsappStatus, setWhatsappStatus] = useState<string>('disconnected');
  const [whatsappDevice, setWhatsappDevice] = useState<string | null>(null);
  const [checkingGateway, setCheckingGateway] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [showWaToken, setShowWaToken] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [savingWaSettings, setSavingWaSettings] = useState(false);

  // WhatsApp Birthday Auto-Greeting State
  const [whatsappBirthdayEnabled, setWhatsappBirthdayEnabled] = useState(true);
  const [whatsappBirthdayGroupId, setWhatsappBirthdayGroupId] = useState('');
  const [whatsappBirthdayGroupName, setWhatsappBirthdayGroupName] = useState('');
  const [whatsappGroups, setWhatsappGroups] = useState<Array<{ id: string; name: string }>>([]);
  const [loadingGroups, setLoadingGroups] = useState(false);
  const [testingBirthday, setTestingBirthday] = useState(false);

  // Users State
  const [users, setUsers] = useState<any[]>([]);

  // Venues State (Daftar Lapangan, Google Maps & Lokasi BMKG)
  const [venues, setVenues] = useState<
    Array<{ id: string; name: string; mapsUrl: string | null; weatherAdm4?: string | null; weatherRegionName?: string | null }>
  >([]);
  const [loadingVenues, setLoadingVenues] = useState(false);
  const [venueNameInput, setVenueNameInput] = useState('');
  const [venueMapsInput, setVenueMapsInput] = useState('');
  const [venueWeatherAdm4, setVenueWeatherAdm4] = useState('');
  const [venueWeatherRegionName, setVenueWeatherRegionName] = useState('');
  const [editingVenueId, setEditingVenueId] = useState<string | null>(null);
  const [savingVenue, setSavingVenue] = useState(false);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [showAddUserModal, setShowAddUserModal] = useState(false);
  const [editingUser, setEditingUser] = useState<any | null>(null);
  const [userFormData, setUserFormData] = useState({ name: '', email: '', password: '' });
  const [userFormLoading, setUserFormLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // PIN Change State
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinChangeLoading, setPinChangeLoading] = useState(false);

  const showToast = (type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 4000);
  };

  // Check PIN unlock status on mount
  useEffect(() => {
    fetch('/api/admin/system-settings/verify-pin')
      .then((res) => res.json())
      .then((data) => {
        setIsUnlocked(Boolean(data.unlocked));
        if (data.unlocked) {
          loadSettings();
          loadUsers();
          loadVenues();
        }
      })
      .catch(() => setIsUnlocked(false));
  }, []);

  const waRequestIdRef = React.useRef(0);

  const checkWhatsAppGateway = async (allowModeSync = true) => {
    const reqId = ++waRequestIdRef.current;
    setCheckingGateway(true);
    try {
      const res = await fetch('/api/admin/whatsapp-gateway', { cache: 'no-store' });
      const data = await res.json();
      if (reqId !== waRequestIdRef.current) return;
      if (res.ok && data) {
        setWhatsappStatus(data.status || 'disconnected');
        setWhatsappDevice(data.device || null);
        if (data.rawToken) setWhatsappToken(data.rawToken);
        if (allowModeSync && data.mode) {
          setWhatsappMode(data.mode === 'scan' ? 'scan' : 'disabled');
        }
      }
    } catch (err) {
      console.error('Error checking WA gateway:', err);
    } finally {
      if (reqId === waRequestIdRef.current) {
        setCheckingGateway(false);
      }
    }
  };

  const loadSettings = () => {
    fetch('/api/admin/system-settings', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (data) {
          if (data.teamName) setTeamName(data.teamName);
          if (data.teamLogo) setTeamLogo(data.teamLogo);
          if (data.clubType) setClubType(data.clubType);
          if (data.clubBio) setClubBio(data.clubBio);
          if (data.playerDefaultPhoto) setPlayerDefaultPhoto(data.playerDefaultPhoto);
          if (data.loginWallpaper) setLoginWallpaper(data.loginWallpaper);
          if (data.adminWallpaper) setAdminWallpaper(data.adminWallpaper);
          if (data.playerCardBg) setPlayerCardBg(data.playerCardBg);
          if (data.matchCardBg) setMatchCardBg(data.matchCardBg);
          if (data.teamStatsBg !== undefined) setTeamStatsBg(data.teamStatsBg || '');
          if (data.themeMode) setThemeMode(data.themeMode === 'dark' ? 'dark' : 'light');
          if (data.lightBgColor) setLightBgColor(data.lightBgColor);
          if (data.darkBgColor) setDarkBgColor(data.darkBgColor);
          if (data.isCommunityEnabled !== undefined) setIsCommunityEnabled(Boolean(data.isCommunityEnabled));
          if (data.whatsappMode) setWhatsappMode(data.whatsappMode === 'scan' ? 'scan' : 'disabled');
          if (data.whatsappToken) setWhatsappToken(data.whatsappToken);
          if (data.whatsappConnectedPhone) setWhatsappDevice(data.whatsappConnectedPhone);
          if (data.whatsappBirthdayEnabled !== undefined) setWhatsappBirthdayEnabled(Boolean(data.whatsappBirthdayEnabled));
          if (data.whatsappBirthdayGroupId !== undefined) setWhatsappBirthdayGroupId(data.whatsappBirthdayGroupId || '');
          if (data.whatsappBirthdayGroupName !== undefined) setWhatsappBirthdayGroupName(data.whatsappBirthdayGroupName || '');
        }
      })
      .catch((err) => console.error('Error loading settings:', err))
      .finally(() => {
        checkWhatsAppGateway(false);
      });
  };

  // Auto-poll WhatsApp device status when QR Code modal is open
  useEffect(() => {
    if (!showQrModal) return;
    const interval = setInterval(async () => {
      try {
        const res = await fetch('/api/admin/whatsapp-gateway');
        const data = await res.json();
        if (res.ok && data.status === 'connected') {
          setWhatsappStatus('connected');
          setWhatsappDevice(data.device || null);
          setShowQrModal(false);
          showToast('success', 'WhatsApp Nomor Baru Berhasil Terhubung!');
        }
      } catch {}
    }, 3000);
    return () => clearInterval(interval);
  }, [showQrModal]);

  const handleSaveWhatsAppSettings = async (
    targetMode?: 'disabled' | 'scan',
    targetToken?: string,
    overrideBirthday?: { enabled?: boolean; groupId?: string; groupName?: string }
  ) => {
    const prevMode = whatsappMode;
    const modeToSave = targetMode !== undefined ? targetMode : whatsappMode;
    const tokenToSave = targetToken !== undefined ? targetToken : whatsappToken;
    const bdayEnabled = overrideBirthday?.enabled !== undefined ? overrideBirthday.enabled : whatsappBirthdayEnabled;
    const bdayGroupId = overrideBirthday?.groupId !== undefined ? overrideBirthday.groupId : whatsappBirthdayGroupId;
    const bdayGroupName = overrideBirthday?.groupName !== undefined ? overrideBirthday.groupName : whatsappBirthdayGroupName;

    // Batalkan / abaikan respons checkWhatsAppGateway sebelumnya agar tidak menimpa pilihan user
    waRequestIdRef.current += 1;
    setWhatsappMode(modeToSave);
    setSavingWaSettings(true);
    try {
      const res = await fetch('/api/admin/system-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          whatsappMode: modeToSave,
          whatsappToken: tokenToSave,
          whatsappBirthdayEnabled: bdayEnabled,
          whatsappBirthdayGroupId: bdayGroupId,
          whatsappBirthdayGroupName: bdayGroupName,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setWhatsappMode(prevMode);
        showToast('error', data.error || 'Gagal menyimpan pengaturan WhatsApp');
      } else {
        const savedMode = data.settings?.whatsappMode === 'scan' ? 'scan' : modeToSave;
        setWhatsappMode(savedMode);
        showToast(
          'success',
          savedMode === 'disabled'
            ? 'Mode Tanpa WA (Nonaktif) berhasil diaktifkan!'
            : 'Pengaturan WhatsApp berhasil disimpan!'
        );
        if (savedMode === 'disabled') {
          setWhatsappStatus('disconnected');
        } else {
          checkWhatsAppGateway(false);
        }
      }
    } catch {
      setWhatsappMode(prevMode);
      showToast('error', 'Terjadi kesalahan jaringan saat menyimpan WhatsApp');
    } finally {
      setSavingWaSettings(false);
    }
  };

  const handleFetchWhatsAppGroups = async () => {
    if (!whatsappToken.trim()) {
      showToast('error', 'Token WhatsApp wajib diisi');
      return;
    }
    setLoadingGroups(true);
    try {
      const res = await fetch('/api/admin/whatsapp-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'get-groups', token: whatsappToken }),
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.groups) && data.groups.length > 0) {
        setWhatsappGroups(data.groups);
        showToast('success', `Berhasil menemukan ${data.groups.length} grup WhatsApp!`);
      } else {
        showToast('error', data.error || 'Tidak ada grup ditemukan atau WhatsApp belum terhubung');
      }
    } catch {
      showToast('error', 'Gagal mengambil daftar grup WhatsApp');
    } finally {
      setLoadingGroups(false);
    }
  };

  const handleTestBirthdaySend = async () => {
    if (!whatsappToken.trim()) {
      showToast('error', 'Token WhatsApp Gateway belum diisi');
      return;
    }
    if (!whatsappBirthdayGroupId.trim()) {
      showToast('error', 'Target Grup WhatsApp belum dipilih atau diisi');
      return;
    }

    setTestingBirthday(true);
    try {
      const res = await fetch('/api/cron/birthday', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          test: true,
          targetGroupId: whatsappBirthdayGroupId.trim(),
          playerName: 'Contoh Pemain',
          age: 24,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast('success', 'Pesan tes ucapan ulang tahun berhasil dikirim ke grup!');
      } else {
        showToast('error', data.error || data.message || 'Gagal mengirim pesan tes ke grup');
      }
    } catch {
      showToast('error', 'Gagal menghubungi server untuk tes pengiriman');
    } finally {
      setTestingBirthday(false);
    }
  };

  const handleOpenQrModal = async () => {
    if (!whatsappToken.trim()) {
      showToast('error', 'Masukkan Token WhatsApp terlebih dahulu');
      return;
    }
    setQrLoading(true);
    setShowQrModal(true);
    setQrUrl(null);
    try {
      const res = await fetch('/api/admin/whatsapp-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'qr', token: whatsappToken }),
      });
      const data = await res.json();
      if (res.ok && data.url) {
        setQrUrl(data.url);
      } else {
        showToast('error', data.error || data.message || 'Gagal memuat QR Code. Pastikan Token valid.');
      }
    } catch {
      showToast('error', 'Terjadi kesalahan jaringan saat meminta QR Code');
    } finally {
      setQrLoading(false);
    }
  };

  const handleDisconnectDevice = async () => {
    if (!confirm('Putuskan koneksi nomor lama agar Anda dapat memindai (scan) nomor baru?')) return;
    setDisconnecting(true);
    try {
      const res = await fetch('/api/admin/whatsapp-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'disconnect', token: whatsappToken }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast('success', 'Nomor lama berhasil diputuskan. Silakan scan nomor baru!');
        setWhatsappStatus('disconnected');
        setWhatsappDevice(null);
        handleOpenQrModal();
      } else {
        showToast('error', data.error || 'Gagal memutuskan nomor');
      }
    } catch {
      showToast('error', 'Terjadi kesalahan jaringan saat memutus koneksi');
    } finally {
      setDisconnecting(false);
    }
  };

  const loadUsers = () => {
    setLoadingUsers(true);
    fetch('/api/admin/users')
      .then((res) => res.json())
      .then((data) => {
        if (data.users) setUsers(data.users);
      })
      .catch((err) => console.error('Error loading users:', err))
      .finally(() => setLoadingUsers(false));
  };

  // Handle PIN unlock submission
  const handleUnlockPin = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!pinInput.trim()) {
      setPinError('Masukkan PIN keamanan');
      return;
    }

    setPinLoading(true);
    setPinError('');

    try {
      const res = await fetch('/api/admin/system-settings/verify-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: pinInput }),
      });

      const data = await res.json();
      if (!res.ok) {
        setPinError(data.error || 'PIN keamanan salah');
      } else {
        setIsUnlocked(true);
        loadSettings();
        loadUsers();
        loadVenues();
      }
    } catch {
      setPinError('Terjadi kesalahan jaringan');
    } finally {
      setPinLoading(false);
    }
  };

  // Lock the portal again
  const handleLockPortal = async () => {
    await fetch('/api/admin/system-settings/verify-pin', { method: 'DELETE' });
    setIsUnlocked(false);
    setPinInput('');
  };

  // Upload handler for team logo or wallpapers
  const handleFileUpload = async (file: File, folder: 'team' | 'wallpapers' | 'players', callback: (url: string) => void) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('folder', folder);

    try {
      const res = await fetch('/api/upload', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        showToast('error', data.error || 'Gagal mengunggah file');
      } else {
        callback(data.url);
        showToast('success', 'Gambar berhasil diunggah!');
      }
    } catch {
      showToast('error', 'Gagal mengunggah file (kesalahan jaringan)');
    }
  };

  const loadVenues = async () => {
    setLoadingVenues(true);
    try {
      const res = await fetch('/api/venues', { cache: 'no-store' });
      const data = await res.json();
      if (Array.isArray(data?.venues)) {
        setVenues(data.venues);
      }
    } catch (err) {
      console.error('Error loading venues:', err);
    } finally {
      setLoadingVenues(false);
    }
  };

  const handleSaveVenue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!venueNameInput.trim()) {
      showToast('error', 'Nama lapangan wajib diisi');
      return;
    }
    setSavingVenue(true);
    try {
      const isEdit = Boolean(editingVenueId);
      const res = await fetch('/api/venues', {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(isEdit ? { id: editingVenueId } : {}),
          name: venueNameInput.trim(),
          mapsUrl: venueMapsInput.trim(),
          weatherAdm4: venueWeatherAdm4.trim() || null,
          weatherRegionName: venueWeatherRegionName.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('error', data.error || 'Gagal menyimpan lapangan');
      } else {
        if (Array.isArray(data.venues)) setVenues(data.venues);
        setVenueNameInput('');
        setVenueMapsInput('');
        setVenueWeatherAdm4('');
        setVenueWeatherRegionName('');
        setEditingVenueId(null);
        showToast('success', isEdit ? 'Data lapangan berhasil diperbarui!' : 'Lapangan baru berhasil ditambahkan!');
      }
    } catch {
      showToast('error', 'Terjadi kesalahan jaringan saat menyimpan lapangan');
    } finally {
      setSavingVenue(false);
    }
  };

  const handleDeleteVenue = async (venue: { id: string; name: string }) => {
    if (!confirm(`Hapus lapangan "${venue.name}" dari daftar pilihan?`)) return;
    try {
      const res = await fetch(`/api/venues?id=${encodeURIComponent(venue.id)}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) {
        showToast('error', data.error || 'Gagal menghapus lapangan');
      } else {
        if (Array.isArray(data.venues)) setVenues(data.venues);
        if (editingVenueId === venue.id) {
          setEditingVenueId(null);
          setVenueNameInput('');
          setVenueMapsInput('');
          setVenueWeatherAdm4('');
          setVenueWeatherRegionName('');
        }
        showToast('success', 'Lapangan berhasil dihapus');
      }
    } catch {
      showToast('error', 'Terjadi kesalahan jaringan saat menghapus lapangan');
    }
  };

  // Save Settings (Identity or Wallpapers)
  const handleSaveSettings = async () => {
    setSavingSettings(true);
    try {
      const res = await fetch('/api/admin/system-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          teamName,
          teamLogo,
          clubType,
          clubBio,
          playerDefaultPhoto,
          loginWallpaper,
          adminWallpaper,
          playerCardBg,
          matchCardBg,
          teamStatsBg,
          themeMode,
          lightBgColor,
          darkBgColor,
          isCommunityEnabled,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        showToast('error', data.error || 'Gagal menyimpan pengaturan');
      } else {
        showToast('success', 'Pengaturan tim berhasil disimpan!');
        window.dispatchEvent(new Event('system_settings_updated'));
      }
    } catch {
      showToast('error', 'Terjadi kesalahan jaringan');
    } finally {
      setSavingSettings(false);
    }
  };

  // Change PIN handler
  const handleChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPin || !newPin || !confirmPin) {
      showToast('error', 'Semua kolom PIN wajib diisi');
      return;
    }

    if (newPin !== confirmPin) {
      showToast('error', 'Konfirmasi PIN baru tidak cocok');
      return;
    }

    if (newPin.length < 4 || newPin.length > 8) {
      showToast('error', 'PIN baru harus 4-8 digit angka');
      return;
    }

    setPinChangeLoading(true);
    try {
      const res = await fetch('/api/admin/system-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPin,
          newPin,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        showToast('error', data.error || 'Gagal memperbarui PIN');
      } else {
        showToast('success', 'PIN Keamanan berhasil diperbarui!');
        setCurrentPin('');
        setNewPin('');
        setConfirmPin('');
      }
    } catch {
      showToast('error', 'Terjadi kesalahan jaringan');
    } finally {
      setPinChangeLoading(false);
    }
  };

  // User Management Handlers
  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserFormLoading(true);

    try {
      const url = editingUser ? `/api/admin/users/${editingUser.id}` : '/api/admin/users';
      const method = editingUser ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(userFormData),
      });

      const data = await res.json();
      if (!res.ok) {
        showToast('error', data.error || 'Gagal menyimpan pengguna');
      } else {
        showToast('success', editingUser ? 'Pengguna diperbarui!' : 'Pengguna baru ditambahkan!');
        setShowAddUserModal(false);
        setEditingUser(null);
        setUserFormData({ name: '', email: '', password: '' });
        loadUsers();
      }
    } catch {
      showToast('error', 'Terjadi kesalahan jaringan');
    } finally {
      setUserFormLoading(false);
    }
  };

  const handleDeleteUser = async (id: string, name: string) => {
    if (!confirm(`Hapus pengguna admin "${name}"?`)) return;

    try {
      const res = await fetch(`/api/admin/users/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) {
        showToast('error', data.error || 'Gagal menghapus pengguna');
      } else {
        showToast('success', 'Pengguna berhasil dihapus');
        loadUsers();
      }
    } catch {
      showToast('error', 'Gagal menghapus pengguna');
    }
  };

  // Still checking initial unlock state
  if (isUnlocked === null) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-3 border-sky-400 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Memeriksa Keamanan...</p>
        </div>
      </div>
    );
  }

  // ══════════════════════════════════════════════════════════
  // RENDER: PIN GATE (PORTAL TERKUNCI)
  // ══════════════════════════════════════════════════════════
  if (!isUnlocked) {
    return (
      <div className="max-w-md mx-auto px-4 py-12 sm:py-20 animate-fadeIn">
        <div className="bg-white p-6 sm:p-8 rounded-3xl border border-slate-200 shadow-xl text-center space-y-6 relative overflow-hidden">
          <div className="absolute top-0 right-0 w-48 h-48 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />
          <div className="absolute bottom-0 left-0 w-48 h-48 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />

          {/* Logo / Shield Icon */}
          <div className="relative mx-auto w-20 h-20 rounded-2xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center text-white shadow-xl shadow-amber-500/20 border border-white/20">
            <Lock className="w-9 h-9 text-white" />
            <span className="absolute -bottom-2 -right-2 px-2 py-0.5 rounded-full bg-blue-600 text-white text-[9px] font-black uppercase tracking-wider shadow">
              PIN
            </span>
          </div>

          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold uppercase tracking-wider">
              <Shield className="w-3 h-3 text-amber-600" />
              Area Khusus Pengelola
            </div>
            <h1 className="text-xl sm:text-2xl font-black uppercase text-slate-900 tracking-tight">
              Team Management
            </h1>
          </div>

          {pinError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center justify-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{pinError}</span>
            </div>
          )}

          {/* Clean PIN Input Field */}
          <form onSubmit={handleUnlockPin} className="space-y-4">
            <div className="relative max-w-xs mx-auto">
              <input
                type={showPin ? 'text' : 'password'}
                inputMode="numeric"
                maxLength={8}
                value={pinInput}
                onChange={(e) => {
                  setPinInput(e.target.value.replace(/[^0-9]/g, ''));
                  setPinError('');
                }}
                placeholder="Masukkan PIN"
                autoFocus
                className="w-full py-3.5 px-4 text-center text-xl font-mono tracking-[0.3em] rounded-2xl bg-slate-50 border border-slate-300 focus:border-blue-500 text-slate-900 outline-hidden shadow-inner transition-all placeholder:text-xs placeholder:tracking-normal placeholder-slate-400 font-bold"
              />
              <button
                type="button"
                onClick={() => setShowPin(!showPin)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1.5 transition-colors cursor-pointer"
                title={showPin ? 'Sembunyikan PIN' : 'Tampilkan PIN'}
              >
                {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            <button
              type="submit"
              disabled={pinLoading || !pinInput}
              className="w-full max-w-xs mx-auto py-3 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white font-black text-xs uppercase tracking-widest shadow-md transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-2"
            >
              {pinLoading ? (
                <>
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  Membuka...
                </>
              ) : (
                <>
                  <KeyRound className="w-4 h-4 text-white" />
                  Buka Portal
                </>
              )}
            </button>
          </form>

          {/* Kembali ke Dashboard Button */}
          <div className="pt-3">
            <button
              type="button"
              onClick={() => {
                try {
                  router.push('/admin/dashboard');
                } catch {
                  window.location.href = '/admin/dashboard';
                }
              }}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-slate-900 border border-slate-200 text-xs font-bold uppercase transition-all cursor-pointer shadow-sm active:scale-95"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-blue-600" />
              <span>Kembali ke Dashboard</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ══════════════════════════════════════════════════════════
  // RENDER: UNLOCKED TEAM MANAGEMENT PORTAL
  // ══════════════════════════════════════════════════════════
  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-6 sm:space-y-8 animate-fadeIn">
      
      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed top-5 right-5 z-50 px-4 py-3 rounded-2xl border text-xs font-bold shadow-2xl flex items-center gap-2.5 backdrop-blur-xl animate-bounce-short ${
            toast.type === 'success'
              ? 'bg-emerald-950/90 border-emerald-500/40 text-emerald-200'
              : 'bg-red-950/90 border-red-500/40 text-red-200'
          }`}
        >
          {toast.type === 'success' ? (
            <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      {/* Top Banner */}
      <div className="bg-white p-4 sm:p-7 rounded-xl sm:rounded-3xl border border-slate-200 flex items-center justify-between gap-3 sm:gap-4 shadow-2xs sm:shadow-sm relative overflow-hidden">
        <div className="space-y-0.5 sm:space-y-1 text-left min-w-0">
          <div className="hidden sm:inline-flex items-center gap-2 px-3 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold uppercase tracking-widest">
            <Unlock className="w-3.5 h-3.5 text-amber-600" />
            Portal Team Management · Akses Terbuka
          </div>
          <h1 className="text-base sm:text-3xl font-bold sm:font-black uppercase text-slate-900 tracking-tight flex items-center gap-2">
            <span className="truncate">Team Management</span>
            <span className="hidden sm:inline-block w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
          </h1>
          <p className="text-[11px] sm:text-xs text-slate-500 sm:text-slate-600 line-clamp-1 sm:line-clamp-none">
            Kelola logo klub, nama tim, wallpaper login &amp; panel admin, pengguna admin, serta keamanan PIN.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={handleLockPortal}
            className="px-3 sm:px-3.5 py-2 rounded-lg sm:rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[11px] sm:text-xs font-bold uppercase flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs sm:shadow-xs whitespace-nowrap"
          >
            <Lock className="w-3.5 h-3.5" /> <span className="hidden sm:inline">Kunci Portal</span><span className="sm:hidden">Kunci</span>
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1 sm:gap-2 p-1 sm:p-1.5 bg-white rounded-xl sm:rounded-2xl overflow-x-auto border border-slate-200 shadow-2xs sm:shadow-sm max-w-full">
        <button
          onClick={() => setActiveTab('identity')}
          className={`flex-1 min-w-[110px] sm:min-w-[120px] py-2 sm:py-2.5 px-2.5 sm:px-3 rounded-lg sm:rounded-xl text-[11px] sm:text-xs font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
            activeTab === 'identity'
              ? 'bg-blue-600 sm:bg-gradient-to-br sm:from-blue-600 sm:to-blue-800 text-white sm:shadow-md'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <Shield className={`w-3.5 h-3.5 ${activeTab === 'identity' ? 'text-white' : 'text-slate-500'}`} />
          <span>Identitas Tim</span>
        </button>

        <button
          onClick={() => setActiveTab('wallpapers')}
          className={`flex-1 min-w-[110px] sm:min-w-[120px] py-2 sm:py-2.5 px-2.5 sm:px-3 rounded-lg sm:rounded-xl text-[11px] sm:text-xs font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
            activeTab === 'wallpapers'
              ? 'bg-blue-600 sm:bg-gradient-to-br sm:from-blue-600 sm:to-blue-800 text-white sm:shadow-md'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <ImageIcon className={`w-3.5 h-3.5 ${activeTab === 'wallpapers' ? 'text-white' : 'text-slate-500'}`} />
          <span>Wallpaper &amp; Tema</span>
        </button>

        <button
          onClick={() => {
            setActiveTab('venues');
            loadVenues();
          }}
          className={`flex-1 min-w-[110px] sm:min-w-[120px] py-2 sm:py-2.5 px-2.5 sm:px-3 rounded-lg sm:rounded-xl text-[11px] sm:text-xs font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
            activeTab === 'venues'
              ? 'bg-blue-600 sm:bg-gradient-to-br sm:from-blue-600 sm:to-blue-800 text-white sm:shadow-md'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <MapPin className={`w-3.5 h-3.5 ${activeTab === 'venues' ? 'text-white' : 'text-slate-500'}`} />
          <span>Lapangan ({venues.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('whatsapp')}
          className={`flex-1 min-w-[110px] sm:min-w-[120px] py-2 sm:py-2.5 px-2.5 sm:px-3 rounded-lg sm:rounded-xl text-[11px] sm:text-xs font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
            activeTab === 'whatsapp'
              ? 'bg-emerald-600 text-white sm:shadow-md'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <i className="fa-brands fa-whatsapp text-sm" />
          <span>Integrasi WA</span>
          {whatsappMode === 'scan' && (
            <span
              className={`w-2 h-2 rounded-full ${
                whatsappStatus === 'connected' ? 'bg-emerald-300' : 'bg-amber-300'
              }`}
              title={whatsappStatus === 'connected' ? 'Terhubung' : 'Belum Terhubung'}
            />
          )}
        </button>

        <button
          onClick={() => setActiveTab('users')}
          className={`flex-1 min-w-[110px] sm:min-w-[120px] py-2 sm:py-2.5 px-2.5 sm:px-3 rounded-lg sm:rounded-xl text-[11px] sm:text-xs font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
            activeTab === 'users'
              ? 'bg-blue-600 sm:bg-gradient-to-br sm:from-blue-600 sm:to-blue-800 text-white sm:shadow-md'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <Users className={`w-3.5 h-3.5 ${activeTab === 'users' ? 'text-white' : 'text-slate-500'}`} />
          <span>Kelola Pengguna ({users.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('security')}
          className={`flex-1 min-w-[110px] sm:min-w-[120px] py-2 sm:py-2.5 px-2.5 sm:px-3 rounded-lg sm:rounded-xl text-[11px] sm:text-xs font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
            activeTab === 'security'
              ? 'bg-amber-500 text-white font-black sm:shadow-md'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <KeyRound className="w-3.5 h-3.5" />
          <span>PIN Keamanan</span>
        </button>
      </div>

      {/* ══════════════════════════════════════════════════════════
          TAB 1: IDENTITAS TIM (LOGO & NAMA TIM)
         ══════════════════════════════════════════════════════════ */}
      {activeTab === 'identity' && (
        <div className="bg-white p-5 sm:p-8 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-sm space-y-6">
          <div className="border-b border-slate-100 pb-4">
            <h2 className="text-base sm:text-lg font-black uppercase text-slate-900 flex items-center gap-2">
              <Shield className="w-5 h-5 text-blue-600" />
              Identitas Klub Sepak Bola
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Ubah logo dan nama resmi klub. Logo yang diunggah otomatis tersinkronisasi ke navbar, kartu pertandingan, dan seluruh halaman web.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8 items-start">
            {/* Box Logo */}
            <div className="space-y-4">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-700 block">
                Logo Resmi Tim ({teamName || 'TEAM'})
              </label>

              <div className="flex flex-col sm:flex-row items-center gap-5 p-4 rounded-2xl bg-slate-50 border border-slate-200">
                <div className="w-28 h-28 rounded-2xl bg-white border border-slate-200 flex items-center justify-center p-3 shadow-md relative group">
                  <img
                    src={teamLogo}
                    alt={teamName}
                    className="w-full h-full object-contain drop-shadow-md transition-transform group-hover:scale-110 duration-300"
                  />
                </div>

                <div className="space-y-2 text-center sm:text-left flex-1">
                  <span className="text-[11px] text-slate-500 block font-medium">
                    Logo Resmi Klub
                  </span>
                  <div className="flex items-center gap-2 justify-center sm:justify-start flex-wrap">
                    <label className="px-3.5 py-2 rounded-xl blue-gradient-bg text-white text-xs font-bold uppercase tracking-wider cursor-pointer hover:shadow-lg transition-all flex items-center gap-1.5 shadow-sm">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Unggah Logo Baru</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleFileUpload(file, 'team', (url) => setTeamLogo(url));
                        }}
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => setTeamLogo('/defaultteam.webp')}
                      className="px-3 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold uppercase transition-all cursor-pointer shadow-xs"
                    >
                      Kembalikan Logo Sistem
                    </button>
                  </div>
                  <p className="text-[10px] text-slate-500">
                    Disarankan format WebP / PNG transparan resolusi minimal 512x512.
                  </p>
                </div>
              </div>
            </div>

            {/* Box Nama Tim & Istilah Klub */}
            <div className="space-y-4">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-700 block">
                Nama Resmi Tim &amp; Istilah Klub
              </label>

              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-4">
                <div>
                  <label className="text-[11px] font-bold text-slate-700 uppercase tracking-wider block mb-1.5">
                    Nama Tim
                  </label>
                  <input
                    type="text"
                    value={teamName}
                    onChange={(e) => setTeamName(e.target.value)}
                    placeholder="TEAM"
                    className="w-full px-4 py-2.5 rounded-xl bg-white border border-slate-300 focus:border-blue-500 text-slate-900 font-bold text-sm outline-hidden transition-all tracking-wide"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-700 uppercase tracking-wider block mb-1.5">
                    Istilah Klub (Dropdown)
                  </label>
                  <select
                    value={clubType}
                    onChange={(e) => setClubType(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-xl bg-white border border-slate-300 focus:border-blue-500 text-slate-900 font-black text-sm outline-hidden transition-all uppercase tracking-wider cursor-pointer"
                  >
                    <option value="SOCCER CLUB">SOCCER CLUB</option>
                    <option value="FOOTBALL CLUB">FOOTBALL CLUB</option>
                    <option value="FOOTBALL COMMUNITY">FOOTBALL COMMUNITY</option>
                    <option value="SOCCER COMMUNITY">SOCCER COMMUNITY</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-700 uppercase tracking-wider block mb-1.5">
                    Slogan / Deskripsi Klub
                  </label>
                  <textarea
                    rows={3}
                    value={clubBio}
                    onChange={(e) => setClubBio(e.target.value)}
                    placeholder="Klub Sepak Bola Profesional. Berkomitmen menjunjung tinggi keunggulan, sportivitas, dan meraih kejayaan di setiap kompetisi."
                    className="w-full px-4 py-2.5 rounded-xl bg-white border border-slate-300 focus:border-blue-500 text-slate-900 font-medium text-xs outline-hidden transition-all leading-relaxed"
                  />
                  <p className="text-[10px] text-slate-500 mt-1">
                    Teks ini tampil pada footer situs web sebagai ringkasan profil klub.
                  </p>
                </div>

                <p className="text-[11px] text-slate-500">
                  Label nama tim dan istilah klub ini ditampilkan pada header, footer, scorecard, dan banner laga.
                </p>
              </div>
            </div>

            {/* Box Foto Template Pemain (Pemain Tanpa Wajah) */}
            <div className="md:col-span-2 space-y-4">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-700 block">
                Foto Template Pemain (Pemain Tanpa Wajah)
              </label>

              <div className="flex flex-col sm:flex-row items-center gap-5 p-4 rounded-2xl bg-slate-50 border border-slate-200">
                <div className="w-24 h-28 rounded-2xl bg-white border border-slate-200 flex items-end justify-center p-2 shadow-md relative group overflow-hidden">
                  <img
                    src={playerDefaultPhoto}
                    alt="Player Template Preview"
                    className="w-full h-full object-contain object-bottom drop-shadow-md transition-transform group-hover:scale-105 duration-300"
                  />
                </div>

                <div className="space-y-2 text-center sm:text-left flex-1">
                  <div className="flex items-center gap-2 justify-center sm:justify-start">
                    <span className="text-xs font-bold uppercase tracking-wider text-blue-700">
                      Foto Template Silhouette Tim
                    </span>
                    <span className="text-[9px] font-bold uppercase px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                      Rasio 4:5 Vertikal
                    </span>
                  </div>
                  <div className="flex items-center gap-2 justify-center sm:justify-start flex-wrap">
                    <label className="px-3.5 py-2 rounded-xl blue-gradient-bg text-white text-xs font-bold uppercase tracking-wider cursor-pointer hover:shadow-lg transition-all flex items-center gap-1.5 shadow-sm">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Ganti Template Foto</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleFileUpload(file, 'players', (url) => setPlayerDefaultPhoto(url));
                        }}
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => setPlayerDefaultPhoto('/playertemplate.webp')}
                      className="px-3 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold uppercase transition-all cursor-pointer shadow-xs"
                    >
                      Kembalikan Template Sistem
                    </button>
                  </div>
                  <p className="text-[10px] text-slate-500">
                    Foto silhouette/jersey default ini akan otomatis digunakan pada profil pemain tim yang belum memiliki foto wajah sendiri.
                  </p>
                </div>
              </div>
            </div>

            {/* Box Fitur Komunitas */}
            <div className="md:col-span-2 p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-800">
                    Fitur Soccer Community di Web Publik
                  </span>
                  <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full border ${isCommunityEnabled ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                    {isCommunityEnabled ? 'Aktif (Tampil di Web)' : 'Nonaktif (Disembunyikan)'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Jika dinonaktifkan, seluruh elemen Soccer Community (tombol join, fun match, tab komunitas) akan disembunyikan dari pengunjung publik.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setIsCommunityEnabled(!isCommunityEnabled)}
                className={`relative inline-flex h-7 w-14 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${isCommunityEnabled ? 'bg-emerald-500' : 'bg-slate-300'}`}
                title={isCommunityEnabled ? 'Klik untuk Menonaktifkan' : 'Klik untuk Mengaktifkan'}
              >
                <span
                  className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${isCommunityEnabled ? 'translate-x-7' : 'translate-x-0'}`}
                />
              </button>
            </div>
          </div>

          {/* Action Save */}
          <div className="pt-4 border-t border-slate-100 flex justify-end">
            <button
              onClick={handleSaveSettings}
              disabled={savingSettings}
              className="px-6 py-3 rounded-xl blue-gradient-bg text-white font-black text-xs uppercase tracking-wider shadow-lg shadow-blue-500/20 hover:scale-[1.02] active:scale-95 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {savingSettings ? 'Menyimpan...' : 'Simpan Identitas Tim'}
            </button>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════
          TAB 2: TAMPILAN & WALLPAPER
         ══════════════════════════════════════════════════════════ */}
      {activeTab === 'wallpapers' && (
        <div className="bg-white p-5 sm:p-8 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-sm space-y-6">
          {/* ── PENGATURAN TEMA WEBSITE (MODE TERANG / MODE GELAP) ── */}
          <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-sm sm:text-base font-black uppercase text-slate-900 flex items-center gap-2">
                  {themeMode === 'dark' ? (
                    <Moon className="w-4 h-4 text-blue-600" />
                  ) : (
                    <Sun className="w-4 h-4 text-amber-500" />
                  )}
                  Tema Tampilan Website
                </h2>
                <p className="text-[11px] sm:text-xs text-slate-600 mt-0.5">
                  Pilih tema global untuk website tim ini. Pengaturan ini tidak mengubah data maupun tema tim lain.
                </p>
              </div>
              <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200 self-start sm:self-auto">
                Aktif: {themeMode === 'dark' ? 'Mode Gelap' : 'Mode Terang'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
              {/* Option 1: Light Mode (Default) */}
              <button
                type="button"
                onClick={() => setThemeMode('light')}
                className={`text-left p-3.5 rounded-2xl border-2 transition-all cursor-pointer flex items-center gap-3.5 ${
                  themeMode === 'light'
                    ? 'border-blue-600 ring-2 ring-blue-500/20 shadow-md bg-white'
                    : 'border-slate-200 hover:border-slate-300 bg-white/80'
                }`}
              >
                {/* Fixed light miniature preview */}
                <div
                  className="w-16 h-12 rounded-xl border shrink-0 p-1.5 flex flex-col justify-between shadow-xs"
                  style={{ backgroundColor: lightBgColor, borderColor: '#cbd5e1' }}
                >
                  <div className="h-2 w-full rounded-sm" style={{ backgroundColor: '#004bb8' }} />
                  <div className="flex gap-1">
                    <div className="h-5 flex-1 rounded-sm border" style={{ backgroundColor: '#ffffff', borderColor: '#e2e8f0' }} />
                    <div className="h-5 w-4 rounded-sm" style={{ backgroundColor: '#dbeafe' }} />
                  </div>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs sm:text-sm font-black uppercase text-slate-900 flex items-center gap-1.5">
                      <Sun className="w-3.5 h-3.5 text-amber-500" />
                      Mode Terang
                    </span>
                    {themeMode === 'light' && (
                      <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center shrink-0">
                        <Check className="w-3 h-3 stroke-[3]" />
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                    Tema bawaan cerah &amp; bersih (default).
                  </p>
                </div>
              </button>

              {/* Option 2: Dark Mode */}
              <button
                type="button"
                onClick={() => setThemeMode('dark')}
                className={`text-left p-3.5 rounded-2xl border-2 transition-all cursor-pointer flex items-center gap-3.5 ${
                  themeMode === 'dark'
                    ? 'border-blue-500 ring-2 ring-blue-500/25 shadow-md bg-white'
                    : 'border-slate-200 hover:border-slate-300 bg-white/80'
                }`}
              >
                {/* Fixed dark miniature preview */}
                <div
                  className="w-16 h-12 rounded-xl border shrink-0 p-1.5 flex flex-col justify-between shadow-xs"
                  style={{ backgroundColor: darkBgColor, borderColor: '#334155' }}
                >
                  <div className="h-2 w-full rounded-sm" style={{ backgroundColor: '#003893' }} />
                  <div className="flex gap-1">
                    <div className="h-5 flex-1 rounded-sm border" style={{ backgroundColor: '#0f172a', borderColor: '#1e293b' }} />
                    <div className="h-5 w-4 rounded-sm" style={{ backgroundColor: '#1e3a8a' }} />
                  </div>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs sm:text-sm font-black uppercase text-slate-900 flex items-center gap-1.5">
                      <Moon className="w-3.5 h-3.5 text-sky-500" />
                      Mode Gelap
                    </span>
                    {themeMode === 'dark' && (
                      <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center shrink-0">
                        <Check className="w-3 h-3 stroke-[3]" />
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                    Tema gelap elegan bernuansa midnight navy.
                  </p>
                </div>
              </button>
            </div>

            {/* ── CIRCULAR RGB COLOR WHEEL PICKER FOR BACKGROUND COLOR ── */}
            <div className="pt-2">
              {themeMode === 'dark' ? (
                <ColorWheelPicker
                  label="Warna Latar Belakang (Mode Gelap)"
                  value={darkBgColor}
                  defaultValue="#0a162e"
                  onChange={setDarkBgColor}
                  presets={[
                    { label: 'Navy Default', hex: '#0a162e' },
                    { label: 'Deep Black', hex: '#060b14' },
                    { label: 'Midnight', hex: '#0f172a' },
                    { label: 'Dark Slate', hex: '#111827' },
                    { label: 'Dark Emerald', hex: '#071c19' },
                  ]}
                />
              ) : (
                <ColorWheelPicker
                  label="Warna Latar Belakang (Mode Terang)"
                  value={lightBgColor}
                  defaultValue="#f8fafc"
                  onChange={setLightBgColor}
                  presets={[
                    { label: 'Putih Slate', hex: '#f8fafc' },
                    { label: 'Putih Murni', hex: '#ffffff' },
                    { label: 'Ice Blue', hex: '#f0f7ff' },
                    { label: 'Soft Gray', hex: '#f1f5f9' },
                    { label: 'Warm Cream', hex: '#fafaf9' },
                  ]}
                />
              )}
            </div>
          </div>

          <div className="border-b border-slate-100 pb-4">
            <h2 className="text-base sm:text-lg font-black uppercase text-slate-900 flex items-center gap-2">
              <ImageIcon className="w-5 h-5 text-blue-600" />
              Wallpaper Login &amp; Panel Admin
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Atur gambar latar belakang untuk halaman login pengelola dan dashboard panel admin.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8">
            
            {/* 1. Wallpaper Halaman Login */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-blue-700">
                  Wallpaper Halaman Login
                </span>
                <span className="text-[10px] text-slate-500 font-mono">16:9 Lanskap</span>
              </div>

              {/* Preview Box */}
              <div className="relative aspect-video rounded-xl overflow-hidden border border-slate-200 group shadow-sm bg-slate-100">
                <img
                  src={loginWallpaper}
                  alt="Login Wallpaper Preview"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                />
                <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                  <span className="px-3 py-1 rounded-full bg-white text-slate-900 text-[10px] font-bold uppercase tracking-wider shadow">
                    Pratinjau Login
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <label className="flex-1 py-2 px-3 rounded-xl blue-gradient-bg text-white text-xs font-bold uppercase tracking-wider cursor-pointer hover:shadow-lg transition-all flex items-center justify-center gap-1.5 shadow-sm">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Ganti Wallpaper</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleFileUpload(file, 'wallpapers', (url) => setLoginWallpaper(url));
                    }}
                  />
                </label>

                <button
                  type="button"
                  onClick={() => setLoginWallpaper('/NYCOMP.webp')}
                  className="py-2 px-3 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold uppercase transition-all cursor-pointer shadow-xs"
                >
                  Kembalikan Template Sistem
                </button>
              </div>
            </div>

            {/* 2. Wallpaper Panel Admin Dashboard */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-blue-700">
                  Wallpaper Panel Admin
                </span>
                <span className="text-[10px] text-slate-500 font-mono">16:9 Lanskap</span>
              </div>

              {/* Preview Box */}
              <div className="relative aspect-video rounded-xl overflow-hidden border border-slate-200 group shadow-sm bg-slate-100">
                <img
                  src={adminWallpaper}
                  alt="Admin Panel Wallpaper Preview"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                />
                <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                  <span className="px-3 py-1 rounded-full bg-white text-slate-900 text-[10px] font-bold uppercase tracking-wider shadow">
                    Pratinjau Admin Panel
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <label className="flex-1 py-2 px-3 rounded-xl blue-gradient-bg text-white text-xs font-bold uppercase tracking-wider cursor-pointer hover:shadow-lg transition-all flex items-center justify-center gap-1.5 shadow-sm">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Ganti Wallpaper</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleFileUpload(file, 'wallpapers', (url) => setAdminWallpaper(url));
                    }}
                  />
                </label>

                <button
                  type="button"
                  onClick={() => setAdminWallpaper('/stadium.webp')}
                  className="py-2 px-3 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold uppercase transition-all cursor-pointer shadow-xs"
                >
                  Kembalikan Template Sistem
                </button>
              </div>
            </div>

            {/* 3. Latar Box Pemain (Player Card Background) */}
            <div className="md:col-span-2 p-4 sm:p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-blue-700 block">
                    Latar Box Pemain (Player Card Background)
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Gambar latar ini digunakan pada kartu profil pemain di halaman daftar pemain, beranda, dan detail pemain.
                  </span>
                </div>
                <span className="text-[10px] text-blue-700 font-bold self-start sm:self-auto">Template Sistem</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                {/* Preview Box */}
                <div className="sm:col-span-5 relative aspect-[16/10] rounded-xl overflow-hidden border border-slate-200 group shadow-sm bg-slate-100">
                  <img
                    src={playerCardBg || '/bgprofil2.webp'}
                    alt="Player Card Background Preview"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                  {/* Sample silhouette/overlay to visualize player card */}
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/70 via-transparent to-transparent flex items-end p-3">
                    <span className="px-2.5 py-0.5 rounded-full bg-blue-600 text-white text-[9px] font-bold uppercase tracking-wider">
                      Pratinjau Box Pemain
                    </span>
                  </div>
                </div>

                {/* Upload & Reset Controls */}
                <div className="sm:col-span-7 space-y-2.5">
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Unggah gambar khusus (misal foto stadion atau grafis klub) untuk menjadi latar belakang kartu seluruh pemain. Anda dapat mengembalikan ke template sistem kapan saja.
                  </p>
                  <div className="flex items-center gap-2 flex-wrap">
                    <label className="py-2.5 px-4 rounded-xl blue-gradient-bg text-white text-xs font-bold uppercase tracking-wider cursor-pointer hover:shadow-lg transition-all flex items-center justify-center gap-2 shadow-sm">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Ganti Latar Box</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleFileUpload(file, 'wallpapers', (url) => setPlayerCardBg(url));
                        }}
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => setPlayerCardBg('/bgprofil2.webp')}
                      className="py-2.5 px-4 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold uppercase transition-all cursor-pointer flex items-center gap-1.5 shadow-xs"
                    >
                      <span>Jadikan Template Sistem</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* 4. Latar Kartu Pertandingan (Match Card Background) */}
            <div className="md:col-span-2 p-4 sm:p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-blue-700 block">
                    Latar Kartu Pertandingan (Match Card Background)
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Gambar latar ini digunakan pada kartu pertandingan di halaman utama, halaman jadwal/riwayat, dan header detail pertandingan.
                  </span>
                </div>
                <span className="text-[10px] text-blue-700 font-bold self-start sm:self-auto">Template Sistem</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                {/* Preview Box */}
                <div className="sm:col-span-5 relative aspect-[16/9] rounded-xl overflow-hidden border border-slate-200 group shadow-sm bg-slate-100">
                  <img
                    src={matchCardBg || '/stadium.webp'}
                    alt="Match Card Background Preview"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/60 via-transparent to-transparent flex items-end p-3">
                    <span className="px-2.5 py-0.5 rounded-full bg-blue-600 text-white text-[9px] font-bold uppercase tracking-wider">
                      Pratinjau Kartu Laga
                    </span>
                  </div>
                </div>

                {/* Upload & Reset Controls */}
                <div className="sm:col-span-7 space-y-2.5">
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Unggah gambar latar khusus (misal stadion terang untuk Mode Terang atau stadion gelap untuk Mode Gelap) agar kartu pertandingan tampil kontras dan sesuai tema klub Anda.
                  </p>
                  <div className="flex items-center gap-2 flex-wrap">
                    <label className="py-2.5 px-4 rounded-xl blue-gradient-bg text-white text-xs font-bold uppercase tracking-wider cursor-pointer hover:shadow-lg transition-all flex items-center justify-center gap-2 shadow-sm">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Ganti Latar Kartu Laga</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleFileUpload(file, 'wallpapers', (url) => setMatchCardBg(url));
                        }}
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => setMatchCardBg('/stadium.webp')}
                      className="py-2.5 px-4 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold uppercase transition-all cursor-pointer flex items-center gap-1.5 shadow-xs"
                    >
                      <span>Jadikan Template Sistem</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* 5. Latar Statistik Tim Beranda (Team Stats Background) */}
            <div className="md:col-span-2 p-4 sm:p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-blue-700 block">
                    Latar Statistik Tim Beranda (Team Stats Background)
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Gambar latar ini digunakan pada banner Statistik Tim di halaman beranda (desktop dan mobile).
                  </span>
                </div>
                <span className="text-[10px] text-blue-700 font-bold self-start sm:self-auto">
                  {teamStatsBg ? 'Kustom' : 'Template Sistem'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                {/* Preview Box */}
                <div className="sm:col-span-5 relative aspect-[16/7] rounded-xl overflow-hidden border border-slate-200 group shadow-sm bg-slate-100">
                  <img
                    src={teamStatsBg || '/stattimnew.webp'}
                    alt="Team Stats Background Preview"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/60 via-transparent to-transparent flex items-end p-3">
                    <span className="px-2.5 py-0.5 rounded-full bg-blue-600 text-white text-[9px] font-bold uppercase tracking-wider">
                      Pratinjau Statistik Tim
                    </span>
                  </div>
                </div>

                {/* Upload & Reset Controls */}
                <div className="sm:col-span-7 space-y-2.5">
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Unggah foto/banner khusus untuk latar belakang kartu Statistik Tim di halaman beranda. Klik &ldquo;Jadikan Template Sistem&rdquo; untuk kembali ke desain bawaan.
                  </p>
                  <div className="flex items-center gap-2 flex-wrap">
                    <label className="py-2.5 px-4 rounded-xl blue-gradient-bg text-white text-xs font-bold uppercase tracking-wider cursor-pointer hover:shadow-lg transition-all flex items-center justify-center gap-2 shadow-sm">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Ganti Latar Statistik Tim</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleFileUpload(file, 'wallpapers', (url) => setTeamStatsBg(url));
                        }}
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => setTeamStatsBg('')}
                      className="py-2.5 px-4 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold uppercase transition-all cursor-pointer flex items-center gap-1.5 shadow-xs"
                    >
                      <span>Jadikan Template Sistem</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

          </div>

          {/* Action Save */}
          <div className="pt-4 border-t border-slate-100 flex justify-end">
            <button
              onClick={handleSaveSettings}
              disabled={savingSettings}
              className="px-6 py-3 rounded-xl blue-gradient-bg text-white font-black text-xs uppercase tracking-wider shadow-lg shadow-blue-500/20 hover:scale-[1.02] active:scale-95 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {savingSettings ? 'Menyimpan...' : 'Simpan Tema & Wallpaper'}
            </button>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════
          TAB: KELOLA LAPANGAN (VENUE & GOOGLE MAPS)
         ══════════════════════════════════════════════════════════ */}
      {activeTab === 'venues' && (
        <div className="bg-white p-5 sm:p-8 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-sm space-y-6">
          <div className="border-b border-slate-100 pb-4">
            <h2 className="text-base sm:text-lg font-black uppercase text-slate-900 flex items-center gap-2">
              <MapPin className="w-5 h-5 text-blue-600" />
              Kelola Daftar Lapangan &amp; Link Google Maps
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Lapangan di sini akan menjadi pilihan dropdown saat menambah/edit pertandingan. Jika link Google Maps diisi, nama lapangan di kartu pertandingan bisa diklik langsung ke Google Maps.
            </p>
          </div>

          <form onSubmit={handleSaveVenue} className="p-4 sm:p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-blue-700">
                {editingVenueId ? 'Edit Data Lapangan' : 'Tambah Lapangan Baru'}
              </span>
              {editingVenueId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingVenueId(null);
                    setVenueNameInput('');
                    setVenueMapsInput('');
                    setVenueWeatherAdm4('');
                    setVenueWeatherRegionName('');
                  }}
                  className="text-[11px] font-bold text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  Batal Edit
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div>
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 block mb-1">
                  Nama Lapangan / Stadion
                </label>
                <input
                  type="text"
                  required
                  value={venueNameInput}
                  onChange={(e) => setVenueNameInput(e.target.value)}
                  placeholder="Contoh: BKR 182, Tawang"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 focus:border-blue-500 text-slate-900 text-xs font-semibold outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 block mb-1">
                  Link Google Maps (Opsional)
                </label>
                <input
                  type="url"
                  value={venueMapsInput}
                  onChange={(e) => setVenueMapsInput(e.target.value)}
                  placeholder="https://maps.app.goo.gl/..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 focus:border-blue-500 text-slate-900 text-xs font-medium outline-none"
                />
              </div>
            </div>

            <BmkgRegionSelector
              adm4={venueWeatherAdm4}
              regionName={venueWeatherRegionName}
              onChange={(adm4, regionName) => {
                setVenueWeatherAdm4(adm4);
                setVenueWeatherRegionName(regionName);
              }}
            />

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingVenue}
                className="px-5 py-2.5 rounded-xl blue-gradient-bg text-white text-xs font-black uppercase tracking-wider shadow-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {editingVenueId ? <Save className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                <span>{savingVenue ? 'Menyimpan...' : editingVenueId ? 'Simpan Perubahan' : 'Tambah Lapangan'}</span>
              </button>
            </div>
          </form>

          <div className="space-y-2.5">
            {loadingVenues ? (
              <p className="text-xs text-slate-500 text-center py-6">Memuat daftar lapangan...</p>
            ) : venues.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-6">Belum ada data lapangan.</p>
            ) : (
              venues.map((v) => (
                <div
                  key={v.id}
                  className="p-3.5 rounded-xl bg-white border border-slate-200 flex items-center justify-between gap-3 shadow-xs"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-xs sm:text-sm font-black text-slate-900 truncate flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                      <span className="truncate">{v.name}</span>
                    </p>
                    {v.mapsUrl ? (
                      <a
                        href={v.mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:underline truncate max-w-full"
                      >
                        <ExternalLink className="w-3 h-3 shrink-0" />
                        <span className="truncate">{v.mapsUrl}</span>
                      </a>
                    ) : (
                      <span className="text-[11px] text-slate-400">Belum ada link Google Maps</span>
                    )}
                    {v.weatherAdm4 ? (
                      <p className="text-[10px] font-semibold text-sky-700 truncate">
                        Cuaca BMKG: {v.weatherRegionName || v.weatherAdm4}
                      </p>
                    ) : (
                      <p className="text-[10px] text-slate-400">Lokasi cuaca BMKG belum diatur</p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingVenueId(v.id);
                        setVenueNameInput(v.name);
                        setVenueMapsInput(v.mapsUrl || '');
                        setVenueWeatherAdm4(v.weatherAdm4 || '');
                        setVenueWeatherRegionName(v.weatherRegionName || '');
                      }}
                      className="p-2 rounded-lg bg-slate-100 hover:bg-blue-600 text-slate-700 hover:text-white border border-slate-200 transition-colors cursor-pointer"
                      title="Edit Lapangan"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteVenue(v)}
                      className="p-2 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white border border-rose-200 transition-colors cursor-pointer"
                      title="Hapus Lapangan"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════
          TAB: INTEGRASI WHATSAPP (HANYA 2 PILIHAN)
         ══════════════════════════════════════════════════════════ */}
      {activeTab === 'whatsapp' && (
        <div className="bg-white p-5 sm:p-8 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-sm space-y-6">
          <div className="border-b border-slate-100 pb-4">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div>
                <h2 className="text-base sm:text-lg font-black uppercase text-slate-900 flex items-center gap-2">
                  <i className="fa-brands fa-whatsapp text-emerald-600 text-xl" />
                  Pengaturan Integrasi WhatsApp
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Pilih metode operasional WhatsApp untuk undangan dan notifikasi tim. Tersedia 2 pilihan:
                </p>
              </div>

              {whatsappMode === 'scan' && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => checkWhatsAppGateway(false)}
                    disabled={checkingGateway}
                    className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold uppercase transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 text-blue-600 ${checkingGateway ? 'animate-spin' : ''}`} />
                    <span>Cek Status</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* ── 2 PILIHAN UTAMA (CARD SELECTOR) ── */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
            
            {/* PILIHAN 1: TANPA WA */}
            <button
              type="button"
              disabled={savingWaSettings}
              onClick={() => {
                if (savingWaSettings) return;
                handleSaveWhatsAppSettings('disabled', whatsappToken);
              }}
              className={`w-full text-left p-5 rounded-2xl border-2 transition-all cursor-pointer relative flex flex-col justify-between disabled:opacity-70 ${
                whatsappMode === 'disabled'
                  ? 'border-blue-600 bg-blue-50/40 shadow-md ring-2 ring-blue-500/20'
                  : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
              }`}
            >
              <div className="space-y-3 w-full">
                <div className="flex items-center justify-between">
                  <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center font-bold text-lg">
                    <XCircle className="w-6 h-6 text-slate-400" />
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                      whatsappMode === 'disabled'
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {whatsappMode === 'disabled' ? 'AKTIF (PILIHAN 1)' : 'PILIHAN 1'}
                  </span>
                </div>

                <div>
                  <h3 className="text-sm sm:text-base font-black uppercase text-slate-900">
                    1. Tanpa WA (Nonaktif)
                  </h3>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    Sistem WhatsApp otomatis dinonaktifkan. Pengurus tim dapat membagikan link pertandingan atau menyusun skuad secara manual tanpa mengirim pesan WhatsApp otomatis.
                  </p>
                </div>
              </div>

              <div className="pt-4 mt-4 border-t border-slate-200/60 flex items-center justify-between text-xs font-bold w-full">
                <span className={whatsappMode === 'disabled' ? 'text-blue-700 font-extrabold' : 'text-slate-500'}>
                  {whatsappMode === 'disabled' ? '✓ Mode Tanpa WA Aktif' : 'Klik untuk Pilih Mode Ini'}
                </span>
                <div
                  className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                    whatsappMode === 'disabled' ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300'
                  }`}
                >
                  {whatsappMode === 'disabled' && <Check className="w-3 h-3 text-white" />}
                </div>
              </div>
            </button>

            {/* PILIHAN 2: YANG SCAN KEMARIN (WHATSAPP GATEWAY SCAN QR) */}
            <button
              type="button"
              disabled={savingWaSettings}
              onClick={() => {
                if (savingWaSettings) return;
                handleSaveWhatsAppSettings('scan', whatsappToken);
              }}
              className={`w-full text-left p-5 rounded-2xl border-2 transition-all cursor-pointer relative flex flex-col justify-between disabled:opacity-70 ${
                whatsappMode === 'scan'
                  ? 'border-emerald-600 bg-emerald-50/40 shadow-md ring-2 ring-emerald-500/20'
                  : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
              }`}
            >
              <div className="space-y-3 w-full">
                <div className="flex items-center justify-between">
                  <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-600 flex items-center justify-center font-bold text-lg">
                    <i className="fa-brands fa-whatsapp text-2xl" />
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                      whatsappMode === 'scan'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {whatsappMode === 'scan' ? 'AKTIF (PILIHAN 2)' : 'PILIHAN 2'}
                  </span>
                </div>

                <div>
                  <h3 className="text-sm sm:text-base font-black uppercase text-slate-900 flex items-center gap-1.5">
                    <span>2. Yang Scan Kemarin</span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 uppercase font-black">
                      Gateway QR
                    </span>
                  </h3>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    Kirim undangan pertandingan langsung ke WhatsApp seluruh pemain menggunakan nomor WhatsApp baru Anda. Scan QR WhatsApp Web sekali saja langsung dari panel admin.
                  </p>
                </div>
              </div>

              <div className="pt-4 mt-4 border-t border-slate-200/60 flex items-center justify-between text-xs font-bold w-full">
                <span className={whatsappMode === 'scan' ? 'text-emerald-700 font-extrabold' : 'text-slate-500'}>
                  {whatsappMode === 'scan' ? '✓ Mode Scan QR Aktif' : 'Klik untuk Pilih Mode Ini'}
                </span>
                <div
                  className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                    whatsappMode === 'scan' ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-300'
                  }`}
                >
                  {whatsappMode === 'scan' && <Check className="w-3 h-3 text-white" />}
                </div>
              </div>
            </button>

          </div>

          {/* ── KELOLA PERANGKAT & SCAN QR (HANYA MUNCUL JIKA PILIHAN 2 AKTIF) ── */}
          {whatsappMode === 'scan' && (
            <div className="p-5 sm:p-6 rounded-2xl bg-slate-50 border border-slate-200 space-y-5 animate-fadeIn">
              <div className="border-b border-slate-200 pb-3 flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h4 className="text-xs sm:text-sm font-black uppercase text-slate-900 flex items-center gap-2">
                    <QrCode className="w-4 h-4 text-emerald-600" />
                    Konfigurasi &amp; Tautkan Nomor WhatsApp Baru
                  </h4>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    Masukkan token gateway Fonnte, lalu klik tombol scan QR di bawah untuk menautkan nomor baru Anda.
                  </p>
                </div>

                {/* Status Badge */}
                <div className="flex items-center gap-2">
                  {whatsappStatus === 'connected' ? (
                    <span className="px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 text-xs font-black uppercase flex items-center gap-1.5 shadow-xs">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                      TERHUBUNG {whatsappDevice ? `(${whatsappDevice})` : ''}
                    </span>
                  ) : (
                    <span className="px-3 py-1 rounded-full bg-amber-100 text-amber-800 border border-amber-300 text-xs font-black uppercase flex items-center gap-1.5 shadow-xs">
                      <span className="w-2 h-2 rounded-full bg-amber-500" />
                      BELUM TERHUBUNG / DISCONNECTED
                    </span>
                  )}
                </div>
              </div>

              {/* Form Input Token Fonnte */}
              <div className="space-y-2">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-700 block">
                  Token WhatsApp Gateway (Fonnte API Token)
                </label>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <div className="relative flex-1">
                    <input
                      type={showWaToken ? 'text' : 'password'}
                      value={whatsappToken}
                      onChange={(e) => setWhatsappToken(e.target.value)}
                      placeholder="Masukkan Token Fonnte Anda..."
                      className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-white border border-slate-300 text-slate-900 text-xs font-mono font-medium outline-hidden focus:border-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowWaToken(!showWaToken)}
                      className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showWaToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleSaveWhatsAppSettings('scan', whatsappToken)}
                    disabled={savingWaSettings || !whatsappToken.trim()}
                    style={{ backgroundColor: '#2563eb', color: '#ffffff' }}
                    className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold uppercase transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-xs shrink-0"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingWaSettings ? 'Menyimpan...' : 'Simpan Token'}</span>
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 flex items-center gap-1">
                  <span>Belum punya token? Dapatkan gratis di</span>
                  <a
                    href="https://fonnte.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-emerald-700 font-bold hover:underline inline-flex items-center gap-0.5"
                  >
                    fonnte.com <ExternalLink className="w-3 h-3" />
                  </a>
                </p>
              </div>

              {/* Action Buttons: Scan QR Baru & Putuskan Nomor */}
              <div className="pt-2 flex flex-col sm:flex-row items-center gap-3">
                <button
                  type="button"
                  onClick={handleOpenQrModal}
                  disabled={!whatsappToken.trim() || qrLoading}
                  className="w-full sm:w-auto px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-md shadow-emerald-600/25 transition-all cursor-pointer disabled:opacity-50"
                >
                  <QrCode className="w-4 h-4 text-white" />
                  <span>{whatsappStatus === 'connected' ? 'Scan Ulang QR (Ganti Nomor)' : 'Scan QR Code Nomor Baru Sekarang'}</span>
                </button>

                {whatsappStatus === 'connected' && (
                  <button
                    type="button"
                    onClick={handleDisconnectDevice}
                    disabled={disconnecting}
                    className="w-full sm:w-auto px-4 py-3 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-4 h-4 text-rose-600" />
                    <span>{disconnecting ? 'Memutuskan...' : 'Putuskan Nomor Lama'}</span>
                  </button>
                )}
              </div>

              {/* ── SEKSI BARU: PESAN OTOMATIS ULANG TAHUN KE GRUP WA (00:00 WIB) ── */}
              <div className="mt-8 pt-6 border-t-2 border-slate-100 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-black uppercase text-slate-900 flex items-center gap-2">
                      <Cake className="w-4 h-4 text-amber-500" />
                      Ucapan Ulang Tahun Otomatis ke Grup WA (00:00 WIB)
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Kirim pesan ucapan selamat ulang tahun secara otomatis ke grup WhatsApp tim setiap jam 00:00 WIB (tengah malam).
                    </p>
                  </div>

                  {/* Toggle Switch */}
                  <div className="flex items-center gap-2">
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={whatsappBirthdayEnabled}
                        onChange={(e) => {
                          const val = e.target.checked;
                          setWhatsappBirthdayEnabled(val);
                          handleSaveWhatsAppSettings(whatsappMode, whatsappToken, { enabled: val });
                        }}
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
                      <span className="ml-2 text-xs font-bold uppercase text-slate-700">
                        {whatsappBirthdayEnabled ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </label>
                  </div>
                </div>

                {whatsappBirthdayEnabled && (
                  <div className="p-4 sm:p-5 rounded-2xl bg-amber-50/50 border border-amber-200/80 space-y-4">
                    {/* Target Grup WhatsApp */}
                    <div className="space-y-2">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <label className="text-xs font-bold uppercase tracking-wider text-slate-700">
                          Target Grup WhatsApp (Group ID / JID)
                        </label>
                        <button
                          type="button"
                          onClick={handleFetchWhatsAppGroups}
                          disabled={loadingGroups || !whatsappToken.trim()}
                          className="text-[11px] font-bold text-emerald-700 hover:text-emerald-800 bg-white border border-emerald-300 px-2.5 py-1 rounded-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-all self-start sm:self-auto"
                        >
                          <RefreshCw className={`w-3 h-3 text-emerald-600 ${loadingGroups ? 'animate-spin' : ''}`} />
                          <span>{loadingGroups ? 'Mencari Grup...' : 'Pilih dari Grup WA yang Diikuti'}</span>
                        </button>
                      </div>

                      {/* Dropdown pilihan grup jika ada */}
                      {whatsappGroups.length > 0 && (
                        <div className="space-y-1">
                          <label className="text-[11px] font-bold text-slate-500 uppercase">Pilih Grup dari Hasil Scan:</label>
                          <select
                            value={whatsappBirthdayGroupId}
                            onChange={(e) => {
                              const selected = whatsappGroups.find((g) => g.id === e.target.value);
                              setWhatsappBirthdayGroupId(e.target.value);
                              if (selected) setWhatsappBirthdayGroupName(selected.name);
                            }}
                            className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 text-slate-900 text-xs font-medium outline-hidden focus:border-emerald-500 cursor-pointer"
                          >
                            <option value="">-- Pilih Grup WhatsApp --</option>
                            {whatsappGroups.map((g) => (
                              <option key={g.id} value={g.id}>
                                {g.name} ({g.id})
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      {/* Manual Input Group ID */}
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                        <div className="flex-1">
                          <input
                            type="text"
                            value={whatsappBirthdayGroupId}
                            onChange={(e) => setWhatsappBirthdayGroupId(e.target.value)}
                            placeholder="Contoh: 120363023456789012@g.us atau ID grup Fonnte"
                            className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 text-slate-900 text-xs font-mono font-medium outline-hidden focus:border-emerald-500"
                          />
                        </div>

                        <button
                          type="button"
                          onClick={() => handleSaveWhatsAppSettings(whatsappMode, whatsappToken, { groupId: whatsappBirthdayGroupId, groupName: whatsappBirthdayGroupName })}
                          disabled={savingWaSettings || !whatsappBirthdayGroupId.trim()}
                          className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold uppercase transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 shadow-xs"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>Simpan Target Grup</span>
                        </button>
                      </div>

                      <p className="text-[11px] text-slate-500">
                        ID grup biasanya berformat <code className="bg-white px-1.5 py-0.5 rounded border border-slate-200 font-mono text-slate-700">...@g.us</code>. Anda bisa klik <strong>&quot;Pilih dari Grup WA yang Diikuti&quot;</strong> agar otomatis terisi.
                      </p>
                    </div>

                    {/* Pratinjau Pesan yang Akan Dikirim */}
                    <div className="space-y-1.5 pt-2 border-t border-amber-200/60">
                      <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                        <Sparkles className="w-3 h-3 text-amber-500" />
                        Pratinjau Format Pesan Otomatis:
                      </label>
                      <div className="p-3.5 rounded-xl bg-white border border-amber-200 text-xs text-slate-800 font-mono whitespace-pre-wrap leading-relaxed shadow-2xs">
{`🎂 HBD *[Nama Pemain]* 🎉⚽

Hari ini, [Nama Pemain] Genap berusia [Usia] tahun! 🥳🔥

Semoga panjang umur, sehat selalu, murah rezeki, makin gacor di lapangan, dan terus membawa kemenangan bagi tim! 

Yuk beri ucapan dan doa terbaik buat [Nama Pemain] di grup ini! 👏🎂

*${teamName || 'MARS'}*`}
                      </div>
                    </div>

                    {/* Tombol Test Kirim Sekarang */}
                    <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3 bg-white p-3 rounded-xl border border-amber-200">
                      <div className="flex items-center gap-2 text-xs text-slate-600">
                        <Clock className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>Jadwal Aktif: <strong>00:00 WIB Setiap Hari</strong> (Otomatis via Vercel Cron).</span>
                      </div>

                      <button
                        type="button"
                        onClick={handleTestBirthdaySend}
                        disabled={testingBirthday || !whatsappBirthdayGroupId.trim() || !whatsappToken.trim()}
                        className="w-full sm:w-auto px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50 shadow-xs"
                      >
                        <Send className={`w-3.5 h-3.5 ${testingBirthday ? 'animate-bounce' : ''}`} />
                        <span>{testingBirthday ? 'Mengirim Tes...' : 'Tes Kirim ke Grup Sekarang'}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

        </div>
      )}

      {/* ── MODAL: SCAN QR CODE WHATSAPP GATEWAY ── */}
      {showQrModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white p-6 sm:p-8 rounded-3xl border border-slate-200 max-w-md w-full space-y-5 animate-scaleIn shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-black uppercase text-slate-900 flex items-center gap-2">
                <i className="fa-brands fa-whatsapp text-emerald-600 text-lg" />
                Scan QR Code Nomor Baru
              </h3>
              <button
                onClick={() => setShowQrModal(false)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-700 flex items-center justify-center cursor-pointer transition-colors"
              >
                ✕
              </button>
            </div>

            {/* QR Code Container */}
            <div className="flex flex-col items-center justify-center p-4 bg-slate-50 rounded-2xl border border-slate-200">
              {qrLoading ? (
                <div className="py-14 text-center space-y-3">
                  <div className="w-10 h-10 border-3 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto" />
                  <p className="text-xs font-bold text-slate-600 uppercase tracking-widest">
                    Membuat Kode QR WhatsApp...
                  </p>
                </div>
              ) : qrUrl ? (
                <div className="space-y-3 text-center">
                  <div className="p-3 bg-white rounded-2xl border-2 border-slate-300 shadow-inner inline-block">
                    <img
                      src={qrUrl}
                      alt="WhatsApp Gateway QR Code"
                      className="w-56 h-56 sm:w-64 sm:h-64 object-contain mx-auto"
                    />
                  </div>
                  <div className="flex items-center justify-center gap-2 text-[11px] font-bold text-emerald-700 animate-pulse">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                    Menunggu Anda memindai QR Code di HP...
                  </div>
                </div>
              ) : (
                <div className="py-10 text-center space-y-3">
                  <AlertCircle className="w-8 h-8 text-amber-500 mx-auto" />
                  <p className="text-xs text-slate-600">
                    Gagal memuat QR Code. Pastikan Token Fonnte terisi dan valid.
                  </p>
                  <button
                    type="button"
                    onClick={handleOpenQrModal}
                    className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold uppercase cursor-pointer"
                  >
                    Coba Lagi
                  </button>
                </div>
              )}
            </div>

            {/* Petunjuk Scan */}
            <div className="p-3.5 bg-blue-50/70 border border-blue-200 rounded-xl space-y-1.5 text-slate-700 text-xs">
              <p className="font-extrabold text-blue-900 uppercase text-[11px]">
                📱 Langkah Scan di WhatsApp HP Baru:
              </p>
              <ol className="list-decimal list-inside space-y-1 text-[11px] leading-relaxed text-slate-600">
                <li>Buka aplikasi WhatsApp di HP Anda.</li>
                <li>Buka <strong>Menu (titik tiga)</strong> atau <strong>Setelan</strong>.</li>
                <li>Pilih <strong>Perangkat Tertaut &gt; Tautkan Perangkat</strong>.</li>
                <li>Arahkan kamera HP ke gambar QR Code di atas.</li>
              </ol>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowQrModal(false)}
                className="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold uppercase border border-slate-200 cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════
          TAB 3: KELOLA PENGGUNA (ADMIN USERS)
         ══════════════════════════════════════════════════════════ */}
      {activeTab === 'users' && (
        <div className="bg-white p-5 sm:p-8 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-base sm:text-lg font-black uppercase text-slate-900 flex items-center gap-2">
                <Users className="w-5 h-5 text-blue-600" />
                Daftar Akun Pengelola Admin
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Kelola akun admin untuk login ke portal klub. Anda dapat menambah, mengedit, atau mengganti kata sandi admin.
              </p>
            </div>

            <button
              onClick={() => {
                setEditingUser(null);
                setUserFormData({ name: '', email: '', password: '' });
                setShowAddUserModal(true);
              }}
              className="px-4 py-2.5 rounded-xl blue-gradient-bg text-white text-xs font-bold uppercase tracking-wider flex items-center gap-2 shadow-md hover:scale-[1.02] active:scale-95 transition-all cursor-pointer shrink-0"
            >
              <UserPlus className="w-4 h-4" />
              <span>Tambah Admin Baru</span>
            </button>
          </div>

          {/* User List Table */}
          {loadingUsers ? (
            <div className="py-12 text-center text-slate-500 text-xs flex items-center justify-center gap-2">
              <span className="w-4 h-4 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
              Memuat data pengguna...
            </div>
          ) : users.length === 0 ? (
            <div className="py-12 text-center text-slate-500 text-xs">
              Belum ada data admin terdaftar.
            </div>
          ) : (
            <div className="space-y-3">
              {users.map((u) => (
                <div
                  key={u.id}
                  className="flex items-center justify-between gap-4 p-4 rounded-2xl bg-slate-50 border border-slate-200 hover:border-blue-300 transition-all flex-wrap"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 flex items-center justify-center text-white font-black text-sm uppercase shadow-xs">
                      {u.name ? u.name.charAt(0) : 'A'}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="text-sm font-bold text-slate-900 uppercase">{u.name}</h4>
                        <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[9px] font-black uppercase">
                          ADMIN
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 font-mono">{u.email}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => {
                        setEditingUser(u);
                        setUserFormData({ name: u.name, email: u.email, password: '' });
                        setShowAddUserModal(true);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-white hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-slate-200 text-xs font-bold uppercase flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
                    >
                      <Edit3 className="w-3.5 h-3.5" /> Edit
                    </button>

                    {users.length > 1 && (
                      <button
                        onClick={() => handleDeleteUser(u.id, u.name)}
                        className="px-3 py-1.5 rounded-xl bg-white hover:bg-rose-50 text-slate-700 hover:text-rose-700 border border-slate-200 text-xs font-bold uppercase flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Hapus
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════
          TAB 4: KEAMANAN & PIN KHUSUS
         ══════════════════════════════════════════════════════════ */}
      {activeTab === 'security' && (
        <div className="bg-white p-5 sm:p-8 rounded-2xl sm:rounded-3xl border border-amber-200 shadow-sm space-y-6">
          <div className="border-b border-slate-100 pb-4">
            <h2 className="text-base sm:text-lg font-black uppercase text-slate-900 flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-amber-600" />
              Pengaturan PIN Keamanan Portal
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              PIN ini digunakan untuk mengunci dan membuka portal Team Management ini agar tidak sembarang orang bisa mengakses pengaturan inti klub.
            </p>
          </div>

          <form onSubmit={handleChangePin} className="max-w-md space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-700">
                PIN Lama
              </label>
              <input
                type="password"
                maxLength={8}
                value={currentPin}
                onChange={(e) => setCurrentPin(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder="Masukkan PIN saat ini (default: 1234)"
                className="w-full px-4 py-3 rounded-xl bg-white border border-slate-300 focus:border-amber-500 text-slate-900 font-mono text-sm outline-hidden transition-all"
                required
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-700">
                PIN Baru (4-8 Digit Angka)
              </label>
              <input
                type="password"
                maxLength={8}
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder="PIN Baru"
                className="w-full px-4 py-3 rounded-xl bg-white border border-slate-300 focus:border-amber-500 text-slate-900 font-mono text-sm outline-hidden transition-all"
                required
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Konfirmasi PIN Baru
              </label>
              <input
                type="password"
                maxLength={8}
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder="Ketik ulang PIN Baru"
                className="w-full px-4 py-3 rounded-xl bg-white border border-slate-300 focus:border-amber-500 text-slate-900 font-mono text-sm outline-hidden transition-all"
                required
              />
            </div>

            <button
              type="submit"
              disabled={pinChangeLoading}
              className="px-6 py-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-black text-xs uppercase tracking-wider shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <KeyRound className="w-4 h-4 text-white" />
              {pinChangeLoading ? 'Menyimpan...' : 'Perbarui PIN Keamanan'}
            </button>
          </form>
        </div>
      )}

      {/* ── MODAL: TAMBAH / EDIT USER ADMIN ── */}
      {showAddUserModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white p-6 sm:p-8 rounded-3xl border border-slate-200 max-w-md w-full space-y-5 animate-fadeIn shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-black uppercase text-slate-900 flex items-center gap-2">
                <Users className="w-4 h-4 text-blue-600" />
                {editingUser ? 'Edit Pengguna Admin' : 'Tambah Admin Baru'}
              </h3>
              <button
                onClick={() => setShowAddUserModal(false)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-700 flex items-center justify-center cursor-pointer transition-colors"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveUser} className="space-y-4">
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
                  Nama Pengguna
                </label>
                <input
                  type="text"
                  value={userFormData.name}
                  onChange={(e) => setUserFormData({ ...userFormData, name: e.target.value })}
                  placeholder="Misal: Coach Tirangga / Admin 1"
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 text-slate-900 text-xs outline-hidden focus:border-blue-500 font-medium"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
                  Email (Untuk Login)
                </label>
                <input
                  type="email"
                  value={userFormData.email}
                  onChange={(e) => setUserFormData({ ...userFormData, email: e.target.value })}
                  placeholder="admin@marinersfc.com"
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 text-slate-900 text-xs outline-hidden focus:border-blue-500 font-medium font-mono"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
                  {editingUser ? 'Kata Sandi Baru (Kosongkan jika tidak diubah)' : 'Kata Sandi'}
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={userFormData.password}
                    onChange={(e) => setUserFormData({ ...userFormData, password: e.target.value })}
                    placeholder={editingUser ? '•••••••• (Tetap)' : 'Minimal 6 karakter'}
                    required={!editingUser}
                    className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-white border border-slate-300 text-slate-900 text-xs outline-hidden focus:border-blue-500 font-medium"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-700"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddUserModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold uppercase border border-slate-200 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={userFormLoading}
                  className="px-5 py-2 rounded-xl blue-gradient-bg text-white text-xs font-black uppercase tracking-wider shadow cursor-pointer disabled:opacity-50"
                >
                  {userFormLoading ? 'Menyimpan...' : 'Simpan User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
