import { BrandMark } from './BrandMark';
import type { StaffProfile } from '../contexts/AuthContext';

interface ProfileIdentityCardProps {
  profile: StaffProfile;
  roleLabel: string;
}

export function ProfileIdentityCard({ profile, roleLabel }: ProfileIdentityCardProps) {
  const initials = profile.displayName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || 'PT';

  return (
    <div className="space-y-3">
      <article className="relative isolate overflow-hidden w-full max-w-[440px] min-h-[250px] border border-[#B49A57]/70 bg-gradient-to-br from-[#27372E] via-[#1B2420] to-[#111614] shadow-[0_18px_50px_rgba(0,0,0,0.35)]">
        <div className="absolute inset-0 opacity-[0.08]" aria-hidden="true" style={{ backgroundImage: 'linear-gradient(135deg, transparent 48%, #D6C68F 49%, transparent 50%), linear-gradient(45deg, transparent 48%, #D6C68F 49%, transparent 50%)', backgroundSize: '30px 30px' }} />
        <div className="absolute left-0 top-0 bottom-0 w-1.5 bg-gradient-to-b from-[#FF9933] via-[#F7F5EF] to-[#138808]" aria-hidden="true" />
        <div className="relative p-5 pl-7 sm:p-6 sm:pl-8">
          <header className="flex items-center justify-between gap-4 border-b border-[#D8C78D]/30 pb-3">
            <div className="scale-[0.72] origin-left -ml-1"><BrandMark size="sm" /></div>
            <div className="flex flex-col items-end gap-1.5">
              <IndianFlagInsignia />
              <span className="text-[8px] tracking-[0.18em] text-[#D8C78D]">INDIA</span>
            </div>
          </header>

          <div className="flex items-center gap-4 py-4">
            <div className="shrink-0 w-[76px] h-[92px] overflow-hidden border border-[#D8C78D]/70 bg-[#111614] flex items-center justify-center">
              {profile.photoURL ? (
                <img src={profile.photoURL} alt={`${profile.displayName} profile`} className="w-full h-full object-cover" />
              ) : (
                <span className="font-display text-2xl font-bold tracking-wider text-[#D8C78D]">{initials}</span>
              )}
            </div>
            <div className="min-w-0">
              <p className="text-[9px] uppercase tracking-[0.2em] text-[#D8C78D]">ProTechT Personnel</p>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-[#F0F0E8] leading-tight mt-1 break-words">{profile.displayName}</h2>
              <p className="text-xs text-[#C3CBC4] mt-1">{profile.jobTitle || roleLabel}</p>
              <p className="text-[10px] text-[#8F9B92] mt-2 truncate">{profile.email}</p>
            </div>
          </div>

          <footer className="flex items-end justify-between gap-3 border-t border-[#D8C78D]/30 pt-3">
            <div>
              <p className="text-[8px] uppercase tracking-[0.2em] text-[#8F9B92]">Personnel ID</p>
              <p className="font-mono text-xs tracking-[0.14em] text-[#E9E4D0] mt-1">PT-{profile.uid.slice(-8).toUpperCase()}</p>
            </div>
            <div className="text-right">
              <p className="text-[9px] uppercase tracking-[0.16em] text-[#D8C78D]">{roleLabel}</p>
              <p className="text-[8px] text-[#7E8B81] mt-1">INTERNAL PERSONNEL ID</p>
            </div>
          </footer>
          <div className="mt-3 grid grid-cols-2 gap-3 border-t border-[#D8C78D]/15 pt-2">
            <div><p className="text-[7px] uppercase tracking-[0.16em] text-[#8F9B92]">Blood group</p><p className="text-[10px] text-[#E9E4D0] mt-0.5">{profile.bloodGroup || 'Not set'}</p></div>
            <div><p className="text-[7px] uppercase tracking-[0.16em] text-[#8F9B92]">Gender</p><p className="text-[10px] text-[#E9E4D0] mt-0.5">{profile.gender?.replaceAll('_', ' ') || 'Not set'}</p></div>
          </div>
        </div>
      </article>

    </div>
  );
}

function IndianFlagInsignia() {
  return (
    <svg viewBox="0 0 60 40" role="img" aria-label="Indian flag" className="w-[54px] h-[36px] border border-white/20 shadow-sm">
      <rect width="60" height="13.34" fill="#FF9933" />
      <rect y="13.34" width="60" height="13.32" fill="#F7F5EF" />
      <rect y="26.66" width="60" height="13.34" fill="#138808" />
      <circle cx="30" cy="20" r="5.1" fill="none" stroke="#000080" strokeWidth="1.1" />
      <circle cx="30" cy="20" r="0.8" fill="#000080" />
      <path d="M30 15v10M25 20h10M26.5 16.5l7 7M33.5 16.5l-7 7" stroke="#000080" strokeWidth="0.65" />
    </svg>
  );
}
