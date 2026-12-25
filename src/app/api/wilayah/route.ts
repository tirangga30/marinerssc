import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

type RegionLevel = 'provinces' | 'regencies' | 'districts' | 'villages';

interface RegionItem {
  code: string;
  name: string;
}

function formatNumericCodeToDotted(level: RegionLevel, rawCode: string): string {
  const digits = rawCode.replace(/[^0-9]/g, '');
  if (level === 'provinces') return digits.slice(0, 2);
  if (level === 'regencies' && digits.length >= 4) {
    return `${digits.slice(0, 2)}.${digits.slice(2, 4)}`;
  }
  if (level === 'districts' && digits.length >= 6) {
    return `${digits.slice(0, 2)}.${digits.slice(2, 4)}.${digits.slice(4, 6)}`;
  }
  if (level === 'villages' && digits.length >= 10) {
    return `${digits.slice(0, 2)}.${digits.slice(2, 4)}.${digits.slice(4, 6)}.${digits.slice(6, 10)}`;
  }
  return rawCode;
}

async function fetchFromWilayahId(level: RegionLevel, code: string): Promise<RegionItem[] | null> {
  const url =
    level === 'provinces'
      ? 'https://wilayah.id/api/provinces.json'
      : `https://wilayah.id/api/${level}/${encodeURIComponent(code)}.json`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
      next: { revalidate: 86400 },
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const json = await res.json();
    const list = Array.isArray(json?.data) ? json.data : Array.isArray(json) ? json : null;
    if (!list) return null;
    return list
      .map((item: any) => ({
        code: String(item.code || item.id || '').trim(),
        name: String(item.name || '').trim(),
      }))
      .filter((x: RegionItem) => x.code && x.name)
      .sort((a: RegionItem, b: RegionItem) => a.name.localeCompare(b.name, 'id'));
  } catch {
    clearTimeout(timer);
    return null;
  }
}

async function fetchFromEmsifa(level: RegionLevel, code: string): Promise<RegionItem[] | null> {
  const numericParent = code.replace(/[^0-9]/g, '');
  const url =
    level === 'provinces'
      ? 'https://www.emsifa.com/api-wilayah-indonesia/api/provinces.json'
      : `https://www.emsifa.com/api-wilayah-indonesia/api/${level}/${encodeURIComponent(numericParent)}.json`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
      next: { revalidate: 86400 },
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const list = await res.json();
    if (!Array.isArray(list)) return null;
    return list
      .map((item: any) => ({
        code: formatNumericCodeToDotted(level, String(item.id || item.code || '')),
        name: String(item.name || '').trim(),
      }))
      .filter((x: RegionItem) => x.code && x.name)
      .sort((a: RegionItem, b: RegionItem) => a.name.localeCompare(b.name, 'id'));
  } catch {
    clearTimeout(timer);
    return null;
  }
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const level = (searchParams.get('level') || 'provinces') as RegionLevel;
    const code = (searchParams.get('code') || '').trim();

    if (!['provinces', 'regencies', 'districts', 'villages'].includes(level)) {
      return NextResponse.json({ error: 'Level wilayah tidak valid' }, { status: 400 });
    }

    if (level !== 'provinces' && (!code || !/^[0-9.]+$/.test(code))) {
      return NextResponse.json({ error: 'Kode wilayah induk tidak valid' }, { status: 400 });
    }

    let items = await fetchFromWilayahId(level, code);
    if (!items || items.length === 0) {
      items = await fetchFromEmsifa(level, code);
    }

    if (!items) {
      return NextResponse.json(
        { error: 'Gagal memuat daftar wilayah Indonesia', items: [] },
        { status: 502 }
      );
    }

    return NextResponse.json(
      { items },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=43200',
        },
      }
    );
  } catch (err) {
    console.error('[api/wilayah] error:', err);
    return NextResponse.json({ error: 'Terjadi kesalahan memuat wilayah', items: [] }, { status: 500 });
  }
}
