import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { BrandMark } from '../components/BrandMark';

export function NotFoundPage() {
  useEffect(() => {
    document.title = 'Page Not Found · ProTechT';
  }, []);

  return (
    <main className="min-h-screen bg-[#111614] text-[#E7EAE5] flex flex-col">
      <header className="h-16 px-6 border-b border-[#2E3834] flex items-center">
        <div className="max-w-6xl mx-auto w-full">
          <Link to="/" aria-label="ProTechT Home">
            <BrandMark size="sm" />
          </Link>
        </div>
      </header>
      <div className="flex-1 flex items-center justify-center p-6">
        <section className="max-w-md w-full border border-[#2E3834] bg-[#202725] p-8 space-y-4">
          <p className="text-xs font-medium tracking-[0.12em] uppercase text-[#B49A57] tabular-nums">
            Error 404
          </p>
          <h1 className="font-display text-3xl font-bold text-[#E7EAE5]">Page not found</h1>
          <p className="text-sm text-[#AAB2AD] leading-relaxed">
            The requested route does not exist or is not published.
          </p>
          <Link
            to="/"
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#26372D] hover:bg-[#31473A] text-sm font-medium border border-[#3B5244]"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Return Home
          </Link>
        </section>
      </div>
    </main>
  );
}
