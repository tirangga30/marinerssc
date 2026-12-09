import React, { cache } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/db';

import ArticleSlider from '@/components/ArticleSlider';
import ArticleActionBar from '@/components/ArticleActionBar';
import { getArticlePhotos } from '@/lib/articles';
import { getSiteBaseUrl } from '@/lib/siteUrl';
import { ensureDbColumns } from '@/lib/dbMigrations';

export const dynamic = 'force-dynamic';

const findPublicArticle = cache(async (rawSlug: string) => {
  await ensureDbColumns().catch(() => {});
  let decodedSlug = rawSlug;
  try {
    decodedSlug = decodeURIComponent(rawSlug);
  } catch {
    decodedSlug = rawSlug;
  }

  const article = await prisma.article.findFirst({
    where: {
      OR: [{ slug: decodedSlug }, { id: decodedSlug }],
    },
  });

  if (!article || article.isHidden) {
    return null;
  }

  let likes = 0;
  let shares = 0;
  try {
    const countRows: any[] = await prisma.$queryRaw`
      SELECT COALESCE("likes", 0) AS "likes", COALESCE("shares", 0) AS "shares"
      FROM "Article"
      WHERE "id" = ${article.id}
      LIMIT 1
    `;
    if (countRows?.[0]) {
      likes = Math.max(0, Number(countRows[0].likes || 0));
      shares = Math.max(0, Number(countRows[0].shares || 0));
    }
  } catch {
    // ignore
  }

  return { ...article, likes, shares };
});

const getTeamDisplayName = cache(async (): Promise<string> => {
  try {
    const setting = await (prisma as any).systemSetting.findUnique({
      where: { id: 'default' },
      select: { teamName: true },
    });
    if (setting?.teamName?.trim()) {
      return setting.teamName.trim();
    }
  } catch {
    // Fallback
  }
  return 'TEAM';
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;

  const [article, teamName] = await Promise.all([
    findPublicArticle(slug),
    getTeamDisplayName(),
  ]);

  if (!article) {
    return {
      title: `Berita Tidak Ditemukan | ${teamName}`,
    };
  }

  const baseUrl = await getSiteBaseUrl();
  const encodedSlug = encodeURIComponent(article.slug);
  const articleUrl = `${baseUrl}/articles/${encodedSlug}`;
  const shareImageUrl = `${baseUrl}/api/articles/${encodedSlug}/share-image`;
  const description = `Baca selengkapnya: ${article.title}`;

  return {
    title: article.title,
    description,
    openGraph: {
      title: article.title,
      description,
      url: articleUrl,
      type: 'article',
      siteName: teamName,
      images: [
        {
          url: shareImageUrl,
          alt: article.title,
          type: 'image/jpeg',
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: article.title,
      description,
      images: [shareImageUrl],
    },
  };
}

export default async function ArticleDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  const article = await findPublicArticle(slug);

  if (!article) {
    notFound();
  }

  const articleImages = getArticlePhotos(article);

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-5 sm:py-8">
      <article className="space-y-4 sm:space-y-5">
        {/* Category (abu cerah tanpa box), Title (jangan putih), Date dibawah judul di kiri */}
        <div className="space-y-1.5 text-left">
          <span className="block text-[11px] sm:text-xs font-bold uppercase tracking-widest text-slate-400">
            {article.category}
          </span>

          <h1 className="article-detail-title text-xl sm:text-3xl font-black uppercase leading-tight tracking-tight">
            {article.title}
          </h1>

          <p className="text-xs text-slate-400 font-medium text-left">
            {new Date(article.publishedAt).toLocaleDateString('id-ID', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}
          </p>
        </div>

        {/* Edge-to-Edge Swipeable IG-Style Photo Slider */}
        <div className="-mx-4 sm:mx-0">
          <ArticleSlider images={articleImages} altTitle={article.title} />
        </div>

        {/* Action Bar: Love + Count (ujung kiri) & Share + Count (tanpa tulisan, tanpa box) */}
        <ArticleActionBar
          article={{
            slug: article.slug,
            title: article.title,
            firstPhotoUrl: articleImages[0] || '/defaultteam.webp',
          }}
          initialLikes={article.likes}
          initialShares={article.shares}
        />

        {/* Article Body Content (tanpa box) */}
        <div className="prose max-w-none text-slate-700 text-sm sm:text-base leading-relaxed space-y-4 pt-1">
          {article.content.split('\n\n').map((paragraph, idx) => {
            if (paragraph.startsWith('### ')) {
              return (
                <h3 key={idx} className="text-lg sm:text-xl font-bold uppercase text-blue-600 pt-3 border-b border-slate-200 pb-1.5">
                  {paragraph.replace('### ', '')}
                </h3>
              );
            }
            if (paragraph.startsWith('#### ')) {
              return (
                <h4 key={idx} className="text-base sm:text-lg font-bold text-slate-800 pt-2">
                  {paragraph.replace('#### ', '')}
                </h4>
              );
            }
            if (paragraph.startsWith('> ')) {
              return (
                <blockquote key={idx} className="pl-4 border-l-4 border-sky-500 text-slate-600 italic">
                  {paragraph.replace('> ', '')}
                </blockquote>
              );
            }
            return <p key={idx}>{paragraph}</p>;
          })}
        </div>
      </article>
    </div>
  );
}
