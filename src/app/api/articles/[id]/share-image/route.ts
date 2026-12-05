import fs from 'node:fs/promises';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import sharp from 'sharp';
import { prisma } from '@/lib/db';
import { getArticlePhotos } from '@/lib/articles';

export const runtime = 'nodejs';

async function loadImageBuffer(source: string, requestOrigin: string): Promise<Buffer | null> {
  if (!source) return null;

  try {
    if (source.startsWith('data:')) {
      const commaIndex = source.indexOf(',');
      if (commaIndex === -1) return null;
      const meta = source.slice(5, commaIndex);
      const payload = source.slice(commaIndex + 1);
      if (meta.includes(';base64')) {
        return Buffer.from(payload, 'base64');
      }
      return Buffer.from(decodeURIComponent(payload), 'utf-8');
    }

    if (source.startsWith('http://') || source.startsWith('https://')) {
      const response = await fetch(source, {
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) return null;
      return Buffer.from(await response.arrayBuffer());
    }

    // Local file under public/
    const cleanPath = decodeURIComponent(source.split('?')[0].split('#')[0]).replace(/^\/+/, '');
    const publicDir = path.resolve(process.cwd(), 'public');
    const resolvedPath = path.resolve(publicDir, cleanPath);

    if (resolvedPath === publicDir || resolvedPath.startsWith(`${publicDir}${path.sep}`)) {
      try {
        return await fs.readFile(resolvedPath);
      } catch {
        // Fallback to HTTP fetch from origin if static asset isn't readable on disk
      }
    }

    if (requestOrigin && !source.includes('/share-image')) {
      const assetUrl = `${requestOrigin}${source.startsWith('/') ? source : `/${source}`}`;
      const response = await fetch(assetUrl, {
        signal: AbortSignal.timeout(8000),
      });
      if (response.ok) {
        return Buffer.from(await response.arrayBuffer());
      }
    }
  } catch (err) {
    console.error('Failed loading article share image source:', err);
  }

  return null;
}

async function convertToShareJpeg(rawBuffer: Buffer): Promise<Buffer | null> {
  try {
    return await sharp(rawBuffer)
      .rotate()
      .resize(1200, 1500, { fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#0f172a' })
      .jpeg({ quality: 88 })
      .toBuffer();
  } catch (err) {
    console.error('Failed converting article image to JPEG:', err);
    return null;
  }
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    let decodedId = id;
    try {
      decodedId = decodeURIComponent(id);
    } catch {
      decodedId = id;
    }

    const article = await prisma.article.findFirst({
      where: {
        OR: [{ slug: decodedId }, { id: decodedId }],
      },
      select: {
        id: true,
        slug: true,
        isHidden: true,
        thumbnail: true,
        images: true,
      },
    });

    if (!article || article.isHidden) {
      return new NextResponse('Article not found', { status: 404 });
    }

    const requestOrigin = request.nextUrl.origin;
    const photos = getArticlePhotos(article);
    const candidates = [photos[0], '/defaultteam.webp', '/marinerssc.webp', '/stadium.webp'].filter(
      (item, index, arr): item is string =>
        Boolean(item) && item !== '/LOGIN.webp' && arr.indexOf(item) === index
    );

    let jpegBuffer: Buffer | null = null;
    for (const candidate of candidates) {
      const rawBuffer = await loadImageBuffer(candidate, requestOrigin);
      if (!rawBuffer) continue;
      jpegBuffer = await convertToShareJpeg(rawBuffer);
      if (jpegBuffer) break;
    }

    if (!jpegBuffer) {
      return new NextResponse('Image unavailable', { status: 404 });
    }

    return new NextResponse(new Uint8Array(jpegBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'image/jpeg',
        'Cache-Control': 'public, max-age=3600, s-maxage=3600',
      },
    });
  } catch (error) {
    console.error('GET /api/articles/[id]/share-image error:', error);
    return new NextResponse('Failed to generate share image', { status: 500 });
  }
}
