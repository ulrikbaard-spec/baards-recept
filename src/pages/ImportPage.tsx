import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Camera,
  Check,
  ChevronRight,
  ClipboardPaste,
  FileText,
  Film,
  Languages,
  Link2,
  PenLine,
  Sparkles,
  Type,
  X,
} from 'lucide-react';
import { HouseholdSwitcher } from '@/components/HouseholdSwitcher';
import { PasteImageTarget } from '@/components/PasteImageTarget';
import { useHouseholds } from '@/hooks/useHouseholds';
import {
  extractImageFromClipboardData,
  readImageFromClipboard,
} from '@/lib/clipboardImage';
import {
  importFromPdf,
  importFromPhoto,
  importFromText,
  importFromUrl,
  importFromVideo,
} from '@/services/importRecipe';

const TRANSLATE_STORAGE_KEY = 'baards_import_translate_sv_v1';

function readTranslatePreference(): boolean {
  try {
    return window.localStorage.getItem(TRANSLATE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

const SAMPLE_PASTED_RECIPE = `Krämig morotssoppa med ingefära
4 portioner

Ingredienser:
600 g morötter, slantade
1 st gul lök, hackad
2 klyftor vitlök
1 msk färsk ingefära, riven
1 msk olivolja
8 dl grönsaksbuljong
2 dl kokosmjölk
Salt och svartpeppar efter smak

Gör så här:
1. Fräs lök, vitlök och ingefära i olivolja i en stor kastrull i 3 minuter.
2. Tillsätt morötter och grönsaksbuljong och låt sjuda under lock i ca 20 minuter tills morötterna är mjuka.
3. Mixa soppan slät, rör ner kokosmjölk och smaka av med salt och peppar.`;

export function ImportPage() {
  const navigate = useNavigate();
  const { activeHouseholdId } = useHouseholds();

  const [openPanel, setOpenPanel] = useState<'url' | 'photo' | 'text' | null>('url');
  const [urlInput, setUrlInput] = useState('');
  const [textInput, setTextInput] = useState('');
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [pastingPhoto, setPastingPhoto] = useState(false);
  const [translateToSwedish, setTranslateToSwedish] = useState<boolean>(() =>
    readTranslatePreference()
  );
  const [error, setError] = useState<string | null>(null);
  const cancelledRef = useRef(false);

  const photoInputRef = useRef<HTMLInputElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const textAreaRef = useRef<HTMLTextAreaElement>(null);

  const toggleTranslatePreference = (checked: boolean) => {
    setTranslateToSwedish(checked);
    try {
      window.localStorage.setItem(TRANSLATE_STORAGE_KEY, checked ? '1' : '0');
    } catch {
      // Ignorera lagringsfel
    }
  };

  const openPasteTextPanel = () => {
    setError(null);
    setOpenPanel('text');
    requestAnimationFrame(() => {
      textAreaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      textAreaRef.current?.focus();
    });
  };

  const runImport = useCallback(
    async (
      label: string,
      task: () => Promise<Awaited<ReturnType<typeof importFromUrl>>>
    ) => {
      cancelledRef.current = false;
      setError(null);
      setBusyLabel(label);

      try {
        const result = await task();
        if (cancelledRef.current) return;
        navigate('/importera/granska', {
          state: {
            importedDraft: result.draft,
            importMeta: result.meta,
          },
        });
      } catch (err) {
        if (cancelledRef.current) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Kunde inte importera receptet. Kontrollera underlaget och prova igen.'
        );
      } finally {
        if (!cancelledRef.current) {
          setBusyLabel(null);
        }
      }
    },
    [navigate]
  );

  useEffect(() => {
    if (busyLabel) return;
    const onWindowPaste = (e: ClipboardEvent) => {
      const file = extractImageFromClipboardData(e.clipboardData);
      if (!file) return;
      e.preventDefault();
      void runImport('Inklistrad bild', () =>
        importFromPhoto(file, {
          translateToSwedish,
          householdId: activeHouseholdId,
        })
      );
    };
    window.addEventListener('paste', onWindowPaste);
    return () => window.removeEventListener('paste', onWindowPaste);
  }, [activeHouseholdId, busyLabel, runImport, translateToSwedish]);

  const handlePastePhotoButton = async () => {
    setError(null);
    setPastingPhoto(true);
    try {
      const file = await readImageFromClipboard();
      void runImport('Inklistrad bild', () =>
        importFromPhoto(file, {
          translateToSwedish,
          householdId: activeHouseholdId,
        })
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Kunde inte läsa bild från urklipp.'
      );
    } finally {
      setPastingPhoto(false);
    }
  };

  const handleUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runImport(urlInput.trim() || 'Webblänk', () =>
      importFromUrl(urlInput, {
        translateToSwedish,
        householdId: activeHouseholdId,
      })
    );
  };

  const handleTextSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runImport('Inklistrad text', () =>
      importFromText(textInput, {
        translateToSwedish,
        householdId: activeHouseholdId,
      })
    );
  };

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    void runImport(file.name, () =>
      importFromPhoto(file, {
        translateToSwedish,
        householdId: activeHouseholdId,
      })
    );
  };

  const handlePdfChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    void runImport(file.name, () =>
      importFromPdf(file, {
        translateToSwedish,
        householdId: activeHouseholdId,
      })
    );
  };

  const handleVideoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    void runImport(file.name, () =>
      importFromVideo(file, {
        translateToSwedish,
        householdId: activeHouseholdId,
      })
    );
  };

  if (busyLabel) {
    return (
      <div className="flex min-h-[70vh] flex-col items-center justify-center px-6 text-center">
        <div className="relative flex h-32 w-32 items-center justify-center">
          <span className="animate-br-breathe absolute inset-0 rounded-full bg-[var(--acc-soft)]" />
          <span className="font-serif-editorial relative text-[38px] font-medium italic text-[var(--acc)]">
            BR
          </span>
        </div>

        <h1 className="font-serif-editorial mt-7 text-[32px] font-medium text-[var(--ink)]">
          Läser in recept...
        </h1>
        <p className="mt-1.5 max-w-sm truncate text-[15px] text-[var(--muted)]">
          {busyLabel}
        </p>

        <div className="mt-7 w-full max-w-xs space-y-2.5 text-left text-[15px] text-[var(--ink)]">
          <div className="flex items-center gap-3">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--herb)] text-white">
              <Check size={14} strokeWidth={3} />
            </span>
            <span>Hämtar underlag</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--acc)] text-white">
              <Sparkles size={13} />
            </span>
            <span>Strukturerar ingredienser och steg</span>
          </div>
          <div className="flex items-center gap-3 opacity-60">
            <span className="h-6 w-6 rounded-full border-2 border-[var(--line2)]" />
            <span>Gör klart för granskning</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            cancelledRef.current = true;
            setBusyLabel(null);
          }}
          className="mt-10 h-11 rounded-full border border-[var(--line2)] px-6 text-[15px] font-semibold text-[var(--ink)]"
        >
          Avbryt
        </button>
      </div>
    );
  }

  return (
    <div className="px-5 pt-10">
      <HouseholdSwitcher />
      <h1 className="font-serif-editorial text-[36px] leading-[1.08] font-medium tracking-[-0.015em] text-[var(--ink)]">
        Importera
      </h1>
      <p className="mt-1.5 text-[17px] text-[var(--muted)]">
        Lägg till ett recept via länk, foto, video/reel, PDF, text eller för hand.
      </p>

      <label className="linne-shadow mt-4 flex cursor-pointer items-center gap-3 rounded-[18px] bg-[var(--surface)] px-4 py-3 text-[14px] text-[var(--ink)]">
        <input
          type="checkbox"
          checked={translateToSwedish}
          onChange={(e) => toggleTranslatePreference(e.target.checked)}
          className="h-5 w-5 shrink-0 rounded accent-[var(--acc)]"
        />
        <Languages size={18} className="shrink-0 text-[var(--acc-text)]" />
        <span className="min-w-0 flex-1 leading-snug font-medium">
          Översätt utländska recept till svenska & gör om cups/oz/°F till dl/g/°C
          direkt
        </span>
      </label>

      {error && (
        <div
          role="alert"
          className="mt-4 rounded-2xl bg-[var(--warn-soft)] px-4 py-3 text-[14px] font-medium text-[var(--warn-text)]"
        >
          <div className="flex items-start justify-between gap-3">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              aria-label="Stäng felmeddelande"
              className="shrink-0 p-0.5"
            >
              <X size={16} />
            </button>
          </div>
          {error.includes('Klistra in text') && (
            <button
              type="button"
              onClick={openPasteTextPanel}
              className="mt-2.5 inline-flex h-9 items-center rounded-full bg-[var(--ink)] px-3.5 text-[13px] font-semibold text-[var(--bg)]"
            >
              Öppna Klistra in text
            </button>
          )}
        </div>
      )}

      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        onChange={handlePhotoChange}
        className="hidden"
      />
      <input
        ref={pdfInputRef}
        type="file"
        accept="application/pdf,.pdf"
        onChange={handlePdfChange}
        className="hidden"
      />
      <input
        ref={videoInputRef}
        type="file"
        accept="video/*,.mp4,.mov"
        onChange={handleVideoChange}
        className="hidden"
      />

      <div className="mt-5 flex flex-col gap-2.5">
        <div className="linne-shadow overflow-hidden rounded-[20px] bg-[var(--surface)]">
          <button
            type="button"
            onClick={() => setOpenPanel((prev) => (prev === 'url' ? null : 'url'))}
            className="flex w-full items-center gap-3.5 p-3.5 text-left"
          >
            <span className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-2xl bg-[var(--acc-soft)] text-[var(--acc-text)]">
              <Link2 size={23} strokeWidth={1.8} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[17px] font-bold text-[var(--ink)]">
                Länk från webben
              </span>
              <span className="mt-0.5 block text-[14px] text-[var(--muted)]">
                Klistra in en URL från t.ex. ICA, Arla eller Köket
              </span>
            </span>
            <ChevronRight
              size={18}
              className={`shrink-0 text-[var(--muted)] transition-transform ${
                openPanel === 'url' ? 'rotate-90' : ''
              }`}
            />
          </button>

          {openPanel === 'url' && (
            <form onSubmit={handleUrlSubmit} className="space-y-2.5 px-3.5 pb-4">
              <input
                type="text"
                inputMode="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://www.ica.se/recept/..."
                className="h-12 w-full rounded-2xl border border-[var(--line2)] bg-[var(--bg)] px-3.5 text-[15px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
              />
              <button
                type="submit"
                className="h-12 w-full rounded-full bg-[var(--acc)] text-[16px] font-semibold text-[var(--acc-ink)] transition-opacity hover:opacity-95"
              >
                Hämta recept
              </button>
            </form>
          )}
        </div>

        <div className="linne-shadow overflow-hidden rounded-[20px] bg-[var(--surface)]">
          <button
            type="button"
            onClick={() => setOpenPanel((prev) => (prev === 'photo' ? null : 'photo'))}
            className="flex w-full items-center gap-3.5 p-3.5 text-left"
          >
            <span className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-2xl bg-[var(--surface2)] text-[var(--ink)]">
              <Camera size={23} strokeWidth={1.8} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[17px] font-bold text-[var(--ink)]">
                Foto eller kamera
              </span>
              <span className="mt-0.5 block text-[14px] leading-snug text-[var(--muted)]">
                Fota en kokbokssida, välj sparad bild eller klistra in från urklipp
              </span>
            </span>
            <ChevronRight
              size={18}
              className={`shrink-0 text-[var(--muted)] transition-transform ${
                openPanel === 'photo' ? 'rotate-90' : ''
              }`}
            />
          </button>

          {openPanel === 'photo' && (
            <div className="space-y-2.5 px-3.5 pb-4">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  className="flex h-12 items-center justify-center gap-2 rounded-full bg-[var(--acc)] px-4 text-[15px] font-semibold text-[var(--acc-ink)] transition-opacity hover:opacity-95"
                >
                  <Camera size={17} />
                  Välj foto / kamera
                </button>
                <button
                  type="button"
                  disabled={pastingPhoto}
                  onClick={() => void handlePastePhotoButton()}
                  className="flex h-12 items-center justify-center gap-2 rounded-full border border-[var(--line2)] bg-[var(--bg)] px-4 text-[15px] font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface2)] disabled:opacity-60"
                >
                  <ClipboardPaste size={17} />
                  {pastingPhoto ? 'Klistrar in...' : 'Klistra in bild från urklipp'}
                </button>
              </div>

              <PasteImageTarget
                onImagePasted={(file) =>
                  void runImport('Inklistrad bild', () =>
                    importFromPhoto(file, { translateToSwedish })
                  )
                }
                onNoImage={() =>
                  setError(
                    'Det fanns ingen bild i det du klistrade in. Kopiera en bild först och prova igen.'
                  )
                }
              />
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => videoInputRef.current?.click()}
          className="linne-shadow flex items-center gap-3.5 rounded-[20px] bg-[var(--surface)] p-3.5 text-left transition-colors hover:bg-[var(--surface2)]/40"
        >
          <span className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-2xl bg-[var(--surface2)] text-[var(--ink)]">
            <Film size={23} strokeWidth={1.8} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[17px] font-bold text-[var(--ink)]">
              Video / Reel
            </span>
            <span className="mt-0.5 block text-[14px] leading-snug text-[var(--muted)]">
              Ladda upp en sparad Reel eller skärminspelning (max 18 MB) — AI lyssnar och läser texten
            </span>
          </span>
          <ChevronRight size={18} className="shrink-0 text-[var(--muted)]" />
        </button>

        <button
          type="button"
          onClick={() => pdfInputRef.current?.click()}
          className="linne-shadow flex items-center gap-3.5 rounded-[20px] bg-[var(--surface)] p-3.5 text-left transition-colors hover:bg-[var(--surface2)]/40"
        >
          <span className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-2xl bg-[var(--surface2)] text-[var(--ink)]">
            <FileText size={23} strokeWidth={1.8} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[17px] font-bold text-[var(--ink)]">
              PDF-dokument
            </span>
            <span className="mt-0.5 block text-[14px] leading-snug text-[var(--muted)]">
              Ladda upp ett sparat recept i PDF-format
            </span>
          </span>
          <ChevronRight size={18} className="shrink-0 text-[var(--muted)]" />
        </button>

        <div className="linne-shadow overflow-hidden rounded-[20px] bg-[var(--surface)]">
          <button
            type="button"
            onClick={() => setOpenPanel((prev) => (prev === 'text' ? null : 'text'))}
            className="flex w-full items-center gap-3.5 p-3.5 text-left"
          >
            <span className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-2xl bg-[var(--surface2)] text-[var(--ink)]">
              <Type size={23} strokeWidth={1.8} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[17px] font-bold text-[var(--ink)]">
                Klistra in text
              </span>
              <span className="mt-0.5 block text-[14px] text-[var(--muted)]">
                Klistra in ingredienser och steg direkt som text
              </span>
            </span>
            <ChevronRight
              size={18}
              className={`shrink-0 text-[var(--muted)] transition-transform ${
                openPanel === 'text' ? 'rotate-90' : ''
              }`}
            />
          </button>

          {openPanel === 'text' && (
            <form onSubmit={handleTextSubmit} className="space-y-2.5 px-3.5 pb-4">
              <textarea
                ref={textAreaRef}
                rows={6}
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder="Klistra in hela receptet här (titel, ingredienser och gör så här)..."
                className="w-full rounded-2xl border border-[var(--line2)] bg-[var(--bg)] p-3 text-[15px] leading-relaxed text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setTextInput(SAMPLE_PASTED_RECIPE)}
                  className="h-11 rounded-full border border-[var(--line2)] px-4 text-[14px] font-semibold text-[var(--ink)]"
                >
                  Exempeltext
                </button>
                <button
                  type="submit"
                  className="h-11 flex-1 rounded-full bg-[var(--acc)] text-[15px] font-semibold text-[var(--acc-ink)] transition-opacity hover:opacity-95"
                >
                  Tolka recepttext
                </button>
              </div>
            </form>
          )}
        </div>

        <button
          type="button"
          onClick={() => navigate('/recept/nytt')}
          className="linne-shadow flex items-center gap-3.5 rounded-[20px] bg-[var(--surface)] p-3.5 text-left transition-colors hover:bg-[var(--surface2)]/40"
        >
          <span className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-2xl bg-[var(--surface2)] text-[var(--ink)]">
            <PenLine size={23} strokeWidth={1.8} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[17px] font-bold text-[var(--ink)]">
              Skriv in manuellt
            </span>
            <span className="mt-0.5 block text-[14px] leading-snug text-[var(--muted)]">
              Skapa ett eget familjerecept från grunden
            </span>
          </span>
          <ChevronRight size={18} className="shrink-0 text-[var(--muted)]" />
        </button>
      </div>
    </div>
  );
}
