interface BrandMarkProps {
  size?: 'sm' | 'lg';
  showWordmark?: boolean;
}

export function BrandMark({ size = 'lg', showWordmark = true }: BrandMarkProps) {
  const isLarge = size === 'lg';

  return (
    <div className="inline-flex items-center gap-3.5">
      <div
        className={`flex shrink-0 items-center justify-center overflow-hidden border border-[var(--line)] bg-[#F8F4E9] select-none ${
          isLarge ? 'h-[72px] w-[72px] rounded-[20px]' : 'h-11 w-11 rounded-[14px]'
        }`}
        style={{ boxShadow: '0 8px 20px rgba(42, 33, 27, 0.12)' }}
      >
        <img
          src={`${import.meta.env.BASE_URL}logo.png`}
          alt="Baards recept"
          className="h-full w-full object-contain"
        />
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
