import { ShieldAlert, LogOut, ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import { BrandMark } from './BrandMark';

interface AccessDeniedViewProps {
  title: string;
  description: string;
  actionLabel?: string;
  actionTo?: string;
  onSignOut?: () => void;
}

export function AccessDeniedView({
  title,
  description,
  actionLabel = 'Return Home',
  actionTo = '/',
  onSignOut,
}: AccessDeniedViewProps) {
  return (
    <main className="min-h-screen bg-[#111614] text-[#E7EAE5] flex flex-col">
      <header className="border-b border-[#2E3834] px-6 py-4">
        <div className="max-w-5xl mx-auto flex items-center justify-between">
          <Link to="/" aria-label="ProTechT Home">
            <BrandMark size="sm" />
          </Link>
        </div>
      </header>

      <div className="flex-1 flex items-center justify-center p-6">
        <section
          aria-labelledby="access-denied-heading"
          className="w-full max-w-lg bg-[#202725] border border-[#2E3834] p-8"
        >
          <div className="flex items-center gap-3 text-[#B49A57] mb-4">
            <ShieldAlert className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span className="text-xs font-medium tracking-wide">
              Access Restricted
            </span>
          </div>
          <h1
            id="access-denied-heading"
            className="font-display text-3xl font-bold tracking-tight text-[#E7EAE5] mb-3"
          >
            {title}
          </h1>
          <p className="text-sm text-[#AAB2AD] leading-relaxed mb-7">
            {description}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              to={actionTo}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#26372D] hover:bg-[#31473A] text-[#E7EAE5] text-sm font-medium border border-[#3B5244] transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              {actionLabel}
            </Link>
            {onSignOut && (
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-transparent hover:bg-[#2A3330] text-[#E7EAE5] text-sm font-medium border border-[#2E3834] transition-colors whitespace-nowrap cursor-pointer"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                Sign Out
              </button>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
