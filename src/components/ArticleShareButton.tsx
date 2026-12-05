'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Loader2, Share2 } from 'lucide-react';

interface ArticleShareButtonProps {
  article: {
    slug: string;
    title: string;
    firstPhotoUrl: string;
  };
}

function toSafeFilename(slug: string): string {
  const cleaned = slug
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${cleaned || 'artikel-mars-fc'}.jpg`;
}

async function convertUrlToJpegBlobViaCanvas(url: string): Promise<Blob | null> {
  if (!url) return null;

  return new Promise((resolve) => {
    const img = new Image();
    if (url.startsWith('http://') || url.startsWith('https://')) {
      img.crossOrigin = 'anonymous';
    }

    img.onload = () => {
      try {
        const maxDim = 1200;
        let width = img.naturalWidth || 1200;
        let height = img.naturalHeight || 900;

        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }

        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        canvas.toBlob((blob) => resolve(blob), 'image/jpeg', 0.9);
      } catch {
        resolve(null);
      }
    };

    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function copyTextFallback(text: string): void {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).catch(() => {});
    return;
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    document.execCommand('copy');
    document.body.removeChild(textarea);
  } catch {
    // Ignore clipboard failure
  }
}

export default function ArticleShareButton({ article }: ArticleShareButtonProps) {
  const [status, setStatus] = useState<'idle' | 'sharing' | 'done'>('idle');
  const preparedFileRef = useRef<File | null>(null);
  const preparingPromiseRef = useRef<Promise<File | null> | null>(null);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const prepareShareFile = useCallback((): Promise<File | null> => {
    if (preparedFileRef.current) {
      return Promise.resolve(preparedFileRef.current);
    }
    if (preparingPromiseRef.current) {
      return preparingPromiseRef.current;
    }

    const promise = (async () => {
      const filename = toSafeFilename(article.slug);

      try {
        const res = await fetch(
          `/api/articles/${encodeURIComponent(article.slug)}/share-image`,
          { cache: 'force-cache' }
        );
        if (res.ok) {
          const blob = await res.blob();
          if (blob.size > 0) {
            const file = new File([blob], filename, { type: 'image/jpeg' });
            preparedFileRef.current = file;
            return file;
          }
        }
      } catch {
        // Fallback to client canvas conversion
      }

      const canvasBlob = await convertUrlToJpegBlobViaCanvas(article.firstPhotoUrl);
      if (canvasBlob && canvasBlob.size > 0) {
        const file = new File([canvasBlob], filename, { type: 'image/jpeg' });
        preparedFileRef.current = file;
        return file;
      }

      return null;
    })();

    preparingPromiseRef.current = promise.finally(() => {
      preparingPromiseRef.current = null;
    });

    return preparingPromiseRef.current;
  }, [article.firstPhotoUrl, article.slug]);

  // Preload first article photo as JPEG so click triggers Web Share without losing gesture token
  useEffect(() => {
    prepareShareFile().catch(() => {});

    return () => {
      if (resetTimerRef.current) {
        clearTimeout(resetTimerRef.current);
      }
    };
  }, [prepareShareFile]);

  const markDone = useCallback(() => {
    setStatus('done');
    if (resetTimerRef.current) {
      clearTimeout(resetTimerRef.current);
    }
    resetTimerRef.current = setTimeout(() => setStatus('idle'), 2500);
  }, []);

  const handleShare = async () => {
    if (status === 'sharing') return;

    const shareUrl = `${window.location.origin}/articles/${encodeURIComponent(article.slug)}`;
    const shareText = `*${article.title}*\n\nBaca selengkapnya:\n${shareUrl}`;

    const canShareFiles =
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({
        files: [new File([''], 'share.jpg', { type: 'image/jpeg' })],
      });

    if (canShareFiles) {
      setStatus('sharing');
      try {
        const file = await prepareShareFile();

        if (file && navigator.canShare({ files: [file] })) {
          // Put full caption + URL inside `text` and omit `url` so WhatsApp doesn't duplicate the link
          await navigator.share({
            title: article.title,
            text: shareText,
            files: [file],
          });
          markDone();
          return;
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          setStatus('idle');
          return;
        }
        // Fall through to WhatsApp URL / copy fallback if file share is rejected
      }
    }

    // Desktop / non-file-share fallback: copy caption and open WhatsApp synchronously
    copyTextFallback(shareText);

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: article.title,
          text: shareText,
        });
        markDone();
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          setStatus('idle');
          return;
        }
      }
    }

    window.open(
      `https://wa.me/?text=${encodeURIComponent(shareText)}`,
      '_blank',
      'noopener,noreferrer'
    );
    markDone();
  };

  return (
    <button
      type="button"
      onClick={handleShare}
      disabled={status === 'sharing'}
      title="Bagikan Artikel ke WhatsApp"
      aria-label="Bagikan Artikel ke WhatsApp"
      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-sky-400/30 bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 hover:text-sky-100 text-xs font-bold uppercase tracking-wider transition-all cursor-pointer disabled:opacity-60"
    >
      {status === 'sharing' ? (
        <>
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Menyiapkan...</span>
        </>
      ) : status === 'done' ? (
        <>
          <Check className="w-4 h-4 text-emerald-400" />
          <span className="text-emerald-300">Dibagikan!</span>
        </>
      ) : (
        <>
          <Share2 className="w-4 h-4" />
          <span>Bagikan</span>
        </>
      )}
    </button>
  );
}
