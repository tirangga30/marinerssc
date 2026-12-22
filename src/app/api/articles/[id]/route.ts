import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/db';
import { getAdminSession } from '@/lib/auth';
import { parseWibDate } from '@/lib/date';
import { cleanupUnusedUploads } from '@/lib/cleanup';
import { renameArticleFolder } from '@/lib/fileNaming';
import { revalidateArticleCaches } from '@/lib/articleCache';
import { ensureDbColumns } from '@/lib/dbMigrations';
import { parseMatchIds, serializeMatchIds } from '@/lib/matchLinks';

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getAdminSession();
    if (!session) {
      return NextResponse.json({ error: 'Tidak sah' }, { status: 401 });
    }

    await ensureDbColumns().catch(() => {});
    const { id } = await params;
    const data = await req.json();

    const existingArticle = await prisma.article.findUnique({ where: { id } });
    if (!existingArticle) {
      return NextResponse.json({ error: 'Artikel tidak ditemukan' }, { status: 404 });
    }

    // Keep existing permalink slug stable when editing title so open tabs & shared WhatsApp links never break
    const oldSlug = existingArticle.slug || '';
    let newSlug = oldSlug;
    if (!newSlug) {
      newSlug = data.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
      if (!newSlug) newSlug = `article-${Date.now()}`;

      const existingWithSlug = await prisma.article.findFirst({
        where: { slug: newSlug, NOT: { id } },
      });
      if (existingWithSlug) {
        newSlug = `${newSlug}-${Date.now()}`;
      }
    }

    let validPhotos: string[] = [];
    if (Array.isArray(data.images) && data.images.length > 0) {
      validPhotos = data.images.filter(Boolean);
    } else if (data.thumbnail) {
      validPhotos = [data.thumbnail];
    }

    let thumbnailValue = validPhotos.length > 0 ? validPhotos.join('|||') : '/LOGIN.webp';

    // Auto-rename article subfolder if slug changed
    if (oldSlug && newSlug && oldSlug !== newSlug) {
      const { newThumbnail, newImages } = renameArticleFolder(
        oldSlug,
        newSlug,
        thumbnailValue,
        validPhotos
      );
      thumbnailValue = newThumbnail;
      validPhotos = newImages;
    }

    const hasMatchInput = data.matchIds !== undefined || data.matchId !== undefined;
    const nextMatchIds = hasMatchInput
      ? parseMatchIds(data.matchIds !== undefined ? data.matchIds : data.matchId)
      : parseMatchIds((existingArticle as any).matchId);
    const linkedMatchId = serializeMatchIds(nextMatchIds);

    const articleData: any = {
      title: data.title,
      slug: newSlug,
      category: data.category,
      thumbnail: thumbnailValue,
      images: JSON.stringify(validPhotos),
      content: data.content,
      matchId: linkedMatchId,
      isHidden: data.isHidden !== undefined ? Boolean(data.isHidden) : (existingArticle.isHidden || false),
      publishedAt: data.publishedAt ? parseWibDate(data.publishedAt) : new Date(),
    };

    const article = await prisma.article.update({
      where: { id },
      data: articleData,
    });

    // Automatically remove old replaced/unreferenced files from disk
    await cleanupUnusedUploads();

    revalidateArticleCaches([oldSlug, article.slug]);
    const affectedMatchIds = new Set<string>([
      ...parseMatchIds((existingArticle as any).matchId),
      ...nextMatchIds,
    ]);
    for (const mid of affectedMatchIds) {
      revalidatePath(`/matches/${mid}`);
    }

    return NextResponse.json(article);
  } catch (error: any) {
    console.error('Error updating article:', error);
    return NextResponse.json({ error: error?.message || 'Gagal memperbarui artikel' }, { status: 500 });
  }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getAdminSession();
    if (!session) {
      return NextResponse.json({ error: 'Tidak sah' }, { status: 401 });
    }

    const { id } = await params;
    const data = await req.json();

    const existingArticle = await prisma.article.findUnique({ where: { id } });
    if (!existingArticle) {
      return NextResponse.json({ error: 'Artikel tidak ditemukan' }, { status: 404 });
    }

    const newHidden = data.isHidden !== undefined ? Boolean(data.isHidden) : !existingArticle.isHidden;

    const updated = await prisma.article.update({
      where: { id },
      data: {
        isHidden: newHidden,
      },
    });

    revalidateArticleCaches([updated.slug]);
    for (const mid of parseMatchIds((existingArticle as any).matchId)) {
      revalidatePath(`/matches/${mid}`);
    }

    return NextResponse.json(updated);
  } catch (error: any) {
    console.error('Error toggling article hidden:', error);
    return NextResponse.json({ error: error?.message || 'Gagal mengubah status sembunyikan artikel' }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getAdminSession();
    if (!session) {
      return NextResponse.json({ error: 'Tidak sah' }, { status: 401 });
    }

    await ensureDbColumns().catch(() => {});
    const { id } = await params;
    const existingArticle: any = await prisma.article.findUnique({
      where: { id },
      select: { slug: true, matchId: true } as any,
    });
    await prisma.article.delete({ where: { id } });

    // Automatically remove deleted article's files from disk
    await cleanupUnusedUploads();

    revalidateArticleCaches([existingArticle?.slug]);
    for (const mid of parseMatchIds(existingArticle?.matchId)) {
      revalidatePath(`/matches/${mid}`);
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: 'Gagal menghapus artikel' }, { status: 500 });
  }
}
