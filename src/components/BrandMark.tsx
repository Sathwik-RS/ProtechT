interface BrandMarkProps {
  tone?: 'dark' | 'light';
  size?: 'sm' | 'md' | 'lg';
}

export function BrandMark({ tone = 'dark', size = 'md' }: BrandMarkProps) {
  const textColor = tone === 'dark' ? 'text-[#E7EAE5]' : 'text-[#202725]';
  const strokeColor = tone === 'dark' ? '#B49A57' : '#26372D';
  const innerFill = tone === 'dark' ? '#26372D' : '#26372D';

  const dimensions =
    size === 'sm' ? 'w-6 h-6' : size === 'lg' ? 'w-9 h-9' : 'w-7 h-7';
  const textSize =
    size === 'sm' ? 'text-xl' : size === 'lg' ? 'text-3xl' : 'text-2xl';

  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none">
      <svg
        viewBox="0 0 32 32"
        className={dimensions}
        fill="none"
        aria-hidden="true"
      >
        <rect
          x="2"
          y="2"
          width="28"
          height="28"
          stroke={strokeColor}
          strokeWidth="1.75"
        />
        <rect x="8" y="8" width="16" height="16" fill={innerFill} />
        <path
          d="M12 21V11H17.2C18.9 11 20 12 20 13.7C20 15.4 18.9 16.4 17.2 16.4H14.2"
          stroke="#E7EAE5"
          strokeWidth="1.9"
          strokeLinecap="square"
        />
      </svg>
      <span
        className={`font-display font-bold tracking-[0.06em] leading-none ${textSize} ${textColor}`}
      >
        ProTechT
      </span>
    </span>
  );
}
