'use client';

import React, { useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';

interface ColorWheelPickerProps {
  value: string;
  defaultValue: string;
  onChange: (hex: string) => void;
  label?: string;
  presets?: Array<{ label: string; hex: string }>;
}

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = (hex || '#0a162e').replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return { r: 10, g: 22, b: 46 };
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (v: number) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function rgbToHsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;

  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }

  const s = max === 0 ? 0 : d / max;
  const v = max;
  return { h, s, v };
}

function hsvToRgb(h: number, s: number, v: number): { r: number; g: number; b: number } {
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;

  let rp = 0;
  let gp = 0;
  let bp = 0;

  if (h >= 0 && h < 60) {
    rp = c;
    gp = x;
  } else if (h < 120) {
    rp = x;
    gp = c;
  } else if (h < 180) {
    gp = c;
    bp = x;
  } else if (h < 240) {
    gp = x;
    bp = c;
  } else if (h < 300) {
    rp = x;
    bp = c;
  } else {
    rp = c;
    bp = x;
  }

  return {
    r: Math.round((rp + m) * 255),
    g: Math.round((gp + m) * 255),
    b: Math.round((bp + m) * 255),
  };
}

const WHEEL_SIZE = 196;

export default function ColorWheelPicker({
  value,
  defaultValue,
  onChange,
  label = 'Warna Latar Belakang',
  presets = [],
}: ColorWheelPickerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingRef = useRef(false);

  const initialRgb = hexToRgb(value || defaultValue);
  const initialHsv = rgbToHsv(initialRgb.r, initialRgb.g, initialRgb.b);

  const [hsv, setHsv] = useState(initialHsv);
  const [hexInput, setHexInput] = useState((value || defaultValue).toLowerCase());

  // Sync external prop changes (e.g. when switching Light <-> Dark or loading from API)
  useEffect(() => {
    const clean = (value || defaultValue).toLowerCase();
    const currentRgb = hsvToRgb(hsv.h, hsv.s, hsv.v);
    const currentHex = rgbToHex(currentRgb.r, currentRgb.g, currentRgb.b);
    if (clean !== currentHex && /^#[0-9a-f]{6}$/.test(clean)) {
      const rgb = hexToRgb(clean);
      setHsv(rgbToHsv(rgb.r, rgb.g, rgb.b));
      setHexInput(clean);
    }
  }, [value, defaultValue]);

  // Render crisp circular RGB wheel at current brightness (v)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = WHEEL_SIZE;
    const radius = size / 2;
    const imgData = ctx.createImageData(size, size);
    const data = imgData.data;

    // Keep wheel colors clearly visible even when brightness is very dark (min preview v = 0.25)
    const wheelDisplayV = Math.max(0.28, hsv.v);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = x - radius;
        const dy = y - radius;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const idx = (y * size + x) * 4;

        if (dist <= radius) {
          let angle = Math.atan2(dy, dx) * (180 / Math.PI);
          if (angle < 0) angle += 360;
          const sat = clamp(dist / radius, 0, 1);
          const { r, g, b } = hsvToRgb(angle, sat, wheelDisplayV);
          data[idx] = r;
          data[idx + 1] = g;
          data[idx + 2] = b;
          // Soft anti-aliased circular edge
          const edgeAlpha = dist > radius - 1.2 ? clamp((radius - dist) / 1.2, 0, 1) * 255 : 255;
          data[idx + 3] = Math.round(edgeAlpha);
        } else {
          data[idx + 3] = 0;
        }
      }
    }

    ctx.putImageData(imgData, 0, 0);
  }, [hsv.v]);

  const emitHsv = (nextHsv: { h: number; s: number; v: number }) => {
    setHsv(nextHsv);
    const rgb = hsvToRgb(nextHsv.h, nextHsv.s, nextHsv.v);
    const hex = rgbToHex(rgb.r, rgb.g, rgb.b);
    setHexInput(hex);
    onChange(hex);
  };

  const updateFromPointer = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const radius = rect.width / 2;
    const dx = clientX - (rect.left + radius);
    const dy = clientY - (rect.top + radius);
    const dist = Math.min(radius, Math.sqrt(dx * dx + dy * dy));
    let angle = Math.atan2(dy, dx) * (180 / Math.PI);
    if (angle < 0) angle += 360;
    const sat = clamp(dist / radius, 0, 1);
    emitHsv({ h: angle, s: sat, v: hsv.v });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromPointer(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!draggingRef.current) return;
    updateFromPointer(e.clientX, e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    draggingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
  };

  const rgb = hsvToRgb(hsv.h, hsv.s, hsv.v);
  const currentHex = rgbToHex(rgb.r, rgb.g, rgb.b);
  const fullBrightRgb = hsvToRgb(hsv.h, hsv.s, 1);
  const fullBrightHex = rgbToHex(fullBrightRgb.r, fullBrightRgb.g, fullBrightRgb.b);

  // Thumb position inside wheel (%)
  const rad = (hsv.h * Math.PI) / 180;
  const thumbLeftPct = 50 + Math.cos(rad) * hsv.s * 50;
  const thumbTopPct = 50 + Math.sin(rad) * hsv.s * 50;

  return (
    <div className="p-4 rounded-2xl bg-white border border-slate-200 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span
            className="w-7 h-7 rounded-full border-2 border-slate-300 shadow-inner shrink-0"
            style={{ backgroundColor: currentHex }}
          />
          <div>
            <p className="text-xs font-black uppercase text-slate-900">{label}</p>
            <p className="text-[10px] font-mono text-slate-500">
              RGB({rgb.r}, {rgb.g}, {rgb.b}) • {currentHex.toUpperCase()}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            const defRgb = hexToRgb(defaultValue);
            setHsv(rgbToHsv(defRgb.r, defRgb.g, defRgb.b));
            setHexInput(defaultValue.toLowerCase());
            onChange(defaultValue.toLowerCase());
          }}
          className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer border border-slate-200"
        >
          <RotateCcw className="w-3 h-3" /> Default
        </button>
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-5">
        {/* Circular RGB Color Wheel */}
        <div
          className="relative shrink-0 select-none touch-none rounded-full shadow-md border-2 border-slate-200"
          style={{ width: WHEEL_SIZE, height: WHEEL_SIZE }}
        >
          <canvas
            ref={canvasRef}
            width={WHEEL_SIZE}
            height={WHEEL_SIZE}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="w-full h-full rounded-full cursor-crosshair block touch-none"
          />
          {/* Draggable Circular Indicator */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute w-5 h-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1.5px_rgba(0,0,0,0.6)]"
            style={{
              left: `${thumbLeftPct}%`,
              top: `${thumbTopPct}%`,
              backgroundColor: currentHex,
            }}
          />
        </div>

        {/* Controls: Brightness Slider + HEX + RGB + Presets */}
        <div className="flex-1 w-full space-y-3.5">
          {/* Brightness (Kecerahan) Slider */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-bold uppercase text-slate-600">
              <span>Kecerahan (Gelap ↔ Terang)</span>
              <span className="font-mono text-slate-900">{Math.round(hsv.v * 100)}%</span>
            </div>
            <div
              className="p-1 rounded-full border border-slate-200"
              style={{
                background: `linear-gradient(to right, #000000, ${fullBrightHex})`,
              }}
            >
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(hsv.v * 100)}
                onChange={(e) => {
                  const nextV = clamp(Number(e.target.value) / 100, 0, 1);
                  emitHsv({ h: hsv.h, s: hsv.s, v: nextV });
                }}
                className="w-full h-2.5 bg-transparent appearance-none cursor-pointer accent-white"
              />
            </div>
          </div>

          {/* Direct HEX + RGB Readout */}
          <div className="grid grid-cols-4 gap-2">
            <div className="col-span-2">
              <label className="text-[9px] font-bold uppercase text-slate-500 block mb-0.5">
                Kode HEX
              </label>
              <input
                type="text"
                value={hexInput}
                onChange={(e) => {
                  const raw = e.target.value;
                  setHexInput(raw);
                  const clean = raw.startsWith('#') ? raw : `#${raw}`;
                  if (/^#[0-9a-fA-F]{6}$/.test(clean)) {
                    const parsed = hexToRgb(clean);
                    setHsv(rgbToHsv(parsed.r, parsed.g, parsed.b));
                    onChange(clean.toLowerCase());
                  }
                }}
                className="w-full px-2.5 py-1.5 rounded-xl bg-white border border-slate-300 text-xs font-mono font-bold uppercase text-slate-900"
              />
            </div>

            <div className="col-span-2 grid grid-cols-3 gap-1">
              {[
                { k: 'R', val: rgb.r },
                { k: 'G', val: rgb.g },
                { k: 'B', val: rgb.b },
              ].map((ch) => (
                <div key={ch.k}>
                  <label className="text-[9px] font-bold uppercase text-slate-500 block mb-0.5 text-center">
                    {ch.k}
                  </label>
                  <div className="py-1.5 rounded-xl bg-slate-100 border border-slate-200 text-center text-[11px] font-mono font-bold text-slate-800">
                    {ch.val}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Quick Color Presets */}
          {presets.length > 0 && (
            <div className="space-y-1">
              <span className="text-[9px] font-bold uppercase text-slate-500 block">
                Warna Cepat
              </span>
              <div className="flex flex-wrap gap-1.5">
                {presets.map((p) => (
                  <button
                    key={p.hex}
                    type="button"
                    onClick={() => {
                      const prgb = hexToRgb(p.hex);
                      setHsv(rgbToHsv(prgb.r, prgb.g, prgb.b));
                      setHexInput(p.hex.toLowerCase());
                      onChange(p.hex.toLowerCase());
                    }}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[10px] font-bold cursor-pointer transition-all ${
                      currentHex === p.hex.toLowerCase()
                        ? 'border-blue-500 bg-blue-50 text-blue-700'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-slate-400/50 shrink-0"
                      style={{ backgroundColor: p.hex }}
                    />
                    <span>{p.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
