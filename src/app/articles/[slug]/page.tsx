import React, { cache } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/db';
import { Calendar, ArrowLeft, Tag } from 'lucide-react';

import ArticleSlider from '@/components/ArticleSlider';
import ArticleShareButton from '@/components/ArticleShareButton';
import { getArticlePhotos } from '@/lib/articles';
import { getSiteBaseUrl } from '@/lib/siteUrl';
import ScrollReveal from '@/components/ScrollReveal';

export const dynamic = 'force-dynamic';

const findPublicArticle = cache(async (rawSlug: string) => {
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

  return article;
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
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      

      <ScrollReveal>
        <article className="glass-panel p-6 sm:p-10 rounded-3xl border border-sky-400/30 space-y-8">
          
          {/* Category & Meta */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-3 py-1 rounded-md bg-sky-500 text-slate-950 font-black text-xs uppercase tracking-wider shadow">
                  {article.category}
                </span>
                <span className="text-xs text-slate-400 font-medium">
                  {new Date(article.publishedAt).toLocaleDateString('id-ID', {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  })}
                </span>
              </div>

              <ArticleShareButton
                article={{
                  slug: article.slug,
                  title: article.title,
                  firstPhotoUrl: articleImages[0] || '/defaultteam.webp',
                }}
              />
            </div>

            <h1 className="text-2xl sm:text-4xl font-black uppercase text-slate-100 blue-gradient-text leading-tight">
              {article.title}
            </h1>
          </div>

          {/* Article IG-style Photo Slider */}
          <ArticleSlider images={articleImages} altTitle={article.title} />

          {/* Article Body Content */}
          <div className="prose prose-invert max-w-none text-slate-300 text-sm sm:text-base leading-relaxed space-y-4">
            {article.content.split('\n\n').map((paragraph, idx) => {
              if (paragraph.startsWith('### ')) {
                return (
                  <h3 key={idx} className="text-xl font-bold uppercase text-sky-400 pt-4 border-b border-slate-800 pb-2">
                    {paragraph.replace('### ', '')}
                  </h3>
                );
              }
              if (paragraph.startsWith('#### ')) {
                return (
                  <h4 key={idx} className="text-lg font-bold text-slate-200 pt-2">
                    {paragraph.replace('#### ', '')}
                  </h4>
                );
              }
              if (paragraph.startsWith('> ')) {
                return (
                  <blockquote key={idx} className="p-4 rounded-xl glass-panel border-l-4 border-sky-500 text-sky-300 italic">
                    {paragraph.replace('> ', '')}
                  </blockquote>
                );
              }
              return <p key={idx}>{paragraph}</p>;
            })}
          </div>

        </article>
      </ScrollReveal>

    </div>
  );
}
