interface BrandMarkProps {
  size?: 'sm' | 'lg';
  showWordmark?: boolean;
}

export function BrandMark({ size = 'lg', showWordmark = true }: BrandMarkProps) {
  const isLarge = size === 'lg';

  return (
    <div className="inline-flex items-center gap-3.5">
      <div
        className={`flex items-center justify-center bg-[var(--acc)] text-[#FBEFE6] select-none ${
          isLarge ? 'h-[68px] w-[68px] rounded-[20px]' : 'h-12 w-12 rounded-[14px]'
        }`}
        style={{ boxShadow: '0 10px 24px rgba(180, 71, 42, 0.28)' }}
        aria-hidden="true"
      >
        <span
          className={`font-serif-editorial italic font-medium tracking-[-0.04em] ${
            isLarge ? 'text-[30px]' : 'text-[22px]'
          }`}
        >
          BR
        </span>
      </div>

      {showWordmark && (
        <span
          className={`font-brand font-extrabold tracking-[-0.04em] text-[var(--ink)] ${
            isLarge ? 'text-[32px] leading-none' : 'text-[22px] leading-none'
          }`}
        >
          Baards recept
        </span>
      )}
    </div>
  );
}
