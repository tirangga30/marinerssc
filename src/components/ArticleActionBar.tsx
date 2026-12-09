'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Heart, Loader2, Share2 } from 'lucide-react';

interface ArticleActionBarProps {
  article: {
    slug: string;
    title: string;
    firstPhotoUrl: string;
  };
  initialLikes?: number;
  initialShares?: number;
}

function toSafeFilename(slug: string): string {
  const cleaned = slug
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${cleaned || 'artikel'}.jpg`;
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

export default function ArticleActionBar({
  article,
  initialLikes = 0,
  initialShares = 0,
}: ArticleActionBarProps) {
  const [liked, setLiked] = useState(false);
  const [likesCount, setLikesCount] = useState(initialLikes);
  const [sharesCount, setSharesCount] = useState(initialShares);
  const [likePending, setLikePending] = useState(false);
  const [shareStatus, setShareStatus] = useState<'idle' | 'sharing' | 'done'>('idle');

  const preparedFileRef = useRef<File | null>(null);
  const preparingPromiseRef = useRef<Promise<File | null> | null>(null);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const storageKey = `liked_article_${article.slug}`;

  useEffect(() => {
    try {
      setLiked(localStorage.getItem(storageKey) === '1');
    } catch {
      // ignore
    }

    fetch(`/api/articles/${encodeURIComponent(article.slug)}/interact`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data.likes === 'number') setLikesCount(data.likes);
        if (data && typeof data.shares === 'number') setSharesCount(data.shares);
      })
      .catch(() => {});
  }, [article.slug, storageKey]);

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

  useEffect(() => {
    prepareShareFile().catch(() => {});
    return () => {
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    };
  }, [prepareShareFile]);

  const recordShare = useCallback(() => {
    setSharesCount((prev) => prev + 1);
    fetch(`/api/articles/${encodeURIComponent(article.slug)}/interact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'share' }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data.shares === 'number') setSharesCount(data.shares);
      })
      .catch(() => {});
  }, [article.slug]);

  const markShareDone = useCallback(() => {
    recordShare();
    setShareStatus('done');
    if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    resetTimerRef.current = setTimeout(() => setShareStatus('idle'), 2000);
  }, [recordShare]);

  const handleToggleLike = async () => {
    if (likePending) return;
    const nextLiked = !liked;
    setLiked(nextLiked);
    setLikesCount((prev) => Math.max(0, prev + (nextLiked ? 1 : -1)));
    try {
      localStorage.setItem(storageKey, nextLiked ? '1' : '0');
    } catch {
      // ignore
    }

    setLikePending(true);
    try {
      const res = await fetch(`/api/articles/${encodeURIComponent(article.slug)}/interact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: nextLiked ? 'like' : 'unlike' }),
      });
      if (res.ok) {
        const data = await res.json();
        if (typeof data.likes === 'number') setLikesCount(data.likes);
      }
    } catch {
      // keep optimistic state
    } finally {
      setLikePending(false);
    }
  };

  const handleShare = async () => {
    if (shareStatus === 'sharing') return;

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
      setShareStatus('sharing');
      try {
        const file = await prepareShareFile();
        if (file && navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: article.title,
            text: shareText,
            files: [file],
          });
          markShareDone();
          return;
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          setShareStatus('idle');
          return;
        }
      }
    }

    copyTextFallback(shareText);

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: article.title,
          text: shareText,
        });
        markShareDone();
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          setShareStatus('idle');
          return;
        }
      }
    }

    window.open(
      `https://wa.me/?text=${encodeURIComponent(shareText)}`,
      '_blank',
      'noopener,noreferrer'
    );
    markShareDone();
  };

  return (
    <div className="flex items-center gap-5 pt-1">
      {/* Love / Like button di ujung kiri (tanpa box, dengan jumlah) */}
      <button
        type="button"
        onClick={handleToggleLike}
        aria-label={liked ? 'Batal sukai artikel' : 'Sukai artikel'}
        title={liked ? 'Batal sukai' : 'Sukai'}
        className="inline-flex items-center gap-1.5 text-slate-700 hover:text-rose-500 transition-colors cursor-pointer active:scale-90"
      >
        <Heart
          className={`w-6 h-6 transition-all ${
            liked ? 'fill-rose-500 text-rose-500 scale-110' : ''
          }`}
        />
        <span className="text-sm font-bold font-mono">{likesCount}</span>
      </button>

      {/* Share button tanpa tulisan & tanpa box, dengan jumlah */}
      <button
        type="button"
        onClick={handleShare}
        disabled={shareStatus === 'sharing'}
        aria-label="Bagikan artikel"
        title="Bagikan"
        className="inline-flex items-center gap-1.5 text-slate-700 hover:text-blue-600 transition-colors cursor-pointer active:scale-90 disabled:opacity-60"
      >
        {shareStatus === 'sharing' ? (
          <Loader2 className="w-5 h-5 animate-spin" />
        ) : shareStatus === 'done' ? (
          <Check className="w-5 h-5 text-emerald-500" />
        ) : (
          <Share2 className="w-5 h-5" />
        )}
        <span className="text-sm font-bold font-mono">{sharesCount}</span>
      </button>
    </div>
  );
}
