import { BrandMark } from './BrandMark';
import type { StaffProfile } from '../contexts/AuthContext';
import { useState } from 'react';

interface ProfileIdentityCardProps {
  profile: StaffProfile;
  roleLabel: string;
}

export function ProfileIdentityCard({ profile, roleLabel }: ProfileIdentityCardProps) {
  const [downloadError, setDownloadError] = useState('');
  const initials = profile.displayName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || 'PT';

  async function downloadCard(format: 'png' | 'pdf') {
    setDownloadError('');
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 1000;
      canvas.height = 570;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas is unavailable in this browser.');

      const gradient = ctx.createLinearGradient(0, 0, 1000, 570);
      gradient.addColorStop(0, '#27372E');
      gradient.addColorStop(0.55, '#1B2420');
      gradient.addColorStop(1, '#111614');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 1000, 570);
      ctx.strokeStyle = '#B49A57';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, 998, 568);
      const flagGradient = ctx.createLinearGradient(0, 0, 0, 570);
      flagGradient.addColorStop(0, '#FF9933');
      flagGradient.addColorStop(0.5, '#F7F5EF');
      flagGradient.addColorStop(1, '#138808');
      ctx.fillStyle = flagGradient;
      ctx.fillRect(0, 0, 12, 570);

      ctx.fillStyle = '#26372D';
      ctx.fillRect(48, 42, 42, 42);
      ctx.strokeStyle = '#B49A57';
      ctx.lineWidth = 2;
      ctx.strokeRect(48, 42, 42, 42);
      ctx.fillStyle = '#E7EAE5';
      ctx.font = 'bold 30px Arial';
      ctx.fillText('P', 60, 72);
      ctx.fillStyle = '#E7EAE5';
      ctx.font = 'bold 34px Arial';
      ctx.fillText('ProTechT', 104, 74);

      ctx.fillStyle = '#FF9933'; ctx.fillRect(858, 42, 84, 18);
      ctx.fillStyle = '#F7F5EF'; ctx.fillRect(858, 60, 84, 18);
      ctx.fillStyle = '#138808'; ctx.fillRect(858, 78, 84, 18);
      ctx.strokeStyle = '#000080'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(900, 69, 8, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#D8C78D'; ctx.font = 'bold 12px Arial';
      ctx.textAlign = 'center'; ctx.fillText('I N D I A', 900, 115); ctx.textAlign = 'left';
      ctx.strokeStyle = 'rgba(216,199,141,0.35)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(48, 132); ctx.lineTo(950, 132); ctx.stroke();

      ctx.fillStyle = '#111614'; ctx.fillRect(48, 166, 152, 184);
      ctx.strokeStyle = '#D8C78D'; ctx.strokeRect(48, 166, 152, 184);
      if (profile.photoURL) {
        try {
          const photo = new Image();
          photo.crossOrigin = 'anonymous';
          photo.src = profile.photoURL;
          await new Promise<void>((resolve, reject) => {
            photo.onload = () => resolve();
            photo.onerror = () => reject(new Error('Profile photo could not be loaded.'));
          });
          const scale = Math.max(152 / photo.naturalWidth, 184 / photo.naturalHeight);
          const width = photo.naturalWidth * scale;
          const height = photo.naturalHeight * scale;
          ctx.save(); ctx.beginPath(); ctx.rect(49, 167, 150, 182); ctx.clip();
          ctx.drawImage(photo, 49 + (150 - width) / 2, 167 + (182 - height) / 2, width, height);
          ctx.restore();
        } catch {
          ctx.fillStyle = '#D8C78D'; ctx.font = 'bold 48px Arial';
          ctx.textAlign = 'center'; ctx.fillText(initials, 124, 270); ctx.textAlign = 'left';
        }
      } else {
        ctx.fillStyle = '#D8C78D'; ctx.font = 'bold 48px Arial';
        ctx.textAlign = 'center'; ctx.fillText(initials, 124, 270); ctx.textAlign = 'left';
      }

      ctx.fillStyle = '#D8C78D'; ctx.font = 'bold 14px Arial';
      ctx.fillText('PROTECHT PERSONNEL', 236, 190);
      ctx.fillStyle = '#F0F0E8'; ctx.font = 'bold 32px Arial';
      ctx.fillText(profile.displayName, 236, 238, 680);
      ctx.fillStyle = '#C3CBC4'; ctx.font = '20px Arial';
      ctx.fillText(profile.jobTitle || roleLabel, 236, 273, 680);
      ctx.fillStyle = '#8F9B92'; ctx.font = '16px Arial';
      ctx.fillText(profile.email, 236, 310, 680);

      ctx.strokeStyle = 'rgba(216,199,141,0.35)';
      ctx.beginPath(); ctx.moveTo(48, 380); ctx.lineTo(950, 380); ctx.stroke();
      ctx.fillStyle = '#8F9B92'; ctx.font = 'bold 12px Arial';
      ctx.fillText('PERSONNEL ID', 48, 412);
      ctx.fillStyle = '#E9E4D0'; ctx.font = '18px monospace';
      ctx.fillText(`PT-${profile.uid.slice(-8).toUpperCase()}`, 48, 442);
      ctx.textAlign = 'right'; ctx.fillStyle = '#D8C78D'; ctx.font = 'bold 14px Arial';
      ctx.fillText(roleLabel.toUpperCase(), 950, 412);
      ctx.fillStyle = '#7E8B81'; ctx.font = '12px Arial';
      ctx.fillText('INTERNAL PERSONNEL ID', 950, 438); ctx.textAlign = 'left';
      ctx.strokeStyle = 'rgba(216,199,141,0.2)';
      ctx.beginPath(); ctx.moveTo(48, 472); ctx.lineTo(950, 472); ctx.stroke();
      ctx.fillStyle = '#8F9B92'; ctx.font = 'bold 11px Arial';
      ctx.fillText('BLOOD GROUP', 48, 497); ctx.fillText('GENDER', 500, 497);
      ctx.fillStyle = '#E9E4D0'; ctx.font = '16px Arial';
      ctx.fillText(profile.bloodGroup || 'Not set', 48, 526);
      ctx.fillText(profile.gender?.replaceAll('_', ' ') || 'Not set', 500, 526);

      const safeName = profile.displayName.trim().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'personnel';
      let blob: Blob;
      if (format === 'png') {
        blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error('PNG export failed.')), 'image/png'));
      } else {
        const jpeg = canvas.toDataURL('image/jpeg', 0.94).split(',')[1];
        const binary = atob(jpeg);
        const jpegHex = Array.from(binary, (char) => char.charCodeAt(0).toString(16).padStart(2, '0')).join('') + '>';
        const pageCommands = 'q\n600 0 0 342 0 0 cm\n/Im0 Do\nQ\n';
        const pdf = [
          '%PDF-1.4\n',
          '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
          '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
          '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 342] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
          `4 0 obj\n<< /Type /XObject /Subtype /Image /Width 1000 /Height 570 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter [/ASCIIHexDecode /DCTDecode] /Length ${jpegHex.length} >>\nstream\n${jpegHex}\nendstream\nendobj\n`,
          `5 0 obj\n<< /Length ${pageCommands.length} >>\nstream\n${pageCommands}endstream\nendobj\n`,
        ];
        let offset = 0;
        const offsets: number[] = [];
        for (const part of pdf) {
          offsets.push(offset);
          offset += part.length;
        }
        const xrefOffset = offset;
        const xref = `xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map((value) => `${String(value).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
        blob = new Blob([...pdf, xref], { type: 'application/pdf' });
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `protechT-${safeName}-id-card.${format}`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      setDownloadError(error instanceof Error ? error.message : 'Could not download the ID card.');
    }
  }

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
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => void downloadCard('png')} className="px-3 py-2 text-xs font-medium text-[#E7EAE5] border border-[#3B5244] bg-[#26372D] hover:bg-[#31473A] transition-colors">Download PNG</button>
        <button type="button" onClick={() => void downloadCard('pdf')} className="px-3 py-2 text-xs font-medium text-[#E7EAE5] border border-[#3B5244] hover:bg-[#202725] transition-colors">Download PDF</button>
      </div>
      {downloadError && <p role="status" className="text-xs text-red-300">{downloadError}</p>}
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
