import React from 'react';
import { ClipboardPaste } from 'lucide-react';
import { extractImageFromClipboardData } from '@/lib/clipboardImage';

interface PasteImageTargetProps {
  onImagePasted: (file: File) => void;
  onNoImage?: () => void;
  label?: string;
}

export function PasteImageTarget({
  onImagePasted,
  onNoImage,
  label = 'Eller tryck och håll inne här → välj Klistra in',
}: PasteImageTargetProps) {
  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const file = extractImageFromClipboardData(e.clipboardData);
    if (file) {
      onImagePasted(file);
    } else {
      onNoImage?.();
    }
  };

  const handleInput = (e: React.FormEvent<HTMLDivElement>) => {
    // Rensa eventuell råtext som klistrats in via iOS/Android
    if (e.currentTarget.textContent) {
      e.currentTarget.textContent = '';
    }
  };

  return (
    <div className="relative">
      <div
        role="textbox"
        tabIndex={0}
        aria-label={label}
        contentEditable
        suppressContentEditableWarning
        inputMode="none"
        onPaste={handlePaste}
        onInput={handleInput}
        className="min-h-[54px] w-full cursor-pointer rounded-2xl border-[1.5px] border-dashed border-[var(--line2)] bg-[var(--bg)] px-4 py-3 text-transparent caret-transparent transition-colors focus:border-[var(--acc)] focus:bg-[var(--acc-soft)]/30 focus:outline-none"
      />
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center gap-2 px-4 text-center text-[13px] font-medium text-[var(--muted)]">
        <ClipboardPaste size={15} className="shrink-0 text-[var(--acc-text)]" />
        <span>{label}</span>
      </div>
    </div>
  );
}
