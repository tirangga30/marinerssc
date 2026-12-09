'use client';

import React from 'react';
import { MapPin } from 'lucide-react';

interface VenueLinkProps {
  venue?: string | null;
  mapsUrl?: string | null;
  insideLinkCard?: boolean;
  iconClassName?: string;
}

export default function VenueLink({
  venue,
  mapsUrl,
  insideLinkCard = false,
  iconClassName = 'w-3 h-3',
}: VenueLinkProps) {
  const label = (venue || '').trim() || '—';

  if (mapsUrl) {
    if (insideLinkCard) {
      return (
        <span
          role="link"
          tabIndex={0}
          title={`Buka lokasi ${label} di Google Maps`}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            window.open(mapsUrl, '_blank', 'noopener,noreferrer');
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              e.stopPropagation();
              window.open(mapsUrl, '_blank', 'noopener,noreferrer');
            }
          }}
          className="font-medium text-slate-500 hover:text-blue-600 flex items-center gap-1 max-w-[45%] sm:max-w-[60%] truncate justify-end cursor-pointer transition-colors underline-offset-2 hover:underline"
        >
          <MapPin className={`${iconClassName} text-blue-500 shrink-0`} />
          <span className="truncate">{label}</span>
        </span>
      );
    }

    return (
      <a
        href={mapsUrl}
        target="_blank"
        rel="noopener noreferrer"
        title={`Buka lokasi ${label} di Google Maps`}
        className="font-medium text-slate-500 hover:text-blue-600 flex items-center gap-1 max-w-[45%] sm:max-w-[60%] truncate justify-end cursor-pointer transition-colors underline-offset-2 hover:underline"
      >
        <MapPin className={`${iconClassName} text-blue-500 shrink-0`} />
        <span className="truncate">{label}</span>
      </a>
    );
  }

  return (
    <span className="font-medium text-slate-500 flex items-center gap-1 max-w-[45%] sm:max-w-[60%] truncate justify-end">
      <MapPin className={`${iconClassName} text-slate-400 shrink-0`} />
      <span className="truncate">{label}</span>
    </span>
  );
}
