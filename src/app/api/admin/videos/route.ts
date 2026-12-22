import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/db';
import { getAdminSession } from '@/lib/auth';
import {
  getAllMatchVideos,
  saveMatchVideo,
  deleteMatchVideo,
} from '@/lib/videos';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const session = await getAdminSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const [videos, matches] = await Promise.all([
      getAllMatchVideos(),
      prisma.footballMatch.findMany({
        orderBy: { matchDate: 'desc' },
        select: {
          id: true,
          opponentName: true,
          matchDate: true,
          competition: true,
          stage: true,
          seasonName: true,
          isHome: true,
          homeScore: true,
          awayScore: true,
          status: true,
        },
      }),
    ]);

    return NextResponse.json({ videos, matches });
  } catch (error: any) {
    console.error('GET /api/admin/videos error:', error);
    return NextResponse.json({ error: error.message || 'Gagal memuat video' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getAdminSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const title = String(body.title || '').trim();
    const youtubeUrl = String(body.youtubeUrl || '').trim();
    const matchIds = Array.isArray(body.matchIds) ? body.matchIds : undefined;
    const matchId = body.matchId ? String(body.matchId).trim() : null;
    const publishedAt = body.publishedAt ? String(body.publishedAt) : new Date().toISOString();
    const id = body.id ? String(body.id).trim() : null;

    if (!title) {
      return NextResponse.json({ error: 'Judul video wajib diisi' }, { status: 400 });
    }
    if (!youtubeUrl) {
      return NextResponse.json({ error: 'Link YouTube wajib diisi' }, { status: 400 });
    }

    const { video: saved, previousMatchIds } = await saveMatchVideo({
      id,
      title,
      youtubeUrl,
      matchIds,
      matchId,
      publishedAt,
    });

    const affected = new Set<string>([...previousMatchIds, ...saved.matchIds]);
    for (const mid of affected) {
      revalidatePath(`/matches/${mid}`);
    }
    revalidatePath('/matches');

    return NextResponse.json({ success: true, video: saved });
  } catch (error: any) {
    console.error('POST /api/admin/videos error:', error);
    return NextResponse.json({ error: error.message || 'Gagal menyimpan video' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const session = await getAdminSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ error: 'ID video wajib disertakan' }, { status: 400 });
    }

    const { deletedMatchIds } = await deleteMatchVideo(id);
    for (const mid of deletedMatchIds) {
      revalidatePath(`/matches/${mid}`);
    }
    revalidatePath('/matches');

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('DELETE /api/admin/videos error:', error);
    return NextResponse.json({ error: error.message || 'Gagal menghapus video' }, { status: 500 });
  }
}
