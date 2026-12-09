import React from 'react';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/db';
import { unstable_cache } from 'next/cache';
import { ArrowRight, Calendar, Newspaper } from 'lucide-react';
import { getMainThumbnail } from '@/lib/articles';
import SeasonSubNav from '@/components/SeasonSubNav';
import ScrollReveal from '@/components/ScrollReveal';

export const dynamic = 'force-dynamic';
export const revalidate = 60;

const getCachedArticlesData = unstable_cache(
  async () => {
    try {
      const [seasons, articles] = await Promise.all([
        prisma.season.findMany({
          orderBy: { year: 'desc' },
          select: { id: true, name: true, year: true, isCurrent: true },
        }),
        prisma.article.findMany({
          where: { isHidden: false },
          orderBy: { publishedAt: 'desc' },
          select: {
            id: true,
            title: true,
            slug: true,
            category: true,
            thumbnail: true,
            content: true,
            publishedAt: true,
          },
        }),
      ]);
      return { seasons: seasons || [], articles: articles || [] };
    } catch (e) {
      console.warn('Database unreachable in getCachedArticlesData, fallback to empty array:', e);
      return { seasons: [], articles: [] };
    }
  },
  ['mariners-articles-page-cache'],
  { revalidate: 60, tags: ['articles', 'seasons'] }
);

export default async function ArticlesPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; search?: string; season?: string }>;
}) {
  const params = await searchParams;
  const cookieStore = await cookies();
  const cookieSeason = cookieStore.get('public_season')?.value;
  const category = params.category || 'all';
  const query = params.search || '';

  const { seasons, articles } = await getCachedArticlesData();
  const defaultSeason = seasons.find((s) => Boolean(s.isCurrent))?.name || (seasons.length > 0 ? seasons[0].name : '');
  const selectedSeason = params.season || (cookieSeason && seasons.some((s) => s.name === cookieSeason) ? cookieSeason : defaultSeason);

  const filteredArticles = articles.filter((article) => {
    const matchCategory = category === 'all' || article.category === category;
    const matchSearch =
      !query ||
      article.title.toLowerCase().includes(query.toLowerCase()) ||
      article.content.toLowerCase().includes(query.toLowerCase());

    const articleYear = new Date(article.publishedAt).getFullYear().toString();
    const seasonYear = selectedSeason.match(/\d{4}/)?.[0] || selectedSeason;
    const matchSeason = selectedSeason === 'all' || !selectedSeason || articleYear === seasonYear;

    return matchCategory && matchSearch && matchSeason;
  });

  const categories = ['Laporan Pertandingan', 'Kabar Tim', 'Klub'];
  const seasonParam = selectedSeason && selectedSeason !== 'all' ? `&season=${encodeURIComponent(selectedSeason)}` : '';

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-6 sm:space-y-8">

        {/* Category Filter Bar (Navbar Underline Style) */}
        <div className="flex items-center justify-start gap-4 sm:gap-6 border-b border-slate-200 overflow-x-auto no-scrollbar">
          <Link
            href={`/articles?category=all${seasonParam}`}
            className={`pb-2.5 sm:pb-3 text-xs sm:text-sm font-bold uppercase tracking-wider transition-all duration-200 border-b-2 shrink-0 ${
              category === 'all'
                ? 'text-blue-600 border-blue-600 font-black'
                : 'text-slate-500 border-transparent hover:text-slate-900 hover:border-slate-300'
            }`}
          >
            Semua
          </Link>
          {categories.map((cat) => (
            <Link
              key={cat}
              href={`/articles?category=${encodeURIComponent(cat)}${seasonParam}`}
              className={`pb-2.5 sm:pb-3 text-xs sm:text-sm font-bold uppercase tracking-wider transition-all duration-200 border-b-2 shrink-0 ${
                category === cat
                  ? 'text-blue-600 border-blue-600 font-black'
                  : 'text-slate-500 border-transparent hover:text-slate-900 hover:border-slate-300'
              }`}
            >
              {cat}
            </Link>
          ))}
        </div>

        {/* Navigasi Musim (Di Bawah Navigasi Halaman, Latar Sama Persis) */}
        <SeasonSubNav
          seasons={seasons}
          selectedSeason={selectedSeason}
          basePath="/articles"
          searchParams={params}
        />

        {/* Articles Grid - Instagram-style 3-column Edge-to-Edge on Mobile (No Gap) */}
        {filteredArticles.length === 0 ? (
          <ScrollReveal>
            <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center space-y-3 shadow-sm">
              <Newspaper className="w-10 h-10 text-slate-400 mx-auto" />
              <p className="text-sm font-bold text-slate-500">
                Belum ada berita di Musim {selectedSeason}.
              </p>
            </div>
          </ScrollReveal>
        ) : (
          <div className="-mx-3 sm:mx-0 grid grid-cols-3 md:grid-cols-3 gap-0 sm:gap-6">
            {filteredArticles.map((article, idx) => (
              <ScrollReveal key={article.id} delay={(idx % 3) * 70} className="w-full">
                <Link
                  href={`/articles/${article.slug}`}
                  className="group relative aspect-[4/5] w-full rounded-none sm:rounded-2xl overflow-hidden border-0 sm:border sm:border-slate-200 sm:hover:border-blue-400 shadow-none sm:shadow-sm sm:hover:shadow-md transition-all flex flex-col justify-end bg-slate-900"
                >
                {/* Article Thumbnail Image */}
                <img
                  src={getMainThumbnail(article.thumbnail)}
                  alt={article.title}
                  className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                />

                {/* Black Gradient Overlay from Bottom - Compact & Smooth Easing */}
                <div className="absolute inset-x-0 bottom-0 h-[42%] sm:h-[38%] player-card-scrim pointer-events-none" />

                {/* Title & Date Inside the Image Box */}
                <div className="relative z-10 p-2 sm:p-4 space-y-0.5 sm:space-y-1">
                  <span className="text-[7px] sm:text-[10px] text-sky-300 font-bold block leading-none drop-shadow-xs">
                    {new Date(article.publishedAt).toLocaleDateString('id-ID', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </span>
                  <h3 className="text-[9px] sm:text-sm md:text-base font-black text-white group-hover:text-sky-300 transition-colors line-clamp-2 leading-tight drop-shadow-md">
                    {article.title}
                  </h3>
                </div>
                </Link>
              </ScrollReveal>
            ))}
          </div>
        )}

      </div>
  );
}
