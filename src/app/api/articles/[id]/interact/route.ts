import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { ensureDbColumns } from '@/lib/dbMigrations';
import { getClientIp, checkSlidingWindowRateLimit } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';

async function getArticleCounts(slugOrId: string): Promise<{ id: string; likes: number; shares: number } | null> {
  let decoded = slugOrId;
  try {
    decoded = decodeURIComponent(slugOrId);
  } catch {
    decoded = slugOrId;
  }

  const rows: any[] = await prisma.$queryRaw`
    SELECT "id", COALESCE("likes", 0) AS "likes", COALESCE("shares", 0) AS "shares"
    FROM "Article"
    WHERE "slug" = ${decoded} OR "id" = ${decoded}
    LIMIT 1
  `;

  if (!rows || rows.length === 0) return null;
  return {
    id: String(rows[0].id),
    likes: Math.max(0, Number(rows[0].likes || 0)),
    shares: Math.max(0, Number(rows[0].shares || 0)),
  };
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await ensureDbColumns().catch(() => {});
    const { id } = await params;
    const counts = await getArticleCounts(id);
    if (!counts) {
      return NextResponse.json({ error: 'Artikel tidak ditemukan' }, { status: 404 });
    }
    return NextResponse.json({ likes: counts.likes, shares: counts.shares });
  } catch (err) {
    console.error('GET /api/articles/[id]/interact error:', err);
    return NextResponse.json({ likes: 0, shares: 0 });
  }
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ip = getClientIp(req);
    const rl = checkSlidingWindowRateLimit(`article-interact:${ip}`, 60, 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Terlalu banyak permintaan. Coba lagi sebentar.' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
      );
    }

    await ensureDbColumns().catch(() => {});
    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || '').trim().toLowerCase();

    if (!['like', 'unlike', 'share'].includes(action)) {
      return NextResponse.json({ error: 'Aksi tidak valid' }, { status: 400 });
    }

    const current = await getArticleCounts(id);
    if (!current) {
      return NextResponse.json({ error: 'Artikel tidak ditemukan' }, { status: 404 });
    }

    if (action === 'like') {
      await prisma.$executeRaw`
        UPDATE "Article"
        SET "likes" = COALESCE("likes", 0) + 1
        WHERE "id" = ${current.id}
      `;
    } else if (action === 'unlike') {
      await prisma.$executeRaw`
        UPDATE "Article"
        SET "likes" = CASE WHEN COALESCE("likes", 0) > 0 THEN COALESCE("likes", 0) - 1 ELSE 0 END
        WHERE "id" = ${current.id}
      `;
    } else if (action === 'share') {
      await prisma.$executeRaw`
        UPDATE "Article"
        SET "shares" = COALESCE("shares", 0) + 1
        WHERE "id" = ${current.id}
      `;
    }

    const updated = await getArticleCounts(current.id);
    return NextResponse.json({
      success: true,
      likes: updated?.likes ?? current.likes,
      shares: updated?.shares ?? current.shares,
    });
  } catch (err: any) {
    console.error('POST /api/articles/[id]/interact error:', err);
    return NextResponse.json({ error: 'Gagal menyimpan interaksi' }, { status: 500 });
  }
}
