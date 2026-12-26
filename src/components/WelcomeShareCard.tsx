import { useState } from 'react';
import { Check, Copy, Mail, Share2, X } from 'lucide-react';
import {
  copyTextToClipboard,
  shareWelcomeMessage,
  type WelcomeMessage,
} from '@/lib/welcomeShare';

interface WelcomeShareCardProps {
  title: string;
  subtitle?: string;
  message: WelcomeMessage;
  shareUrl?: string;
  copyLinkUrl?: string;
  onDismiss?: () => void;
}

export function WelcomeShareCard({
  title,
  subtitle,
  message,
  shareUrl,
  copyLinkUrl,
  onDismiss,
}: WelcomeShareCardProps) {
  const [linkCopied, setLinkCopied] = useState(false);
  const [textCopied, setTextCopied] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  const flashFlag = (setter: (v: boolean) => void) => {
    setter(true);
    setTimeout(() => setter(false), 2200);
  };

  const handleCopyLink = async () => {
    if (!copyLinkUrl) return;
    const ok = await copyTextToClipboard(copyLinkUrl);
    if (ok) flashFlag(setLinkCopied);
  };

  const handleCopyText = async () => {
    const ok = await copyTextToClipboard(message.body);
    if (ok) flashFlag(setTextCopied);
  };

  const handleShare = async () => {
    const result = await shareWelcomeMessage({
      title: message.subject,
      text: message.body,
      url: shareUrl,
    });
    if (result === 'shared') {
      setShareFeedback('Delad!');
      setTimeout(() => setShareFeedback(null), 2200);
    } else if (result === 'copied') {
      setShareFeedback('Text kopierad!');
      setTimeout(() => setShareFeedback(null), 2200);
    }
  };

  return (
    <div className="space-y-2.5 rounded-[22px] border border-[var(--herb)]/40 bg-[var(--herb-soft)] p-3.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[13px] font-bold text-[var(--herb-text)]">
            {title}
          </div>
          {subtitle && (
            <div className="truncate text-[12px] text-[var(--herb-text)]/80">
              {subtitle}
            </div>
          )}
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Stäng"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--herb-text)]/70 hover:bg-[var(--surface)]/60 hover:text-[var(--herb-text)]"
          >
            <X size={15} />
          </button>
        )}
      </div>

      {copyLinkUrl && (
        <div className="flex gap-1.5">
          <input
            type="text"
            readOnly
            aria-label="Inbjudningslänk"
            value={copyLinkUrl}
            onFocus={(e) => e.currentTarget.select()}
            className="h-9 min-w-0 flex-1 rounded-xl border border-[var(--line2)] bg-[var(--surface)] px-2.5 text-[12px] text-[var(--ink)] outline-none"
          />
          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl bg-[var(--ink)] px-3 text-[12px] font-semibold text-[var(--bg)]"
          >
            {linkCopied ? <Check size={13} /> : <Copy size={13} />}
            {linkCopied ? 'Kopierad' : 'Kopiera länk'}
          </button>
        </div>
      )}

      <textarea
        readOnly
        rows={5}
        aria-label="Färdig välkomsttext"
        value={message.body}
        onFocus={(e) => e.currentTarget.select()}
        className="w-full rounded-xl border border-[var(--line2)] bg-[var(--surface)] p-2.5 text-[12px] leading-relaxed text-[var(--ink)] outline-none"
      />

      <div className="flex flex-wrap gap-1.5">
        <a
          href={message.mailtoUrl}
          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-[var(--acc)] px-3.5 text-[12px] font-semibold text-[var(--acc-ink)] transition-opacity hover:opacity-90"
        >
          <Mail size={14} />
          Skicka med mejl
        </a>

        <button
          type="button"
          onClick={() => void handleShare()}
          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-[var(--line2)] bg-[var(--surface)] px-3.5 text-[12px] font-semibold text-[var(--ink)] hover:bg-[var(--surface2)]"
        >
          <Share2 size={14} />
          {shareFeedback ?? 'Dela'}
        </button>

        <button
          type="button"
          onClick={() => void handleCopyText()}
          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-[var(--line2)] bg-[var(--surface)] px-3.5 text-[12px] font-semibold text-[var(--ink)] hover:bg-[var(--surface2)]"
        >
          {textCopied ? (
            <Check size={14} className="text-[var(--herb-text)]" />
          ) : (
            <Copy size={14} />
          )}
          {textCopied ? 'Kopierad!' : 'Kopiera text'}
        </button>
      </div>
    </div>
  );
}
