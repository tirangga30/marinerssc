import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { prisma } from '@/lib/db';
import { getAdminSession } from '@/lib/auth';
import { getMemberSession } from '@/lib/memberAuth';
import { sanitizeFilename, getPosShort } from '@/lib/fileNaming';
import { uploadToCloud, getActiveCloudProvider } from '@/lib/cloudStorage';
import { getClientIp, checkSlidingWindowRateLimit } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';

const MAX_FILE_SIZE_BYTES = 8 * 1024 * 1024; // 8 MB max upload size
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/gif',
]);
const ALLOWED_SHARP_FORMATS = new Set(['jpeg', 'png', 'webp', 'avif', 'gif']);

export async function POST(req: Request) {
  try {
    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const requestedFolder = formData.get('folder') as string | null;

    const validFolders = ['players', 'matches', 'articles', 'members', 'general', 'team', 'posters', 'wallpapers'];
    const targetFolder =
      requestedFolder && validFolders.includes(requestedFolder.toLowerCase())
        ? requestedFolder.toLowerCase()
        : 'general';

    // ── 1. Authentication & Authorization Check ──
    const adminSession = await getAdminSession();

    if (!adminSession) {
      // Non-admin callers may ONLY upload to the "members" folder (logged-in member photo or public registration)
      if (targetFolder !== 'members') {
        return NextResponse.json(
          { error: 'Akses ditolak. Hanya admin yang dapat mengunggah ke folder ini.' },
          { status: 401 }
        );
      }

      const memberSession = await getMemberSession();
      if (!memberSession) {
        // Verify community feature is actually enabled before allowing public registration uploads
        const setting = await (prisma as any).systemSetting
          ?.findUnique({ where: { id: 'default' }, select: { isCommunityEnabled: true } })
          .catch(() => null);
        if (setting && setting.isCommunityEnabled === false) {
          return NextResponse.json({ error: 'Akses unggah ditolak.' }, { status: 401 });
        }
      }

      // Rate-limit non-admin uploads (10 files per 15 minutes per IP — plenty for registration photo + proof)
      const ip = getClientIp(req);
      const rl = checkSlidingWindowRateLimit(`upload-public:${ip}`, 10, 15 * 60 * 1000);
      if (!rl.allowed) {
        return NextResponse.json(
          { error: 'Terlalu banyak permintaan unggah. Silakan coba beberapa menit lagi.' },
          { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
        );
      }
    }

    if (!file) {
      return NextResponse.json({ error: 'Tidak ada file yang diunggah' }, { status: 400 });
    }

    // ── 2. Strict File Size Validation (Max 8 MB) ──
    if (file.size <= 0) {
      return NextResponse.json({ error: 'File kosong atau rusak' }, { status: 400 });
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      return NextResponse.json(
        { error: 'Ukuran file terlalu besar. Maksimal 8 MB.' },
        { status: 413 }
      );
    }

    // ── 3. Strict File Type Validation (Block SVG / Scripts / Non-Images) ──
    const lowerName = (file.name || '').toLowerCase();
    const declaredType = (file.type || '').toLowerCase();

    if (declaredType === 'image/svg+xml' || lowerName.endsWith('.svg')) {
      return NextResponse.json(
        { error: 'Format SVG tidak diizinkan demi keamanan. Gunakan PNG, JPG, atau WebP.' },
        { status: 400 }
      );
    }

    if (declaredType && !ALLOWED_MIME_TYPES.has(declaredType)) {
      return NextResponse.json(
        { error: 'Format file tidak didukung. Hanya gambar JPG, PNG, WebP, AVIF, atau GIF yang diizinkan.' },
        { status: 400 }
      );
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    // ── 4. Magic-Byte Verification & Safe Re-encoding via Sharp (Strips EXIF/Payloads) ──
    let finalBuffer: Buffer;
    const finalExt = '.webp';
    const mimeType = 'image/webp';

    try {
      const metadata = await sharp(buffer, { limitInputPixels: 40_000_000 }).metadata();
      if (!metadata.format || !ALLOWED_SHARP_FORMATS.has(metadata.format)) {
        return NextResponse.json(
          { error: 'File bukan format gambar raster yang valid (JPG/PNG/WebP/GIF).' },
          { status: 400 }
        );
      }

      let sharpPipeline = sharp(buffer, { limitInputPixels: 40_000_000 }).rotate(); // auto-orient & strip EXIF

      // Smart max-dimensions based on use case to prevent megabyte-scale bloat
      if (targetFolder === 'matches' || targetFolder === 'team') {
        sharpPipeline = sharpPipeline.resize(400, 400, { fit: 'inside', withoutEnlargement: true });
      } else if (targetFolder === 'players' || targetFolder === 'members') {
        sharpPipeline = sharpPipeline.resize(800, 1000, { fit: 'inside', withoutEnlargement: true });
      } else if (targetFolder === 'posters' || targetFolder === 'wallpapers') {
        sharpPipeline = sharpPipeline.resize(1600, 900, { fit: 'inside', withoutEnlargement: true });
      } else {
        sharpPipeline = sharpPipeline.resize(1200, 800, { fit: 'inside', withoutEnlargement: true });
      }

      finalBuffer = await sharpPipeline.webp({ quality: 80, effort: 4 }).toBuffer();
    } catch {
      return NextResponse.json(
        { error: 'File gambar rusak atau tidak valid. Gunakan file JPG, PNG, atau WebP yang valid.' },
        { status: 400 }
      );
    }

    let targetDir = path.join(process.cwd(), 'public', 'uploads', targetFolder);
    let fileName = '';
    let publicUrl = '';
    let cloudPath = '';

    if (targetFolder === 'players') {
      const position = formData.get('position') as string | null;
      const number = formData.get('number') as string | null;
      const playerName = formData.get('playerName') as string | null;
      const customName = formData.get('customName') as string | null;
      const seasonName = formData.get('seasonName') as string | null;

      const pos = getPosShort(position);
      const num = number ? String(number).replace(/[^0-9]/g, '').slice(0, 3) || '0' : '0';
      const name = playerName
        ? sanitizeFilename(playerName)
        : customName
          ? sanitizeFilename(customName)
          : `Player_${Date.now()}`;
      const seasonPart = seasonName ? `_${sanitizeFilename(seasonName)}` : '';

      // Always include season & unique timestamp so uploading a new season's photo
      // NEVER overwrites a previous season's asset on Cloudinary or local disk.
      fileName = `${pos}_${num}_${name}${seasonPart}_${Date.now()}${finalExt}`;
      publicUrl = `/uploads/players/${fileName}`;
      cloudPath = `players/${fileName}`;
    } else if (targetFolder === 'members') {
      const position = formData.get('position') as string | null;
      const number = formData.get('number') as string | null;
      const playerName = formData.get('playerName') as string | null;
      const customName = formData.get('customName') as string | null;

      const pos = getPosShort(position);
      const num = number ? String(number).replace(/[^0-9]/g, '').slice(0, 3) : '';
      const name = playerName
        ? sanitizeFilename(playerName)
        : customName
          ? sanitizeFilename(customName)
          : `Member_${Date.now()}`;

      fileName = num
        ? `M_${pos}_${num}_${name}_${Date.now()}${finalExt}`
        : `M_${name}_${Date.now()}${finalExt}`;
      publicUrl = `/uploads/members/${fileName}`;
      cloudPath = `members/${fileName}`;
    } else if (targetFolder === 'matches') {
      const opponentName = formData.get('opponentName') as string | null;
      const customName = formData.get('customName') as string | null;

      const opp = opponentName
        ? sanitizeFilename(opponentName)
        : customName
          ? sanitizeFilename(customName)
          : `Opponent_${Date.now()}`;
      fileName = `${opp}${finalExt}`;
      publicUrl = `/uploads/matches/${fileName}`;
      cloudPath = `matches/${fileName}`;
    } else if (targetFolder === 'articles') {
      const articleSlug = formData.get('articleSlug') as string | null;
      const articleTitle = formData.get('articleTitle') as string | null;
      const slotIndex = formData.get('slotIndex') as string | null;

      let slug = articleSlug;
      if (!slug && articleTitle) {
        slug = articleTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
      }
      if (!slug) {
        slug = `article-${Date.now()}`;
      }
      slug = slug.toLowerCase().replace(/[^a-z0-9_-]+/g, '').slice(0, 80) || `article-${Date.now()}`;

      targetDir = path.join(process.cwd(), 'public', 'uploads', 'articles', slug);
      const slotNum =
        slotIndex !== null && slotIndex !== undefined && slotIndex !== ''
          ? Math.max(1, parseInt(slotIndex) + 1 || 1)
          : 1;
      fileName = `foto_${slotNum}_${Date.now()}${finalExt}`;
      publicUrl = `/uploads/articles/${slug}/${fileName}`;
      cloudPath = `articles/${slug}/${fileName}`;
    } else {
      const baseNameWithoutExt = path.parse(file.name).name;
      const cleanFileName = sanitizeFilename(baseNameWithoutExt.replace(/[^a-zA-Z0-9.-]/g, '_'));
      fileName = `${Date.now()}-${cleanFileName}${finalExt}`;
      publicUrl = `/uploads/${targetFolder}/${fileName}`;
      cloudPath = `${targetFolder}/${fileName}`;
    }

    // 1. Try uploading to Cloud Storage (Cloudinary or Vercel Blob)
    const activeProvider = getActiveCloudProvider();
    if (activeProvider !== 'none') {
      const cloudUrl = await uploadToCloud({
        buffer: finalBuffer,
        pathname: cloudPath,
        mimeType,
      });

      if (cloudUrl) {
        return NextResponse.json({ url: cloudUrl, provider: activeProvider, success: true });
      }
    }

    // 2. On local server / development, write to public/uploads
    if (!process.env.VERCEL) {
      try {
        if (!fs.existsSync(targetDir)) {
          fs.mkdirSync(targetDir, { recursive: true });
        }
        const filePath = path.join(targetDir, fileName);
        await fs.promises.writeFile(filePath, finalBuffer);
        return NextResponse.json({ url: publicUrl, provider: 'local', success: true });
      } catch (fsErr) {
        console.warn('Local fs write failed, checking fallback:', fsErr);
      }
    }

    // 3. Compact fallback on Vercel if cloud storage isn't configured
    let compactBuffer = finalBuffer;
    try {
      compactBuffer = await sharp(finalBuffer)
        .resize(400, 400, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 60, effort: 4 })
        .toBuffer();
    } catch {}
    const safeDataUrl = `data:${mimeType};base64,${compactBuffer.toString('base64')}`;

    return NextResponse.json({
      url: safeDataUrl,
      provider: 'compact-base64-fallback',
      warning: 'Connect Vercel Blob or Cloudinary for optimal storage.',
      success: true,
    });
  } catch (error) {
    console.error('Upload API Error:', error);
    return NextResponse.json({ error: 'Gagal mengunggah foto' }, { status: 500 });
  }
}
