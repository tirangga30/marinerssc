import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import fs from 'fs';
import path from 'path';
import { prisma } from '@/lib/db';
import { getAdminSession } from '@/lib/auth';
import { revalidatePath } from 'next/cache';
import { ensureDbColumns } from '@/lib/dbMigrations';
import { syncFaviconFiles } from '@/lib/favicon';
import { getThemeColors, saveThemeColors, DEFAULT_LIGHT_BG, DEFAULT_DARK_BG } from '@/lib/themeColors';
import { handleGlobalTemplateChange } from '@/lib/seasonTemplates';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await ensureDbColumns().catch(() => null);

    const [setting, themeColors] = await Promise.all([
      (prisma as any).systemSetting.findUnique({
        where: { id: 'default' },
      }),
      getThemeColors().catch(() => ({ lightBgColor: DEFAULT_LIGHT_BG, darkBgColor: DEFAULT_DARK_BG })),
    ]);

    return NextResponse.json({
      teamName: setting?.teamName || 'TEAM',
      teamLogo: setting?.teamLogo || '/defaultteam.webp',
      clubType: setting?.clubType || 'SOCCER CLUB',
      clubBio: setting?.clubBio || 'Klub Sepak Bola Profesional. Berkomitmen menjunjung tinggi keunggulan, sportivitas, dan meraih kejayaan di setiap kompetisi.',
      playerDefaultPhoto: setting?.playerDefaultPhoto || '/playertemplate.webp',
      loginWallpaper: setting?.loginWallpaper || '/NYCOMP.webp',
      adminWallpaper: setting?.adminWallpaper || '/stadium.webp',
      playerCardBg: setting?.playerCardBg || '/bgprofil2.webp',
      matchCardBg: setting?.matchCardBg || '/stadium.webp',
      teamStatsBg: setting?.teamStatsBg || '',
      themeMode: setting?.themeMode === 'dark' ? 'dark' : 'light',
      lightBgColor: themeColors.lightBgColor,
      darkBgColor: themeColors.darkBgColor,
      hasCustomPin: setting ? setting.securityPin !== '1234' : false,
      isCommunityEnabled: setting ? setting.isCommunityEnabled !== false : true,
      showHeroOverlay: setting ? Boolean(setting.showHeroOverlay) : false,
      heroTagline: setting?.heroTagline || 'SOCCER CLUB',
      heroSubtitle: setting?.heroSubtitle || 'Lebih dari sekadar sepak bola.',
      heroCtaText: setting?.heroCtaText || 'LIHAT TIM',
      whatsappMode: setting?.whatsappMode || 'disabled',
      whatsappToken: setting?.whatsappToken || '',
      whatsappConnectedPhone: setting?.whatsappConnectedPhone || '',
      whatsappBirthdayEnabled: setting ? setting.whatsappBirthdayEnabled !== false : true,
      whatsappBirthdayGroupId: setting?.whatsappBirthdayGroupId || '',
      whatsappBirthdayGroupName: setting?.whatsappBirthdayGroupName || '',
    }, {
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    });
  } catch (err: any) {
    console.error('Error fetching system settings:', err);
    return NextResponse.json({
      teamName: 'TEAM',
      teamLogo: '/defaultteam.webp',
      clubType: 'SOCCER CLUB',
      clubBio: 'Klub Sepak Bola Profesional. Berkomitmen menjunjung tinggi keunggulan, sportivitas, dan meraih kejayaan di setiap kompetisi.',
      playerDefaultPhoto: '/playertemplate.webp',
      loginWallpaper: '/NYCOMP.webp',
      adminWallpaper: '/stadium.webp',
      playerCardBg: '/bgprofil2.webp',
      matchCardBg: '/stadium.webp',
      teamStatsBg: '',
      themeMode: 'light',
      lightBgColor: DEFAULT_LIGHT_BG,
      darkBgColor: DEFAULT_DARK_BG,
      hasCustomPin: false,
      isCommunityEnabled: true,
      showHeroOverlay: false,
      heroTagline: 'SOCCER CLUB',
      heroSubtitle: 'Lebih dari sekadar sepak bola.',
      heroCtaText: 'LIHAT TIM',
      whatsappMode: 'disabled',
      whatsappToken: '',
      whatsappConnectedPhone: '',
      whatsappBirthdayEnabled: true,
      whatsappBirthdayGroupId: '',
      whatsappBirthdayGroupName: '',
    });
  }
}

export async function PUT(req: Request) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const cookieStore = await cookies();
  const unlocked = cookieStore.get('team_mgmt_unlocked')?.value === 'true';
  if (!unlocked) {
    return NextResponse.json({ error: 'Portal Team Management terkunci. Silakan masukkan PIN terlebih dahulu.' }, { status: 403 });
  }

  try {
    await ensureDbColumns().catch(() => null);

    const body = await req.json();
    const {
      teamName, teamLogo, clubType, clubBio, playerDefaultPhoto, loginWallpaper, adminWallpaper,
      playerCardBg, matchCardBg, teamStatsBg, themeMode, lightBgColor, darkBgColor, isCommunityEnabled, showHeroOverlay,
      heroTagline, heroSubtitle, heroCtaText,
      whatsappMode, whatsappToken,
      whatsappBirthdayEnabled, whatsappBirthdayGroupId, whatsappBirthdayGroupName,
      currentPin, newPin
    } = body;

    const currentSetting = await (prisma as any).systemSetting.findUnique({
      where: { id: 'default' },
    });

    const updateData: any = {};

    if (clubType !== undefined && typeof clubType === 'string') {
      const cleanClubType = clubType.trim().toUpperCase();
      const validTypes = ['SOCCER CLUB', 'FOOTBALL CLUB', 'FOOTBALL COMMUNITY', 'SOCCER COMMUNITY'];
      updateData.clubType = validTypes.includes(cleanClubType) ? cleanClubType : 'SOCCER CLUB';
    }

    if (clubBio !== undefined && typeof clubBio === 'string') {
      updateData.clubBio = clubBio.trim();
    }

    if (playerDefaultPhoto !== undefined && typeof playerDefaultPhoto === 'string') {
      const nextTemplatePhoto = playerDefaultPhoto.trim() || '/playertemplate.webp';
      const prevTemplatePhoto = (currentSetting?.playerDefaultPhoto || '/playertemplate.webp').trim() || '/playertemplate.webp';
      updateData.playerDefaultPhoto = nextTemplatePhoto;
      if (nextTemplatePhoto !== prevTemplatePhoto) {
        await handleGlobalTemplateChange(prevTemplatePhoto, nextTemplatePhoto);
      }
    }

    if (isCommunityEnabled !== undefined) {
      updateData.isCommunityEnabled = Boolean(isCommunityEnabled);
    }

    if (showHeroOverlay !== undefined) {
      updateData.showHeroOverlay = Boolean(showHeroOverlay);
    }

    if (heroTagline !== undefined && typeof heroTagline === 'string') {
      updateData.heroTagline = heroTagline.trim() || 'SOCCER CLUB';
    }

    if (heroSubtitle !== undefined && typeof heroSubtitle === 'string') {
      updateData.heroSubtitle = heroSubtitle.trim() || 'Lebih dari sekadar sepak bola.';
    }

    if (heroCtaText !== undefined && typeof heroCtaText === 'string') {
      updateData.heroCtaText = heroCtaText.trim() || 'LIHAT TIM';
    }

    if (playerCardBg !== undefined && typeof playerCardBg === 'string') {
      updateData.playerCardBg = playerCardBg.trim() || '/bgprofil2.webp';
    }

    if (matchCardBg !== undefined && typeof matchCardBg === 'string') {
      updateData.matchCardBg = matchCardBg.trim() || '/stadium.webp';
    }

    if (teamStatsBg !== undefined && typeof teamStatsBg === 'string') {
      updateData.teamStatsBg = teamStatsBg.trim();
    }

    if (themeMode !== undefined && typeof themeMode === 'string') {
      updateData.themeMode = themeMode.trim().toLowerCase() === 'dark' ? 'dark' : 'light';
    }

    if (lightBgColor !== undefined || darkBgColor !== undefined) {
      await saveThemeColors({
        lightBgColor: typeof lightBgColor === 'string' ? lightBgColor : undefined,
        darkBgColor: typeof darkBgColor === 'string' ? darkBgColor : undefined,
      }).catch((err) => console.warn('Failed saving theme colors:', err));
    }

    if (teamName !== undefined && typeof teamName === 'string') {
      updateData.teamName = teamName.trim() || 'TEAM';
    }

    if (teamLogo !== undefined && typeof teamLogo === 'string' && teamLogo.trim()) {
      updateData.teamLogo = teamLogo.trim();

      // Automatically convert and sync uploaded logo to favicon.ico, icon.png, apple-icon.png, and marinerssc.webp
      try {
        let logoBuf: Buffer | null = null;
        if (teamLogo.startsWith('/uploads/')) {
          const sourcePath = path.join(process.cwd(), 'public', teamLogo.replace(/^\//, ''));
          const targetPath = path.join(process.cwd(), 'public', 'marinerssc.webp');
          if (fs.existsSync(sourcePath)) {
            // Backup original default once if not already backed up
            const backupPath = path.join(process.cwd(), 'public', 'marinerssc_default.webp');
            if (!fs.existsSync(backupPath) && fs.existsSync(targetPath)) {
              fs.copyFileSync(targetPath, backupPath);
            }
            fs.copyFileSync(sourcePath, targetPath);
            logoBuf = fs.readFileSync(sourcePath);
          }
        } else if (teamLogo.startsWith('data:')) {
          const match = teamLogo.match(/^data:([^;]+);base64,(.+)$/);
          if (match) {
            logoBuf = Buffer.from(match[2], 'base64');
          }
        }

        if (logoBuf) {
          syncFaviconFiles(logoBuf).catch((e) => console.warn('Favicon sync failed:', e));
        }
      } catch (copyErr) {
        console.warn('Error syncing marinerssc.webp and favicons:', copyErr);
      }
    }

    if (loginWallpaper !== undefined && typeof loginWallpaper === 'string') {
      updateData.loginWallpaper = loginWallpaper.trim() || '/NYCOMP.webp';
    }

    if (adminWallpaper !== undefined && typeof adminWallpaper === 'string') {
      updateData.adminWallpaper = adminWallpaper.trim() || '/stadium.webp';
    }

    if (whatsappMode !== undefined && typeof whatsappMode === 'string') {
      const cleanMode = whatsappMode.trim().toLowerCase();
      updateData.whatsappMode = cleanMode === 'scan' ? 'scan' : 'disabled';
    }

    if (whatsappToken !== undefined && typeof whatsappToken === 'string') {
      updateData.whatsappToken = whatsappToken.trim();
    }

    if (whatsappBirthdayEnabled !== undefined) {
      updateData.whatsappBirthdayEnabled = Boolean(whatsappBirthdayEnabled);
    }

    if (whatsappBirthdayGroupId !== undefined && typeof whatsappBirthdayGroupId === 'string') {
      updateData.whatsappBirthdayGroupId = whatsappBirthdayGroupId.trim();
    }

    if (whatsappBirthdayGroupName !== undefined && typeof whatsappBirthdayGroupName === 'string') {
      updateData.whatsappBirthdayGroupName = whatsappBirthdayGroupName.trim();
    }

    // Changing Security PIN
    if (newPin) {
      const cleanNewPin = String(newPin).trim();
      if (cleanNewPin.length < 4 || cleanNewPin.length > 8) {
        return NextResponse.json({ error: 'PIN baru harus terdiri dari 4 hingga 8 digit angka' }, { status: 400 });
      }

      const expectedPin = currentSetting?.securityPin || '1234';
      if (String(currentPin).trim() !== String(expectedPin).trim()) {
        return NextResponse.json({ error: 'PIN lama salah' }, { status: 400 });
      }

      updateData.securityPin = cleanNewPin;
    }

    let updated: any;
    try {
      updated = await (prisma as any).systemSetting.upsert({
        where: { id: 'default' },
        update: updateData,
        create: {
          id: 'default',
          teamName: updateData.teamName || 'TEAM',
          teamLogo: updateData.teamLogo || '/defaultteam.webp',
          clubType: updateData.clubType || 'SOCCER CLUB',
          clubBio: updateData.clubBio || 'Klub Sepak Bola Profesional. Berkomitmen menjunjung tinggi keunggulan, sportivitas, dan meraih kejayaan di setiap kompetisi.',
          playerDefaultPhoto: updateData.playerDefaultPhoto || '/playertemplate.webp',
          loginWallpaper: updateData.loginWallpaper || '/NYCOMP.webp',
          adminWallpaper: updateData.adminWallpaper || '/stadium.webp',
          playerCardBg: updateData.playerCardBg || '/bgprofil2.webp',
          matchCardBg: updateData.matchCardBg || '/stadium.webp',
          teamStatsBg: updateData.teamStatsBg || '',
          themeMode: updateData.themeMode || 'light',
          securityPin: updateData.securityPin || '1234',
          isCommunityEnabled: updateData.isCommunityEnabled !== undefined ? updateData.isCommunityEnabled : true,
          showHeroOverlay: updateData.showHeroOverlay !== undefined ? updateData.showHeroOverlay : false,
          heroTagline: updateData.heroTagline || 'SOCCER CLUB',
          heroSubtitle: updateData.heroSubtitle || 'Lebih dari sekadar sepak bola.',
          heroCtaText: updateData.heroCtaText || 'LIHAT TIM',
          whatsappMode: updateData.whatsappMode || 'disabled',
          whatsappToken: updateData.whatsappToken || null,
          whatsappConnectedPhone: updateData.whatsappConnectedPhone || null,
        },
      });
    } catch (upsertErr: any) {
      if (String(upsertErr?.message || '').includes('teamStatsBg')) {
        const { teamStatsBg: rawTeamStatsBg, ...safeUpdateData } = updateData;
        updated = await (prisma as any).systemSetting.upsert({
          where: { id: 'default' },
          update: safeUpdateData,
          create: {
            id: 'default',
            teamName: safeUpdateData.teamName || 'TEAM',
            teamLogo: safeUpdateData.teamLogo || '/defaultteam.webp',
            clubType: safeUpdateData.clubType || 'SOCCER CLUB',
            clubBio: safeUpdateData.clubBio || 'Klub Sepak Bola Profesional. Berkomitmen menjunjung tinggi keunggulan, sportivitas, dan meraih kejayaan di setiap kompetisi.',
            playerDefaultPhoto: safeUpdateData.playerDefaultPhoto || '/playertemplate.webp',
            loginWallpaper: safeUpdateData.loginWallpaper || '/NYCOMP.webp',
            adminWallpaper: safeUpdateData.adminWallpaper || '/stadium.webp',
            playerCardBg: safeUpdateData.playerCardBg || '/bgprofil2.webp',
            matchCardBg: safeUpdateData.matchCardBg || '/stadium.webp',
            themeMode: safeUpdateData.themeMode || 'light',
            securityPin: safeUpdateData.securityPin || '1234',
            isCommunityEnabled: safeUpdateData.isCommunityEnabled !== undefined ? safeUpdateData.isCommunityEnabled : true,
            showHeroOverlay: safeUpdateData.showHeroOverlay !== undefined ? safeUpdateData.showHeroOverlay : false,
            heroTagline: safeUpdateData.heroTagline || 'SOCCER CLUB',
            heroSubtitle: safeUpdateData.heroSubtitle || 'Lebih dari sekadar sepak bola.',
            heroCtaText: safeUpdateData.heroCtaText || 'LIHAT TIM',
            whatsappMode: safeUpdateData.whatsappMode || 'disabled',
            whatsappToken: safeUpdateData.whatsappToken || null,
            whatsappConnectedPhone: safeUpdateData.whatsappConnectedPhone || null,
          },
        });
        if (rawTeamStatsBg !== undefined) {
          await prisma.$executeRaw`UPDATE "SystemSetting" SET "teamStatsBg" = ${rawTeamStatsBg} WHERE "id" = 'default'`;
          updated.teamStatsBg = rawTeamStatsBg;
        }
      } else {
        throw upsertErr;
      }
    }

    try {
      revalidatePath('/', 'layout');
      revalidatePath('/matches');
      revalidatePath('/players');
      revalidatePath('/stats');
    } catch (revErr) {
      console.warn('Revalidation notice:', revErr);
    }

    return NextResponse.json({
      success: true,
      message: 'Pengaturan tim berhasil disimpan',
      settings: {
        teamName: updated.teamName,
        teamLogo: updated.teamLogo,
        clubType: updated.clubType,
        clubBio: updated.clubBio,
        playerDefaultPhoto: updated.playerDefaultPhoto,
        loginWallpaper: updated.loginWallpaper,
        adminWallpaper: updated.adminWallpaper,
        playerCardBg: updated.playerCardBg,
        matchCardBg: updated.matchCardBg || '/stadium.webp',
        teamStatsBg: updated.teamStatsBg || '',
        themeMode: updated.themeMode === 'dark' ? 'dark' : 'light',
        showHeroOverlay: updated.showHeroOverlay,
        heroTagline: updated.heroTagline,
        heroSubtitle: updated.heroSubtitle,
        heroCtaText: updated.heroCtaText,
        whatsappMode: updated.whatsappMode,
        whatsappToken: updated.whatsappToken,
        whatsappConnectedPhone: updated.whatsappConnectedPhone,
      },
    });
  } catch (err: any) {
    console.error('Error updating system settings:', err);
    return NextResponse.json({ error: err?.message || 'Gagal memperbarui pengaturan tim' }, { status: 500 });
  }
}
