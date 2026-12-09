import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { getAdminSession } from '@/lib/auth';
import { revalidatePath } from 'next/cache';

function normalizePositionKey(pos?: string | null): 'GOALKEEPER' | 'DEFENDER' | 'MIDFIELDER' | 'FORWARD' {
  const p = (pos || '').trim().toUpperCase();
  if (p === 'GK' || p === 'GOALKEEPER') return 'GOALKEEPER';
  if (p === 'DF' || p === 'DEFENDER' || p.includes('CB') || p.includes('LB') || p.includes('RB')) return 'DEFENDER';
  if (p === 'MF' || p === 'MIDFIELDER' || p.includes('CM') || p.includes('CAM') || p.includes('CDM')) return 'MIDFIELDER';
  return 'FORWARD';
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getAdminSession();
    if (!session && process.env.NODE_ENV === 'production') {
      return NextResponse.json({ error: 'Tidak sah' }, { status: 401 });
    }

    const { id } = await params;
    const body = await req.json();
    const { playerId, isFeatured, featuredPlayerIds } = body;

    const season = await prisma.season.findUnique({
      where: { id },
      include: { players: { select: { id: true, position: true, isFeatured: true } } },
    });
    if (!season) {
      return NextResponse.json({ error: 'Musim tidak ditemukan' }, { status: 404 });
    }

    const posByPlayerId = new Map(
      season.players.map((p) => [p.id, normalizePositionKey(p.position)])
    );

    let finalIds: string[] = [];
    if (Array.isArray(featuredPlayerIds)) {
      const counts: Record<string, number> = {};
      for (const pid of featuredPlayerIds) {
        if (typeof pid !== 'string' || finalIds.includes(pid)) continue;
        const pos = posByPlayerId.get(pid);
        if (!pos) continue;
        if ((counts[pos] || 0) >= 2) continue;
        counts[pos] = (counts[pos] || 0) + 1;
        finalIds.push(pid);
        if (finalIds.length >= 8) break;
      }
    } else if (playerId) {
      const rawCurrent = season.featuredPlayerIds;
      const current: string[] = typeof rawCurrent === 'string'
        ? (() => { try { return JSON.parse(rawCurrent); } catch { return []; } })()
        : (Array.isArray(rawCurrent) ? rawCurrent : []);
      // Filter stale IDs no longer in this season
      const validCurrent = current.filter((pid) => posByPlayerId.has(pid));

      if (isFeatured) {
        let targetPos = posByPlayerId.get(playerId);
        if (!targetPos) {
          const targetRec = await prisma.player.findUnique({
            where: { id: playerId },
            select: { position: true },
          });
          targetPos = normalizePositionKey(targetRec?.position);
        }

        const alreadyStarred = validCurrent.includes(playerId);
        const samePosCount = validCurrent.filter((pid) => posByPlayerId.get(pid) === targetPos).length;

        if (!alreadyStarred && samePosCount >= 2) {
          return NextResponse.json(
            {
              error: `Maksimal 2 pemain bintang untuk posisi ${targetPos} di musim ${season.name} sudah tercapai (total maksimal 8 pemain).`,
            },
            { status: 400 }
          );
        }
        finalIds = [...new Set([...validCurrent, playerId])];
      } else {
        finalIds = validCurrent.filter((pid) => pid !== playerId);
      }
    }

    const isSqlite = typeof season.featuredPlayerIds === 'string';
    await prisma.season.update({
      where: { id },
      data: { featuredPlayerIds: isSqlite ? JSON.stringify(finalIds) : (finalIds as any) },
    });

    if (playerId) {
      // Also update player.isFeatured as fallback
      await prisma.player.update({
        where: { id: playerId },
        data: { isFeatured: Boolean(isFeatured) },
      });
    }

    revalidatePath('/');
    revalidatePath('/players');

    return NextResponse.json({
      success: true,
      featuredPlayerIds: finalIds,
    });
  } catch (error: any) {
    console.error('Failed to update featured players for season:', error);
    return NextResponse.json(
      { error: error?.message || 'Gagal mengubah pemain bintang musim' },
      { status: 500 }
    );
  }
}
