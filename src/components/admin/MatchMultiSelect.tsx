'use client';

import React, { useMemo, useState } from 'react';
import { Check, Search, X } from 'lucide-react';

export interface MultiSelectMatchItem {
  id: string;
  label: string;
}

interface MatchMultiSelectProps {
  options: MultiSelectMatchItem[];
  selectedIds: string[];
  onChange: (nextIds: string[]) => void;
  placeholder?: string;
}

export default function MatchMultiSelect({
  options,
  selectedIds,
  onChange,
  placeholder = 'Cari pertandingan...',
}: MatchMultiSelectProps) {
  const [query, setQuery] = useState('');

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => o.label.toLowerCase().includes(q));
  }, [options, query]);

  const toggleId = (id: string) => {
    if (selectedSet.has(id)) {
      onChange(selectedIds.filter((item) => item !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  };

  const selectedOptions = useMemo(
    () =>
      selectedIds
        .map((id) => options.find((o) => o.id === id))
        .filter((item): item is MultiSelectMatchItem => Boolean(item)),
    [selectedIds, options]
  );

  return (
    <div className="space-y-2">
      {/* Selected Match Chips */}
      {selectedOptions.length > 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[10px] font-bold text-slate-600">
            <span>Dipilih: {selectedOptions.length} pertandingan</span>
            <button
              type="button"
              onClick={() => onChange([])}
              className="text-rose-600 hover:underline cursor-pointer"
            >
              Hapus Semua
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {selectedOptions.map((item) => (
              <span
                key={item.id}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-bold max-w-full"
              >
                <span className="truncate max-w-[230px]">{item.label}</span>
                <button
                  type="button"
                  onClick={() => toggleId(item.id)}
                  className="p-0.5 rounded hover:bg-blue-200/70 cursor-pointer shrink-0"
                  title="Hapus pilihan"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Search + Checkable List */}
      <div className="rounded-xl border border-slate-300 bg-white overflow-hidden">
        {options.length > 5 && (
          <div className="flex items-center gap-2 px-3 py-2 border-b border-slate-200 bg-slate-50/70">
            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={placeholder}
              className="w-full bg-transparent text-xs text-slate-800 outline-none placeholder:text-slate-400"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        <div className="max-h-40 overflow-y-auto divide-y divide-slate-100">
          {filteredOptions.length === 0 ? (
            <div className="px-3 py-4 text-center text-[11px] text-slate-400">
              Pertandingan tidak ditemukan.
            </div>
          ) : (
            filteredOptions.map((opt) => {
              const checked = selectedSet.has(opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => toggleId(opt.id)}
                  className={`w-full text-left px-3 py-2 flex items-center gap-2.5 text-xs transition-colors cursor-pointer ${
                    checked ? 'bg-blue-50/70 text-blue-800 font-bold' : 'text-slate-700 hover:bg-slate-50 font-medium'
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 transition-colors ${
                      checked
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'bg-white border-slate-300'
                    }`}
                  >
                    {checked && <Check className="w-3 h-3" strokeWidth={3} />}
                  </span>
                  <span className="truncate flex-1">{opt.label}</span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
