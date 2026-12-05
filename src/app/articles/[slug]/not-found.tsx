import Link from 'next/link';
import { ArrowLeft, Newspaper } from 'lucide-react';

export default function ArticleNotFound() {
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
      <div className="glass-panel p-8 sm:p-12 rounded-3xl border border-slate-200 text-center space-y-5 shadow-sm">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600">
          <Newspaper className="w-7 h-7" />
        </div>
        <div className="space-y-2">
          <h1 className="text-xl sm:text-2xl font-black uppercase text-slate-900">
            Berita Tidak Ditemukan
          </h1>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Artikel yang Anda buka mungkin telah diperbarui tautannya, disembunyikan, atau dihapus.
          </p>
        </div>
        <Link
          href="/articles"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl blue-gradient-bg text-white font-extrabold uppercase text-xs tracking-wider shadow-md hover:opacity-95 transition-opacity"
        >
          <ArrowLeft className="w-4 h-4" />
          Kembali ke Semua Berita
        </Link>
      </div>
    </div>
  );
}
