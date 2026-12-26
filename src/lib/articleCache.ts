import { revalidatePath, revalidateTag } from 'next/cache';

/**
 * Immediately invalidates article caches across home, articles index, detail routes, and sitemap.
 */
export function revalidateArticleCaches(slugs: Array<string | null | undefined> = []) {
  revalidateTag('articles', { expire: 0 });
  revalidatePath('/');
  revalidatePath('/articles');
  revalidatePath('/articles/[slug]', 'page');
  revalidatePath('/sitemap.xml');

  for (const slug of slugs) {
    if (slug) {
      revalidatePath(`/articles/${slug}`);
    }
  }
}

/**
 * Immediately invalidates match, player, and statistics caches after lineup, attendance, or match edits.
 */
export function revalidateMatchAndStatsCaches(matchId?: string) {
  revalidateTag('stats', { expire: 0 });
  revalidateTag('matches', { expire: 0 });
  revalidateTag('players', { expire: 0 });
  revalidatePath('/');
  revalidatePath('/matches');
  if (matchId) {
    revalidatePath(`/matches/${matchId}`);
  }
  revalidatePath('/players');
  revalidatePath('/players/[slug]', 'page');
  revalidatePath('/competitions/[slug]', 'page');
  revalidatePath('/stats');
}
