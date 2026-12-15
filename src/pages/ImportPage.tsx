import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera, ChevronRight, FileText, Link2, PenLine, Type, X } from 'lucide-react';

interface ImportSource {
  id: string;
  label: string;
  subtitle: string;
  stepInfo?: string;
  to?: string;
  icon: typeof Link2;
  accentSoft?: boolean;
}

const SOURCES: readonly ImportSource[] = [
  {
    id: 'link',
    label: 'Länk från webben',
    subtitle: 'Klistra in en URL från t.ex. ICA, Arla eller en matblogg',
    stepInfo: 'Länk-import (JSON-LD + AI-fallback) kopplas in i Steg 3.',
    icon: Link2,
    accentSoft: true,
  },
  {
    id: 'photo',
    label: 'Foto eller kamera',
    subtitle: 'Fota en kokbokssida eller handskrivet receptkort',
    stepInfo: 'Bildimport med automatisk beskärning & AI-tolkning byggs i Steg 3.',
    icon: Camera,
  },
  {
    id: 'pdf',
    label: 'PDF-dokument',
    subtitle: 'Ladda upp ett sparat recept i PDF-format',
    stepInfo: 'PDF-import byggs i Steg 3.',
    icon: FileText,
  },
  {
    id: 'text',
    label: 'Klistra in text',
    subtitle: 'Klistra in ingredienser och steg direkt som text',
    stepInfo: 'Text-import byggs i Steg 3.',
    icon: Type,
  },
  {
    id: 'manual',
    label: 'Skriv in manuellt',
    subtitle: 'Skapa ett eget familjerecept från grunden',
    to: '/recept/nytt',
    icon: PenLine,
  },
];

export function ImportPage() {
  const navigate = useNavigate();
  const [selectedInfo, setSelectedInfo] = useState<string | null>(null);

  return (
    <div className="px-5 pt-10">
      <h1 className="font-serif-editorial text-[36px] leading-[1.08] font-medium tracking-[-0.015em] text-[var(--ink)]">
        Importera
      </h1>
      <p className="mt-1.5 text-[17px] text-[var(--muted)]">
        Lägg till ett recept via länk, foto, PDF, text eller för hand.
      </p>

      {selectedInfo && (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl bg-[var(--acc-soft)] px-4 py-3 text-[14px] font-medium text-[var(--acc-text)]">
          <span>{selectedInfo}</span>
          <button
            type="button"
            onClick={() => setSelectedInfo(null)}
            aria-label="Stäng meddelande"
            className="shrink-0 p-1"
          >
            <X size={16} />
          </button>
        </div>
      )}

      <div className="mt-5 flex flex-col gap-2.5">
        {SOURCES.map((source) => {
          const Icon = source.icon;
          return (
            <button
              key={source.id}
              type="button"
              onClick={() => {
                if (source.to) {
                  navigate(source.to);
                } else if (source.stepInfo) {
                  setSelectedInfo(source.stepInfo);
                }
              }}
              className="linne-shadow flex items-center gap-3.5 rounded-[20px] bg-[var(--surface)] p-3.5 text-left transition-colors hover:bg-[var(--surface2)]/40"
            >
              <span
                className={`flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-2xl ${
                  source.accentSoft
                    ? 'bg-[var(--acc-soft)] text-[var(--acc-text)]'
                    : 'bg-[var(--surface2)] text-[var(--ink)]'
                }`}
              >
                <Icon size={23} strokeWidth={1.8} />
              </span>

              <span className="min-w-0 flex-1">
                <span className="block text-[17px] font-bold text-[var(--ink)]">
                  {source.label}
                </span>
                <span className="mt-0.5 block text-[14px] leading-snug text-[var(--muted)]">
                  {source.subtitle}
                </span>
              </span>

              <ChevronRight size={18} className="shrink-0 text-[var(--muted)]" />
            </button>
          );
        })}
      </div>
    </div>
  );
}
