'use client';

import React, { useEffect, useRef, useState } from 'react';

type RevealTag = 'div' | 'section' | 'article' | 'li' | 'span';

interface ScrollRevealProps {
  children: React.ReactNode;
  className?: string;
  /** Delay before starting animation in ms (useful for card grids) */
  delay?: number;
  /** Transition duration in ms */
  duration?: number;
  /** Initial vertical offset in px before revealing */
  distance?: number;
  /** IntersectionObserver threshold (0 to 1) */
  threshold?: number;
  /** HTML element tag to render */
  as?: RevealTag;
}

export default function ScrollReveal({
  children,
  className = '',
  delay = 0,
  duration = 600,
  distance = 24,
  threshold = 0.02,
  as = 'div',
}: ScrollRevealProps) {
  const ref = useRef<HTMLElement | null>(null);
  const [phase, setPhase] = useState<'hidden' | 'visible' | 'settled'>('hidden');

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setPhase('settled');
      return;
    }

    if (typeof IntersectionObserver === 'undefined') {
      setPhase('settled');
      return;
    }

    let rafId1 = 0;
    let rafId2 = 0;
    let revealed = false;

    const triggerReveal = () => {
      if (revealed) return;
      revealed = true;
      observer.disconnect();
      window.removeEventListener('scroll', onScrollCheck);
      // Double rAF guarantees the browser paints the initial hidden state before transitioning
      rafId1 = window.requestAnimationFrame(() => {
        rafId2 = window.requestAnimationFrame(() => {
          setPhase('visible');
        });
      });
    };

    const isAtPageBottom = () =>
      window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;

    const checkInView = () => {
      const rect = el.getBoundingClientRect();
      if (rect.top <= window.innerHeight - 12 || (rect.top <= window.innerHeight && isAtPageBottom())) {
        triggerReveal();
        return true;
      }
      return false;
    };

    const onScrollCheck = () => {
      checkInView();
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (
            entry.isIntersecting ||
            entry.boundingClientRect.top <= window.innerHeight - 12 ||
            (entry.boundingClientRect.top <= window.innerHeight && isAtPageBottom())
          ) {
            triggerReveal();
            break;
          }
        }
      },
      {
        threshold,
        rootMargin: '0px 0px -12px 0px',
      }
    );

    observer.observe(el);
    window.addEventListener('scroll', onScrollCheck, { passive: true });

    // Catch Back navigation / async scroll restoration immediately after mount
    const restoreTimer = window.setTimeout(() => {
      if (!revealed) checkInView();
    }, 120);

    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', onScrollCheck);
      window.clearTimeout(restoreTimer);
      if (rafId1) window.cancelAnimationFrame(rafId1);
      if (rafId2) window.cancelAnimationFrame(rafId2);
    };
  }, [threshold]);

  useEffect(() => {
    if (phase !== 'visible') return;
    const settleTimer = window.setTimeout(() => {
      setPhase('settled');
    }, duration + delay + 80);
    return () => window.clearTimeout(settleTimer);
  }, [phase, duration, delay]);

  const handleTransitionEnd = (e: React.TransitionEvent<HTMLElement>) => {
    if (e.target === ref.current && e.propertyName === 'transform' && phase === 'visible') {
      setPhase('settled');
    }
  };

  const stateClass =
    phase === 'settled'
      ? 'scroll-reveal-settled'
      : phase === 'visible'
      ? 'scroll-reveal scroll-reveal-visible'
      : 'scroll-reveal';

  const style: React.CSSProperties =
    phase === 'settled'
      ? {}
      : ({
          '--reveal-distance': `${distance}px`,
          '--reveal-duration': `${duration}ms`,
          transitionDelay: phase === 'visible' && delay > 0 ? `${delay}ms` : undefined,
        } as React.CSSProperties);

  const Tag = as as React.ElementType;

  return (
    <Tag
      ref={ref}
      onTransitionEnd={handleTransitionEnd}
      className={`${stateClass}${className ? ` ${className}` : ''}`}
      style={style}
    >
      {children}
    </Tag>
  );
}
