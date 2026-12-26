import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/db';
import { getAdminSession } from '@/lib/auth';
import { ensureVenuesTableAndSeed, getAllVenues, normalizeMapsUrl } from '@/lib/venues';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const venues = await getAllVenues();
    return NextResponse.json({ venues });
  } catch (err: any) {
    console.error('GET /api/venues error:', err);
    return NextResponse.json({ venues: [], error: 'Gagal memuat data lapangan' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    await ensureVenuesTableAndSeed();
    const body = await req.json();
    const name = String(body.name || '').trim();
    const mapsUrl = normalizeMapsUrl(body.mapsUrl);
    const weatherAdm4 = body.weatherAdm4 ? String(body.weatherAdm4).trim() : null;
    const weatherRegionName = body.weatherRegionName ? String(body.weatherRegionName).trim() : null;

    if (!name) {
      return NextResponse.json({ error: 'Nama lapangan wajib diisi' }, { status: 400 });
    }

    const existing: any[] = await prisma.$queryRaw`
      SELECT "id" FROM "Venue" WHERE LOWER("name") = LOWER(${name}) LIMIT 1
    `;
    if (existing.length > 0) {
      return NextResponse.json({ error: `Lapangan "${name}" sudah terdaftar.` }, { status: 400 });
    }

    const id = crypto.randomUUID();
    await prisma.$executeRaw`
      INSERT INTO "Venue" ("id", "name", "mapsUrl", "weatherAdm4", "weatherRegionName", "createdAt", "updatedAt")
      VALUES (${id}, ${name}, ${mapsUrl}, ${weatherAdm4}, ${weatherRegionName}, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
    `;

    revalidatePath('/');
    revalidatePath('/matches');
    revalidatePath('/admin/matches');

    const venues = await getAllVenues();
    return NextResponse.json({ success: true, venue: { id, name, mapsUrl, weatherAdm4, weatherRegionName }, venues });
  } catch (err: any) {
    console.error('POST /api/venues error:', err);
    return NextResponse.json({ error: 'Gagal menambah lapangan' }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    await ensureVenuesTableAndSeed();
    const body = await req.json();
    const id = String(body.id || '').trim();
    const name = String(body.name || '').trim();
    const mapsUrl = normalizeMapsUrl(body.mapsUrl);
    const weatherAdm4 = body.weatherAdm4 ? String(body.weatherAdm4).trim() : null;
    const weatherRegionName = body.weatherRegionName ? String(body.weatherRegionName).trim() : null;

    if (!id || !name) {
      return NextResponse.json({ error: 'ID dan nama lapangan wajib diisi' }, { status: 400 });
    }

    const currentRows: any[] = await prisma.$queryRaw`
      SELECT "id", "name" FROM "Venue" WHERE "id" = ${id} LIMIT 1
    `;
    if (currentRows.length === 0) {
      return NextResponse.json({ error: 'Lapangan tidak ditemukan' }, { status: 404 });
    }
    const oldName = String(currentRows[0].name || '');

    const dupRows: any[] = await prisma.$queryRaw`
      SELECT "id" FROM "Venue" WHERE LOWER("name") = LOWER(${name}) AND "id" != ${id} LIMIT 1
    `;
    if (dupRows.length > 0) {
      return NextResponse.json({ error: `Lapangan "${name}" sudah terdaftar.` }, { status: 400 });
    }

    await prisma.$executeRaw`
      UPDATE "Venue"
      SET "name" = ${name}, "mapsUrl" = ${mapsUrl}, "weatherAdm4" = ${weatherAdm4}, "weatherRegionName" = ${weatherRegionName}, "updatedAt" = CURRENT_TIMESTAMP
      WHERE "id" = ${id}
    `;

    // Keep existing matches synchronized if venue name was renamed
    if (oldName && oldName !== name) {
      await prisma.footballMatch.updateMany({
        where: { venue: oldName },
        data: { venue: name },
      });
    }

    revalidatePath('/');
    revalidatePath('/matches');
    revalidatePath('/admin/matches');

    const venues = await getAllVenues();
    return NextResponse.json({ success: true, venue: { id, name, mapsUrl, weatherAdm4, weatherRegionName }, venues });
  } catch (err: any) {
    console.error('PUT /api/venues error:', err);
    return NextResponse.json({ error: 'Gagal memperbarui lapangan' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    await ensureVenuesTableAndSeed();
    const { searchParams } = new URL(req.url);
    const id = String(searchParams.get('id') || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'ID lapangan tidak valid' }, { status: 400 });
    }

    await prisma.$executeRaw`DELETE FROM "Venue" WHERE "id" = ${id}`;

    revalidatePath('/');
    revalidatePath('/matches');
    revalidatePath('/admin/matches');

    const venues = await getAllVenues();
    return NextResponse.json({ success: true, venues });
  } catch (err: any) {
    console.error('DELETE /api/venues error:', err);
    return NextResponse.json({ error: 'Gagal menghapus lapangan' }, { status: 500 });
  }
}
