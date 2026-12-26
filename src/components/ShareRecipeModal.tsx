import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileText,
  Globe,
  Image as ImageIcon,
  Link2,
  Link2Off,
  Loader2,
  Share2,
  X,
} from 'lucide-react';
import { buildSharedRecipeUrl } from '@/lib/householdSettings';
import { sanitizeExportFilename } from '@/lib/pdfBuilder';
import {
  renderRecipeImageBlob,
  renderRecipePdfBlob,
  type RecipeCardExportInput,
} from '@/lib/recipeCardExport';
import {
  getActiveRecipeShareLink,
  getOrCreateRecipeShareLink,
  revokeRecipeShareLink,
  type RecipeShareLinkRecord,
} from '@/services/sharedRecipes';

interface ShareRecipeModalProps {
  exportInput: RecipeCardExportInput;
  recipeUrl: string;
  shareText: string;
  recipeId?: string;
  householdId?: string | null;
  isLiveSupabase?: boolean;
  onClose: () => void;
}

function isAbortError(err: unknown): boolean {
  if (err instanceof DOMException && err.name === 'AbortError') return true;
  if (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    (err as { name?: unknown }).name === 'AbortError'
  ) {
    return true;
  }
  return false;
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

async function copyString(text: string): Promise<boolean> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall tillbaka till execCommand nedan
    }
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

export function ShareRecipeModal({
  exportInput,
  recipeUrl,
  shareText,
  recipeId,
  householdId,
  isLiveSupabase,
  onClose,
}: ShareRecipeModalProps) {
  const canCreateShareLink = Boolean(isLiveSupabase && recipeId && householdId);
  const [shareLink, setShareLink] = useState<RecipeShareLinkRecord | null>(null);
  const [shareLinkLoading, setShareLinkLoading] = useState(canCreateShareLink);
  const [shareLinkBusy, setShareLinkBusy] = useState(false);
  const [shareLinkFeedback, setShareLinkFeedback] = useState<string | null>(null);

  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfFeedback, setPdfFeedback] = useState<string | null>(null);

  const [imgBlob, setImgBlob] = useState<Blob | null>(null);
  const [imgPreviewUrl, setImgPreviewUrl] = useState<string | null>(null);
  const [imgBusy, setImgBusy] = useState(false);
  const [imgFeedback, setImgFeedback] = useState<string | null>(null);

  const [textFeedback, setTextFeedback] = useState<string | null>(null);
  const [showManualText, setShowManualText] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!canCreateShareLink || !recipeId) {
      setShareLinkLoading(false);
      return;
    }
    let active = true;
    setShareLinkLoading(true);
    void getActiveRecipeShareLink(recipeId)
      .then((record) => {
        if (active) setShareLink(record);
      })
      .finally(() => {
        if (active) setShareLinkLoading(false);
      });
    return () => {
      active = false;
    };
  }, [canCreateShareLink, recipeId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    return () => {
      if (imgPreviewUrl) {
        URL.revokeObjectURL(imgPreviewUrl);
      }
    };
  }, [imgPreviewUrl]);

  const flash = (
    setter: (val: string | null) => void,
    msg: string,
    ms = 2600
  ) => {
    setter(msg);
    setTimeout(() => setter(null), ms);
  };

  const ensurePdfBlob = async (): Promise<Blob> => {
    if (pdfBlob) return pdfBlob;
    const blob = await renderRecipePdfBlob(exportInput);
    setPdfBlob(blob);
    return blob;
  };

  const ensureImageBlob = async (): Promise<Blob> => {
    if (imgBlob) return imgBlob;
    const blob = await renderRecipeImageBlob(exportInput);
    setImgBlob(blob);
    setImgPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(blob);
    });
    return blob;
  };

  const shareOrDownloadFile = async (
    blob: Blob,
    filename: string,
    mimeType: string,
    forceDownload: boolean,
    setFeedback: (msg: string | null) => void,
    doneLabel: string
  ) => {
    if (forceDownload) {
      triggerDownload(blob, filename);
      flash(setFeedback, doneLabel);
      return;
    }

    const file = new File([blob], filename, { type: mimeType });
    const canShareFiles =
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [file] });

    if (canShareFiles) {
      try {
        await navigator.share({
          files: [file],
          title: exportInput.title,
        });
        flash(setFeedback, 'Delad!');
        return;
      } catch (err) {
        if (isAbortError(err)) return;
        // Om OS-delning misslyckas faller vi tillbaka till nedladdning
      }
    }

    triggerDownload(blob, filename);
    flash(setFeedback, doneLabel);
  };

  const handlePdfAction = async (forceDownload: boolean) => {
    setError(null);
    setPdfBusy(true);
    try {
      const blob = await ensurePdfBlob();
      const filename = sanitizeExportFilename(exportInput.title, 'pdf');
      await shareOrDownloadFile(
        blob,
        filename,
        'application/pdf',
        forceDownload,
        setPdfFeedback,
        'PDF nedladdad!'
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Kunde inte skapa PDF-filen.'
      );
    } finally {
      setPdfBusy(false);
    }
  };

  const handleImageAction = async (forceDownload: boolean) => {
    setError(null);
    setImgBusy(true);
    try {
      const blob = await ensureImageBlob();
      const filename = sanitizeExportFilename(exportInput.title, 'png');
      await shareOrDownloadFile(
        blob,
        filename,
        'image/png',
        forceDownload,
        setImgFeedback,
        'Bild sparad!'
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Kunde inte skapa receptbilden.'
      );
    } finally {
      setImgBusy(false);
    }
  };

  const handleShareText = async () => {
    setError(null);
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: exportInput.title,
          text: shareText,
          url: recipeUrl,
        });
        flash(setTextFeedback, 'Delad!');
        return;
      } catch (err) {
        if (isAbortError(err)) return;
      }
    }
    const ok = await copyString(shareText);
    if (ok) {
      flash(setTextFeedback, 'Text kopierad!');
    } else {
      setShowManualText(true);
    }
  };

  const handleCopyText = async () => {
    const ok = await copyString(shareText);
    if (ok) {
      flash(setTextFeedback, 'Text kopierad!');
    } else {
      setShowManualText(true);
    }
  };

  const handleCopyUrl = async () => {
    const ok = await copyString(recipeUrl);
    if (ok) {
      flash(setTextFeedback, 'Länk kopierad!');
    } else {
      setShowManualText(true);
    }
  };

  const sharedUrl = shareLink ? buildSharedRecipeUrl(shareLink.token) : '';

  const handleCreateShareLink = async () => {
    if (!recipeId || !householdId) return;
    setError(null);
    setShareLinkBusy(true);
    try {
      const record = await getOrCreateRecipeShareLink(recipeId, householdId);
      setShareLink(record);
      const url = buildSharedRecipeUrl(record.token);
      const copied = await copyString(url);
      flash(setShareLinkFeedback, copied ? 'Skapad & kopierad!' : 'Länk skapad!');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Kunde inte skapa delningslänken.'
      );
    } finally {
      setShareLinkBusy(false);
    }
  };

  const handleCopyShareLink = async () => {
    if (!sharedUrl) return;
    const ok = await copyString(sharedUrl);
    if (ok) {
      flash(setShareLinkFeedback, 'Länk kopierad!');
    } else {
      setError('Markera länken i fältet för att kopiera den manuellt.');
    }
  };

  const handleNativeShareLink = async () => {
    if (!sharedUrl) return;
    setError(null);
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: exportInput.title,
          text: `Kolla in receptet "${exportInput.title}" – öppna länken för att spara det i din kokbok!`,
          url: sharedUrl,
        });
        flash(setShareLinkFeedback, 'Delad!');
        return;
      } catch (err) {
        if (isAbortError(err)) return;
      }
    }
    await handleCopyShareLink();
  };

  const handleRevokeShareLink = async () => {
    if (!recipeId) return;
    setError(null);
    setShareLinkBusy(true);
    try {
      await revokeRecipeShareLink(recipeId);
      setShareLink(null);
      flash(setShareLinkFeedback, 'Länk avstängd.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Kunde inte stänga av delningslänken.'
      );
    } finally {
      setShareLinkBusy(false);
    }
  };

  const metaSummary = [
    `${exportInput.servings} ${exportInput.servings === 1 ? 'portion' : 'portioner'}`,
    exportInput.unitSystem === 'us' ? 'US-mått' : 'Metriskt',
    exportInput.isTranslated ? 'Svensk översättning' : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Dela recept"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4 print:hidden"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="linne-shadow max-h-[90vh] w-full max-w-md space-y-3.5 overflow-y-auto rounded-t-[28px] bg-[var(--bg)] p-5 sm:rounded-[28px]"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-serif-editorial text-[26px] leading-tight font-medium text-[var(--ink)]">
              Dela recept
            </h2>
            <p className="mt-0.5 text-[13px] text-[var(--muted)]">
              {metaSummary}
            </p>
          </div>
          <button
            type="button"
            aria-label="Stäng"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--surface2)] text-[var(--ink)]"
          >
            <X size={18} />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-2xl bg-[var(--warn-soft)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--warn-text)]"
          >
            {error}
          </div>
        )}

        {/* 0. Publik delningslänk mellan kokböcker */}
        {canCreateShareLink && (
          <div className="linne-shadow rounded-[22px] bg-[var(--surface)] p-4">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--herb-soft)] text-[var(--herb-text)]">
                <Globe size={20} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h3 className="text-[16px] font-bold text-[var(--ink)]">
                    Delningslänk (mellan kokböcker)
                  </h3>
                  <span className="rounded-full bg-[var(--herb-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--herb-text)]">
                    1-klicks import
                  </span>
                </div>
                <p className="mt-0.5 text-[13px] text-[var(--muted)]">
                  Skicka länken till någon med en annan kokbok – de kan läsa och spara receptet direkt.
                </p>
              </div>
            </div>

            {shareLinkLoading ? (
              <div className="mt-3 flex items-center gap-2 text-[13px] text-[var(--muted)]">
                <Loader2 size={14} className="animate-spin" />
                Kontrollerar länk...
              </div>
            ) : shareLink ? (
              <div className="mt-3 space-y-2.5">
                <input
                  type="text"
                  readOnly
                  aria-label="Publik delningslänk"
                  value={sharedUrl}
                  onFocus={(e) => e.currentTarget.select()}
                  className="h-9 w-full rounded-xl border border-[var(--line2)] bg-[var(--bg)] px-3 text-[12px] text-[var(--ink)] outline-none"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={shareLinkBusy}
                    onClick={() => void handleCopyShareLink()}
                    className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-[var(--acc)] px-3 text-[13px] font-semibold text-[var(--acc-ink)] disabled:opacity-60"
                  >
                    {shareLinkFeedback ? (
                      <Check size={15} strokeWidth={2.6} />
                    ) : (
                      <Copy size={14} />
                    )}
                    {shareLinkFeedback ?? 'Kopiera länk'}
                  </button>
                  <button
                    type="button"
                    disabled={shareLinkBusy}
                    onClick={() => void handleNativeShareLink()}
                    className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-[var(--line2)] bg-[var(--bg)] px-3.5 text-[13px] font-semibold text-[var(--ink)] disabled:opacity-50"
                  >
                    <Share2 size={14} />
                    Dela länk
                  </button>
                </div>
                <button
                  type="button"
                  disabled={shareLinkBusy}
                  onClick={() => void handleRevokeShareLink()}
                  className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--muted)] hover:text-[var(--danger)] disabled:opacity-50"
                >
                  <Link2Off size={13} />
                  Stäng av länk
                </button>
              </div>
            ) : (
              <div className="mt-3 flex items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={shareLinkBusy}
                  onClick={() => void handleCreateShareLink()}
                  className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-[var(--acc)] px-4 text-[14px] font-semibold text-[var(--acc-ink)] disabled:opacity-60"
                >
                  {shareLinkBusy ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <Link2 size={15} />
                  )}
                  {shareLinkBusy ? 'Skapar länk...' : 'Skapa delningslänk'}
                </button>
                {shareLinkFeedback && (
                  <span className="text-[12px] font-semibold text-[var(--muted)]">
                    {shareLinkFeedback}
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {/* 1. PDF */}
        <div className="linne-shadow rounded-[22px] bg-[var(--surface)] p-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--acc-soft)] text-[var(--acc-text)]">
              <FileText size={20} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <h3 className="text-[16px] font-bold text-[var(--ink)]">
                  Fin PDF-fil
                </h3>
                <span className="rounded-full bg-[var(--acc-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--acc-text)]">
                  A4
                </span>
              </div>
              <p className="mt-0.5 text-[13px] text-[var(--muted)]">
                Snyggt formaterat recept – perfekt att spara eller skriva ut.
              </p>
            </div>
          </div>

          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={pdfBusy}
              onClick={() => void handlePdfAction(false)}
              className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-[var(--acc)] px-4 text-[14px] font-semibold text-[var(--acc-ink)] disabled:opacity-60"
            >
              {pdfBusy ? (
                <Loader2 size={15} className="animate-spin" />
              ) : pdfFeedback ? (
                <Check size={15} strokeWidth={2.6} />
              ) : (
                <Share2 size={15} />
              )}
              {pdfBusy ? 'Skapar PDF...' : pdfFeedback ?? 'Dela PDF'}
            </button>
            <button
              type="button"
              disabled={pdfBusy}
              onClick={() => void handlePdfAction(true)}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-[var(--line2)] bg-[var(--bg)] px-3.5 text-[13px] font-semibold text-[var(--ink)] disabled:opacity-50"
            >
              <Download size={14} />
              Ladda ner
            </button>
          </div>
        </div>

        {/* 2. Bild (PNG) */}
        <div className="linne-shadow rounded-[22px] bg-[var(--surface)] p-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--herb-soft)] text-[var(--herb-text)]">
              <ImageIcon size={20} />
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="text-[16px] font-bold text-[var(--ink)]">
                Receptkort som bild
              </h3>
              <p className="mt-0.5 text-[13px] text-[var(--muted)]">
                Perfekt att skicka i SMS, WhatsApp eller Messenger.
              </p>
            </div>
          </div>

          {imgPreviewUrl && (
            <div className="mt-3 max-h-52 overflow-y-auto rounded-2xl border border-[var(--line)] bg-[var(--bg)] p-1.5">
              <img
                src={imgPreviewUrl}
                alt={`Förhandsvisning av ${exportInput.title}`}
                className="w-full rounded-xl"
              />
            </div>
          )}

          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={imgBusy}
              onClick={() => void handleImageAction(false)}
              className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-[var(--ink)] px-4 text-[14px] font-semibold text-[var(--bg)] disabled:opacity-60"
            >
              {imgBusy ? (
                <Loader2 size={15} className="animate-spin" />
              ) : imgFeedback ? (
                <Check size={15} strokeWidth={2.6} />
              ) : (
                <Share2 size={15} />
              )}
              {imgBusy ? 'Skapar bild...' : imgFeedback ?? 'Dela bild'}
            </button>
            <button
              type="button"
              disabled={imgBusy}
              onClick={() => void handleImageAction(true)}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-[var(--line2)] bg-[var(--bg)] px-3.5 text-[13px] font-semibold text-[var(--ink)] disabled:opacity-50"
            >
              <Download size={14} />
              Spara bild
            </button>
          </div>
        </div>

        {/* 3. Text & länk */}
        <div className="linne-shadow rounded-[22px] bg-[var(--surface)] p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[15px] font-bold text-[var(--ink)]">
              <Link2 size={16} className="text-[var(--muted)]" />
              <span>Text & länk</span>
            </div>
            {textFeedback && (
              <span className="text-[12px] font-semibold text-[var(--herb-text)]">
                {textFeedback}
              </span>
            )}
          </div>

          <div className="mt-2.5 grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => void handleShareText()}
              className="flex h-9 items-center justify-center gap-1 rounded-full border border-[var(--line2)] bg-[var(--bg)] px-2 text-[12px] font-semibold text-[var(--ink)]"
            >
              <Share2 size={13} />
              Dela text
            </button>
            <button
              type="button"
              onClick={() => void handleCopyText()}
              className="flex h-9 items-center justify-center gap-1 rounded-full border border-[var(--line2)] bg-[var(--bg)] px-2 text-[12px] font-semibold text-[var(--ink)]"
            >
              <Copy size={13} />
              Kopiera text
            </button>
            <button
              type="button"
              onClick={() => void handleCopyUrl()}
              className="flex h-9 items-center justify-center gap-1 rounded-full border border-[var(--line2)] bg-[var(--bg)] px-2 text-[12px] font-semibold text-[var(--ink)]"
            >
              <Link2 size={13} />
              Kopiera länk
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowManualText((prev) => !prev)}
            className="mt-2.5 text-[12px] font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
          >
            {showManualText
              ? 'Dölj text & länk'
              : 'Visa text & länk för manuell kopiering'}
          </button>

          {showManualText && (
            <div className="mt-2.5 space-y-2">
              <input
                type="text"
                readOnly
                value={recipeUrl}
                onFocus={(e) => e.currentTarget.select()}
                className="h-9 w-full rounded-xl border border-[var(--line2)] bg-[var(--bg)] px-3 text-[12px] text-[var(--ink)] outline-none"
              />
              <textarea
                readOnly
                rows={6}
                value={shareText}
                onFocus={(e) => e.currentTarget.select()}
                className="w-full rounded-xl border border-[var(--line2)] bg-[var(--bg)] p-2.5 text-[12px] leading-relaxed text-[var(--ink)] outline-none"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
