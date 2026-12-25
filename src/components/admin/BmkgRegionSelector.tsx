'use client';

import React, { useEffect, useState } from 'react';
import { CloudSun, Loader2, MapPin, Trash2, Pencil } from 'lucide-react';

interface RegionOption {
  code: string;
  name: string;
}

interface BmkgRegionSelectorProps {
  adm4: string;
  regionName: string;
  onChange: (adm4: string, regionName: string) => void;
}

export default function BmkgRegionSelector({
  adm4,
  regionName,
  onChange,
}: BmkgRegionSelectorProps) {
  const [isEditing, setIsEditing] = useState(!adm4);
  const [provinces, setProvinces] = useState<RegionOption[]>([]);
  const [regencies, setRegencies] = useState<RegionOption[]>([]);
  const [districts, setDistricts] = useState<RegionOption[]>([]);
  const [villages, setVillages] = useState<RegionOption[]>([]);

  const [selectedProv, setSelectedProv] = useState('');
  const [selectedReg, setSelectedReg] = useState('');
  const [selectedDist, setSelectedDist] = useState('');
  const [selectedVill, setSelectedVill] = useState(adm4 || '');

  const [loadingLevel, setLoadingLevel] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setIsEditing(!adm4);
    setSelectedVill(adm4 || '');
    if (!adm4) {
      setSelectedProv('');
      setSelectedReg('');
      setSelectedDist('');
      setRegencies([]);
      setDistricts([]);
      setVillages([]);
    }
  }, [adm4]);

  const fetchLevel = async (
    level: 'provinces' | 'regencies' | 'districts' | 'villages',
    code?: string
  ): Promise<RegionOption[]> => {
    setLoadingLevel(level);
    setErrorMsg('');
    try {
      const qs = code
        ? `level=${level}&code=${encodeURIComponent(code)}`
        : `level=${level}`;
      const res = await fetch(`/api/wilayah?${qs}`);
      const json = await res.json();
      if (!res.ok || !Array.isArray(json.items)) {
        setErrorMsg(json.error || 'Gagal memuat daftar wilayah');
        return [];
      }
      return json.items;
    } catch {
      setErrorMsg('Gagal menghubungi server wilayah');
      return [];
    } finally {
      setLoadingLevel(null);
    }
  };

  useEffect(() => {
    if (isEditing && provinces.length === 0) {
      fetchLevel('provinces').then((items) => {
        if (items.length > 0) setProvinces(items);
      });
    }
  }, [isEditing, provinces.length]);

  const handleProvinceChange = async (code: string) => {
    setSelectedProv(code);
    setSelectedReg('');
    setSelectedDist('');
    setSelectedVill('');
    setRegencies([]);
    setDistricts([]);
    setVillages([]);
    if (!code) return;
    const items = await fetchLevel('regencies', code);
    setRegencies(items);
  };

  const handleRegencyChange = async (code: string) => {
    setSelectedReg(code);
    setSelectedDist('');
    setSelectedVill('');
    setDistricts([]);
    setVillages([]);
    if (!code) return;
    const items = await fetchLevel('districts', code);
    setDistricts(items);
  };

  const handleDistrictChange = async (code: string) => {
    setSelectedDist(code);
    setSelectedVill('');
    setVillages([]);
    if (!code) return;
    const items = await fetchLevel('villages', code);
    setVillages(items);
  };

  const handleVillageChange = (code: string) => {
    setSelectedVill(code);
    if (!code) return;
    const vName = villages.find((v) => v.code === code)?.name || '';
    const dName = districts.find((d) => d.code === selectedDist)?.name || '';
    const rName = regencies.find((r) => r.code === selectedReg)?.name || '';
    const pName = provinces.find((p) => p.code === selectedProv)?.name || '';
    const fullName = [vName, dName, rName, pName].filter(Boolean).join(', ');
    onChange(code, fullName);
    setIsEditing(false);
  };

  const handleClear = () => {
    setSelectedProv('');
    setSelectedReg('');
    setSelectedDist('');
    setSelectedVill('');
    setRegencies([]);
    setDistricts([]);
    setVillages([]);
    onChange('', '');
    setIsEditing(true);
  };

  return (
    <div className="p-3.5 rounded-2xl bg-sky-50/60 border border-sky-200 space-y-2.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <label className="text-[11px] font-black uppercase text-sky-800 tracking-wider flex items-center gap-1.5">
          <CloudSun className="w-4 h-4 text-sky-600" />
          Wilayah Prakiraan Cuaca (BMKG)
          <span className="text-[10px] font-semibold normal-case text-slate-400">(Opsional)</span>
        </label>
        {adm4 && !isEditing && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsEditing(true)}
              className="px-2 py-1 rounded-lg bg-white hover:bg-sky-50 text-sky-700 border border-sky-200 text-[10px] font-bold uppercase inline-flex items-center gap-1 cursor-pointer"
            >
              <Pencil className="w-3 h-3" /> Ubah
            </button>
            <button
              type="button"
              onClick={handleClear}
              className="px-2 py-1 rounded-lg bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 text-[10px] font-bold uppercase inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" /> Hapus
            </button>
          </div>
        )}
      </div>

      {adm4 && !isEditing ? (
        <div className="flex items-start gap-2 p-2.5 rounded-xl bg-white border border-sky-200">
          <MapPin className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-slate-900 leading-snug">
              {regionName || adm4}
            </p>
            <p className="text-[10px] font-mono text-slate-500 mt-0.5">
              Kode BMKG (ADM4): {adm4}
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-[10px] text-slate-600 leading-relaxed">
            Pilih wilayah lapangan (Provinsi → Kab/Kota → Kecamatan → Kelurahan/Desa) agar cuaca, suhu, dan kelembaban resmi BMKG tampil di tab <strong>Informasi</strong>.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {/* Provinsi */}
            <select
              value={selectedProv}
              onChange={(e) => handleProvinceChange(e.target.value)}
              disabled={loadingLevel === 'provinces'}
              className="w-full p-2 rounded-xl bg-white border border-slate-300 text-slate-900 text-xs focus:border-sky-500 outline-none cursor-pointer disabled:opacity-60"
            >
              <option value="">
                {loadingLevel === 'provinces' ? 'Memuat Provinsi...' : '1. Pilih Provinsi'}
              </option>
              {provinces.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name}
                </option>
              ))}
            </select>

            {/* Kab/Kota */}
            <select
              value={selectedReg}
              onChange={(e) => handleRegencyChange(e.target.value)}
              disabled={!selectedProv || loadingLevel === 'regencies'}
              className="w-full p-2 rounded-xl bg-white border border-slate-300 text-slate-900 text-xs focus:border-sky-500 outline-none cursor-pointer disabled:opacity-50"
            >
              <option value="">
                {loadingLevel === 'regencies' ? 'Memuat Kab/Kota...' : '2. Pilih Kab / Kota'}
              </option>
              {regencies.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.name}
                </option>
              ))}
            </select>

            {/* Kecamatan */}
            <select
              value={selectedDist}
              onChange={(e) => handleDistrictChange(e.target.value)}
              disabled={!selectedReg || loadingLevel === 'districts'}
              className="w-full p-2 rounded-xl bg-white border border-slate-300 text-slate-900 text-xs focus:border-sky-500 outline-none cursor-pointer disabled:opacity-50"
            >
              <option value="">
                {loadingLevel === 'districts' ? 'Memuat Kecamatan...' : '3. Pilih Kecamatan'}
              </option>
              {districts.map((d) => (
                <option key={d.code} value={d.code}>
                  {d.name}
                </option>
              ))}
            </select>

            {/* Kelurahan / Desa */}
            <select
              value={selectedVill}
              onChange={(e) => handleVillageChange(e.target.value)}
              disabled={!selectedDist || loadingLevel === 'villages'}
              className="w-full p-2 rounded-xl bg-white border border-slate-300 text-slate-900 text-xs focus:border-sky-500 outline-none cursor-pointer disabled:opacity-50"
            >
              <option value="">
                {loadingLevel === 'villages' ? 'Memuat Kelurahan/Desa...' : '4. Pilih Kelurahan / Desa'}
              </option>
              {villages.map((v) => (
                <option key={v.code} value={v.code}>
                  {v.name}
                </option>
              ))}
            </select>
          </div>

          {loadingLevel && (
            <div className="flex items-center gap-1.5 text-[10px] font-semibold text-sky-700">
              <Loader2 className="w-3 h-3 animate-spin" />
              Memuat daftar wilayah...
            </div>
          )}

          {errorMsg && (
            <p className="text-[10px] font-bold text-rose-600">{errorMsg}</p>
          )}

          {adm4 && (
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              className="text-[10px] font-bold text-slate-500 hover:text-slate-700 underline cursor-pointer"
            >
              Batal ubah (pertahankan: {regionName || adm4})
            </button>
          )}
        </div>
      )}
    </div>
  );
}
