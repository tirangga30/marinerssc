'use client';

import React, { useRef, useState } from 'react';
import { Image as ImageIcon } from 'lucide-react';

interface ArticleSliderProps {
  images: string[];
  altTitle?: string;
}

export default function ArticleSlider({ images, altTitle = 'Foto Berita' }: ArticleSliderProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const isPointerDown = useRef(false);
  const pointerStartX = useRef(0);
  const scrollStartLeft = useRef(0);

  const cleanImages = Array.isArray(images) && images.length > 0 ? images.filter(Boolean) : [];

  if (cleanImages.length === 0) {
    return (
      <div className="relative aspect-[4/5] w-full bg-slate-900 flex items-center justify-center text-slate-500">
        <ImageIcon className="w-12 h-12" />
      </div>
    );
  }

  const handleScroll = () => {
    const el = trackRef.current;
    if (!el || !el.clientWidth) return;
    const idx = Math.round(el.scrollLeft / el.clientWidth);
    const clamped = Math.max(0, Math.min(cleanImages.length - 1, idx));
    if (clamped !== currentIndex) {
      setCurrentIndex(clamped);
    }
  };

  const scrollToSlide = (idx: number) => {
    const el = trackRef.current;
    if (!el) return;
    el.scrollTo({ left: idx * el.clientWidth, behavior: 'smooth' });
    setCurrentIndex(idx);
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    const el = trackRef.current;
    if (!el || cleanImages.length <= 1) return;
    isPointerDown.current = true;
    pointerStartX.current = e.clientX;
    scrollStartLeft.current = el.scrollLeft;
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    const el = trackRef.current;
    if (!isPointerDown.current || !el) return;
    const dx = e.clientX - pointerStartX.current;
    el.scrollLeft = scrollStartLeft.current - dx;
  };

  const handleMouseUpOrLeave = () => {
    isPointerDown.current = false;
  };

  return (
    <div className="relative w-full select-none">
      {/* Native Touch & Mouse Swipeable Horizontal Track (Edge-to-Edge, No Side Arrows) */}
      <div
        ref={trackRef}
        onScroll={handleScroll}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUpOrLeave}
        onMouseLeave={handleMouseUpOrLeave}
        className={`w-full aspect-[4/5] flex overflow-x-auto snap-x snap-mandatory no-scrollbar bg-slate-950 ${
          cleanImages.length > 1 ? 'cursor-grab active:cursor-grabbing' : ''
        }`}
      >
        {cleanImages.map((src, idx) => (
          <div key={idx} className="w-full h-full shrink-0 snap-center relative bg-slate-950">
            <img
              src={src}
              alt={`${altTitle} - ${idx + 1}`}
              draggable={false}
              className="w-full h-full object-cover select-none"
            />
          </div>
        ))}
      </div>

      {/* Counter Badge (Top-Right, IG style: 1/3) */}
      {cleanImages.length > 1 && (
        <div className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-slate-950/75 backdrop-blur-md text-white font-mono text-[11px] font-bold z-20 pointer-events-none">
          {currentIndex + 1}/{cleanImages.length}
        </div>
      )}

      {/* Bottom Dot Indicators (IG style) */}
      {cleanImages.length > 1 && (
        <div className="flex items-center justify-center gap-1.5 pt-2.5">
          {cleanImages.map((_, idx) => (
            <button
              key={idx}
              type="button"
              aria-label={`Foto ${idx + 1}`}
              onClick={() => scrollToSlide(idx)}
              className={`h-1.5 rounded-full transition-all cursor-pointer ${
                currentIndex === idx ? 'w-4 bg-blue-500' : 'w-1.5 bg-slate-400/50 hover:bg-slate-400'
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
