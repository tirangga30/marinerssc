'use client';

import React from 'react';

export default function Loading() {
  return (
    <div
      className="app-loading-overlay fixed inset-0 z-9999 flex items-center justify-center backdrop-blur-md"
      role="status"
      aria-label="Memuat halaman"
    >
      <div className="flex items-center gap-2.5">
        <span
          className="app-loading-dot w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full"
          style={{ animationDelay: '0ms' }}
        />
        <span
          className="app-loading-dot w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full"
          style={{ animationDelay: '160ms' }}
        />
        <span
          className="app-loading-dot w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full"
          style={{ animationDelay: '320ms' }}
        />
      </div>
    </div>
  );
}
