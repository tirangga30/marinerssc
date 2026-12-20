'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export interface AdjacentMatchInfo {
  id: string;
  opponentName: string;
  stage?: string | null;
}

interface MatchSwipeNavigatorProps {
  prevMatch?: AdjacentMatchInfo | null;
  nextMatch?: AdjacentMatchInfo | null;
  children: React.ReactNode;
}

function isInsideHorizontallyScrollable(target: EventTarget | null): boolean {
  let el = target as HTMLElement | null;
  while (el && el !== document.body) {
    const tag = el.tagName?.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || el.dataset?.noSwipe === 'true') {
      return true;
    }
    const style = window.getComputedStyle(el);
    const overflowX = style.overflowX;
    if ((overflowX === 'auto' || overflowX === 'scroll') && el.scrollWidth > el.clientWidth + 4) {
      return true;
    }
    el = el.parentElement;
  }
  return false;
}

export default function MatchSwipeNavigator({
  prevMatch,
  nextMatch,
  children,
}: MatchSwipeNavigatorProps) {
  const router = useRouter();
  const [dragOffset, setDragOffset] = useState(0);
  const [isNavigating, setIsNavigating] = useState(false);

  const touchRef = useRef<{
    active: boolean;
    locked: 'none' | 'horizontal' | 'vertical';
    startX: number;
    startY: number;
    startTime: number;
    lastDx: number;
  }>({
    active: false,
    locked: 'none',
    startX: 0,
    startY: 0,
    startTime: 0,
    lastDx: 0,
  });

  // Prefetch adjacent match pages for instant swipe transitions
  useEffect(() => {
    if (prevMatch?.id) router.prefetch(`/matches/${prevMatch.id}`);
    if (nextMatch?.id) router.prefetch(`/matches/${nextMatch.id}`);
  }, [prevMatch?.id, nextMatch?.id, router]);

  // Desktop keyboard navigation (ArrowLeft / ArrowRight)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }
      if (e.key === 'ArrowLeft' && prevMatch?.id) {
        router.push(`/matches/${prevMatch.id}`);
      } else if (e.key === 'ArrowRight' && nextMatch?.id) {
        router.push(`/matches/${nextMatch.id}`);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [prevMatch?.id, nextMatch?.id, router]);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (isNavigating || e.touches.length !== 1) return;
    if (isInsideHorizontallyScrollable(e.target)) return;

    const touch = e.touches[0];
    touchRef.current = {
      active: true,
      locked: 'none',
      startX: touch.clientX,
      startY: touch.clientY,
      startTime: Date.now(),
      lastDx: 0,
    };
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    const st = touchRef.current;
    if (!st.active || e.touches.length !== 1) return;

    const touch = e.touches[0];
    const dx = touch.clientX - st.startX;
    const dy = touch.clientY - st.startY;

    if (st.locked === 'none') {
      if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return;
      // Require clearly horizontal intent so normal vertical scrolling never misfires
      if (Math.abs(dx) > Math.abs(dy) * 1.4) {
        st.locked = 'horizontal';
      } else {
        st.locked = 'vertical';
        st.active = false;
        setDragOffset(0);
        return;
      }
    }

    if (st.locked === 'horizontal') {
      // Swipe right -> prevMatch (older), Swipe left -> nextMatch (newer)
      if (dx > 0 && prevMatch) {
        st.lastDx = dx;
        setDragOffset(Math.min(dx, 130));
      } else if (dx < 0 && nextMatch) {
        st.lastDx = dx;
        setDragOffset(Math.max(dx, -130));
      } else {
        st.lastDx = 0;
        setDragOffset(0);
      }
    }
  };

  const handleTouchEnd = () => {
    const st = touchRef.current;
    if (!st.active) {
      setDragOffset(0);
      return;
    }

    const elapsed = Date.now() - st.startTime;
    const dx = st.lastDx;
    st.active = false;
    st.locked = 'none';
    st.lastDx = 0;

    const threshold = elapsed < 280 ? 48 : 75;

    if (dx >= threshold && prevMatch?.id) {
      setIsNavigating(true);
      setDragOffset(0);
      router.push(`/matches/${prevMatch.id}`);
      return;
    }

    if (dx <= -threshold && nextMatch?.id) {
      setIsNavigating(true);
      setDragOffset(0);
      router.push(`/matches/${nextMatch.id}`);
      return;
    }

    setDragOffset(0);
  };

  const isSwipingRight = dragOffset > 18 && Boolean(prevMatch);
  const isSwipingLeft = dragOffset < -18 && Boolean(nextMatch);
  const readyToNavigate = Math.abs(dragOffset) >= 75;

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      className="relative overflow-x-clip"
    >
      {/* Left Edge Indicator (Swipe Right -> Previous Match) */}
      {isSwipingRight && prevMatch && (
        <div
          className={`fixed left-2.5 top-1/2 -translate-y-1/2 z-50 pointer-events-none flex items-center gap-1.5 px-3 py-2 rounded-full shadow-lg backdrop-blur-md transition-colors ${
            readyToNavigate
              ? 'bg-blue-600/90 text-white'
              : 'bg-slate-900/75 text-white/90'
          }`}
        >
          <ChevronLeft className="w-4 h-4 shrink-0" />
          <div className="max-w-[140px] leading-tight">
            {prevMatch.stage && (
              <span className="block text-[8px] font-bold uppercase tracking-wider opacity-80 truncate">
                {prevMatch.stage}
              </span>
            )}
            <span className="block text-[10px] font-black uppercase truncate">
              vs {prevMatch.opponentName}
            </span>
          </div>
        </div>
      )}

      {/* Right Edge Indicator (Swipe Left -> Next Match) */}
      {isSwipingLeft && nextMatch && (
        <div
          className={`fixed right-2.5 top-1/2 -translate-y-1/2 z-50 pointer-events-none flex items-center gap-1.5 px-3 py-2 rounded-full shadow-lg backdrop-blur-md transition-colors ${
            readyToNavigate
              ? 'bg-blue-600/90 text-white'
              : 'bg-slate-900/75 text-white/90'
          }`}
        >
          <div className="max-w-[140px] text-right leading-tight">
            {nextMatch.stage && (
              <span className="block text-[8px] font-bold uppercase tracking-wider opacity-80 truncate">
                {nextMatch.stage}
              </span>
            )}
            <span className="block text-[10px] font-black uppercase truncate">
              vs {nextMatch.opponentName}
            </span>
          </div>
          <ChevronRight className="w-4 h-4 shrink-0" />
        </div>
      )}

      <div
        style={{
          transform: dragOffset !== 0 ? `translateX(${dragOffset * 0.22}px)` : undefined,
          transition: dragOffset === 0 ? 'transform 180ms ease-out' : 'none',
        }}
      >
        {children}
      </div>
    </div>
  );
}
