'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

interface CompetitionLinkProps {
  name: string;
  slug?: string | null;
  season?: string | number | null;
  insideLinkCard?: boolean;
  className?: string;
}

function slugifyName(name: string): string {
  return (name || 'friendly')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '') || 'friendly';
}

export default function CompetitionLink({
  name,
  slug,
  season,
  insideLinkCard = false,
  className = '',
}: CompetitionLinkProps) {
  const router = useRouter();
  const displayName = (name || 'FRIENDLY').toUpperCase();
  const cleanSlug = (slug || '').trim() || slugifyName(displayName);
  const seasonYear = season
    ? String(season).match(/\d{4}/)?.[0] || String(season).trim()
    : '';

  const href =
    slug && slug.trim()
      ? `/competitions/${encodeURIComponent(cleanSlug)}`
      : `/competitions/${encodeURIComponent(cleanSlug)}${
          seasonYear ? `?season=${encodeURIComponent(seasonYear)}` : ''
        }`;

  if (insideLinkCard) {
    return (
      <span
        role="link"
        tabIndex={0}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          router.push(href);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            router.push(href);
          }
        }}
        title={`Buka halaman kompetisi ${displayName}`}
        className={`hover:text-blue-600 hover:underline decoration-blue-400/70 underline-offset-2 transition-colors cursor-pointer ${className}`}
      >
        {displayName}
      </span>
    );
  }

  return (
    <Link
      href={href}
      title={`Buka halaman kompetisi ${displayName}`}
      className={`hover:text-blue-600 hover:underline decoration-blue-400/70 underline-offset-2 transition-colors ${className}`}
    >
      {displayName}
    </Link>
  );
}
