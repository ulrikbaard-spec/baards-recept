import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Check,
  ChevronLeft,
  ChevronRight,
  List,
  Pause,
  Play,
  Plus,
  Sun,
  Timer,
  X,
} from 'lucide-react';
import {
  extractStepTimers,
  formatCountdown,
  playKitchenTimerChime,
  primeTimerAudio,
} from '@/lib/cookTimers';
import { convertTemperatureInText, type UnitSystem } from '@/lib/units';
import type { RecipeIngredient, RecipeStep } from '@/types/recipe';

interface RenderedIngredientGroup {
  title: string | null;
  items: Array<{
    ing: RecipeIngredient;
    formatted: { amountText: string; unitText: string; approx: boolean };
  }>;
}

interface CookModeOverlayProps {
  title: string;
  steps: RecipeStep[];
  renderedGroups: RenderedIngredientGroup[];
  checkedIds: Set<string>;
  onToggleIngredient: (id: string) => void;
  servings: number;
  originalServings?: number;
  unitSystem: UnitSystem;
  onClose: () => void;
  onMarkCookedToday: () => Promise<void>;
}

interface ActiveTimer {
  id: string;
  label: string;
  remainingSeconds: number;
  running: boolean;
  finished: boolean;
}

export function CookModeOverlay({
  title,
  steps,
  renderedGroups,
  checkedIds,
  onToggleIngredient,
  servings,
  originalServings,
  unitSystem,
  onClose,
  onMarkCookedToday,
}: CookModeOverlayProps) {
  const [stepIdx, setStepIdx] = useState(0);
  const [ingredientsOpen, setIngredientsOpen] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [timers, setTimers] = useState<ActiveTimer[]>([]);
  const [finishing, setFinishing] = useState(false);
  const [finishedLogged, setFinishedLogged] = useState(false);
  const [cookError, setCookError] = useState<string | null>(null);

  const touchStartX = useRef<number | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);

  const safeSteps = steps.length > 0 ? steps : [];
  const currentStep = safeSteps[Math.min(stepIdx, Math.max(0, safeSteps.length - 1))];
  const isFirst = stepIdx <= 0;
  const isLast = stepIdx >= safeSteps.length - 1;
  const progressPct =
    safeSteps.length > 0 ? ((stepIdx + 1) / safeSteps.length) * 100 : 100;

  const detectedTimers = useMemo(() => {
    if (!currentStep) return [];
    return extractStepTimers(currentStep.instruction, currentStep.duration_minutes);
  }, [currentStep]);

  const goPrev = useCallback(() => {
    setStepIdx((prev) => Math.max(0, prev - 1));
  }, []);

  const goNext = useCallback(() => {
    setStepIdx((prev) => Math.min(Math.max(0, safeSteps.length - 1), prev + 1));
  }, [safeSteps.length]);

  // Lås sidscrollning i bakgrunden
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  // Screen Wake Lock
  useEffect(() => {
    let disposed = false;

    const requestLock = async () => {
      if (!('wakeLock' in navigator) || !navigator.wakeLock || document.visibilityState !== 'visible') {
        return;
      }
      try {
        const sentinel = await navigator.wakeLock.request('screen');
        if (disposed) {
          await sentinel.release();
          return;
        }
        wakeLockRef.current = sentinel;
        setWakeLockActive(true);
      } catch {
        if (!disposed) setWakeLockActive(false);
      }
    };

    void requestLock();

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void requestLock();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      const sentinel = wakeLockRef.current;
      wakeLockRef.current = null;
      if (sentinel) {
        void sentinel.release().catch(() => {});
      }
    };
  }, []);

  // Tangentbordsnavigering
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (ingredientsOpen) setIngredientsOpen(false);
        else onClose();
      } else if (e.key === 'ArrowRight') {
        goNext();
      } else if (e.key === 'ArrowLeft') {
        goPrev();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goNext, goPrev, ingredientsOpen, onClose]);

  // 1-sekunds nedräkning för alla körande timers
  const hasRunningTimers = timers.some((t) => t.running && !t.finished);
  useEffect(() => {
    if (!hasRunningTimers) return;
    const id = window.setInterval(() => {
      let anyJustFinished = false;
      setTimers((prev) =>
        prev.map((timer) => {
          if (!timer.running || timer.finished) return timer;
          const next = timer.remainingSeconds - 1;
          if (next <= 0) {
            anyJustFinished = true;
            return { ...timer, remainingSeconds: 0, running: false, finished: true };
          }
          return { ...timer, remainingSeconds: next };
        })
      );
      if (anyJustFinished) {
        playKitchenTimerChime();
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [hasRunningTimers]);

  const startTimer = (seconds: number, label: string) => {
    primeTimerAudio();
    const id = `timer-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setTimers((prev) => [
      ...prev,
      {
        id,
        label,
        remainingSeconds: Math.max(1, Math.round(seconds)),
        running: true,
        finished: false,
      },
    ]);
  };

  const toggleTimerRunning = (id: string) => {
    primeTimerAudio();
    setTimers((prev) =>
      prev.map((t) =>
        t.id === id && !t.finished ? { ...t, running: !t.running } : t
      )
    );
  };

  const addOneMinute = (id: string) => {
    primeTimerAudio();
    setTimers((prev) =>
      prev.map((t) =>
        t.id === id
          ? {
              ...t,
              remainingSeconds: t.remainingSeconds + 60,
              running: true,
              finished: false,
            }
          : t
      )
    );
  };

  const removeTimer = (id: string) => {
    setTimers((prev) => prev.filter((t) => t.id !== id));
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (touchStartX.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const delta = endX - touchStartX.current;
    touchStartX.current = null;
    if (delta < -55) goNext();
    else if (delta > 55) goPrev();
  };

  const handleFinishAndLog = async () => {
    setFinishing(true);
    setCookError(null);
    try {
      await onMarkCookedToday();
      setFinishedLogged(true);
      window.setTimeout(() => onClose(), 900);
    } catch (err) {
      setCookError(
        err instanceof Error ? err.message : 'Kunde inte logga matlagningen.'
      );
    } finally {
      setFinishing(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Köksläge: ${title}`}
      className="fixed inset-0 z-50 flex flex-col bg-[var(--bg)] text-[var(--ink)] print:hidden"
    >
      {/* Toppbar */}
      <header className="flex items-center justify-between gap-2 border-b border-[var(--line)] bg-[var(--surface)] px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate font-serif-editorial text-[19px] font-medium text-[var(--ink)]">
              {title}
            </span>
            {wakeLockActive && (
              <span
                title="Skärmen hålls vaken medan köksläget är öppet"
                className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--herb-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--herb-text)]"
              >
                <Sun size={11} />
                Skärm vaken
              </span>
            )}
          </div>
          <div className="mt-0.5 text-[12px] font-semibold text-[var(--muted)]">
            Steg {stepIdx + 1} av {safeSteps.length}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIngredientsOpen(true)}
          className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-[var(--line2)] bg-[var(--bg)] px-3.5 text-[13px] font-semibold text-[var(--ink)]"
        >
          <List size={15} />
          Ingredienser
        </button>

        <button
          type="button"
          onClick={onClose}
          aria-label="Stäng köksläge"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--surface2)] text-[var(--ink)]"
        >
          <X size={20} />
        </button>
      </header>

      {/* Framstegslinje */}
      <div className="h-1.5 w-full bg-[var(--line)]">
        <div
          className="h-full bg-[var(--acc)] transition-all duration-300"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Huvudvy: aktuellt steg */}
      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="flex flex-1 flex-col justify-center overflow-y-auto px-6 py-8 sm:px-10"
      >
        {currentStep ? (
          <div className="mx-auto w-full max-w-2xl">
            <div className="font-serif-editorial mb-4 inline-flex h-14 w-14 items-center justify-center rounded-full border-2 border-[var(--acc)] text-[28px] font-medium text-[var(--acc)]">
              {currentStep.step_number}
            </div>

            <p className="text-[24px] leading-[1.45] font-medium text-[var(--ink)] sm:text-[30px]">
              {convertTemperatureInText(currentStep.instruction, unitSystem)}
            </p>

            {originalServings !== undefined && originalServings !== servings && (
              <p className="mt-4 rounded-2xl bg-[var(--surface2)] px-4 py-2.5 text-[14px] leading-snug text-[var(--muted)]">
                Obs: Mängder i stegen avser originalreceptet ({originalServings}{' '}
                {originalServings === 1 ? 'portion' : 'portioner'}), medan
                ingredienslistan är skalad till {servings}{' '}
                {servings === 1 ? 'portion' : 'portioner'}.
              </p>
            )}

            {/* Klickbara timers från stegtexten + snabbval */}
            <div className="mt-7 flex flex-wrap items-center gap-2">
              {detectedTimers.map((t) => (
                <button
                  key={`${t.seconds}-${t.label}`}
                  type="button"
                  onClick={() =>
                    startTimer(t.seconds, `Steg ${currentStep.step_number}: ${t.label}`)
                  }
                  className="inline-flex h-12 items-center gap-2 rounded-full bg-[var(--acc)] px-5 text-[15px] font-bold text-[var(--acc-ink)] shadow-sm transition-transform active:scale-95"
                >
                  <Timer size={18} />
                  Starta {t.label}
                </button>
              ))}

              <button
                type="button"
                onClick={() => startTimer(300, 'Timer 5 min')}
                className="inline-flex h-11 items-center gap-1.5 rounded-full border border-[var(--line2)] bg-[var(--surface)] px-4 text-[14px] font-semibold text-[var(--ink)]"
              >
                <Plus size={15} />5 min
              </button>
              <button
                type="button"
                onClick={() => startTimer(600, 'Timer 10 min')}
                className="inline-flex h-11 items-center gap-1.5 rounded-full border border-[var(--line2)] bg-[var(--surface)] px-4 text-[14px] font-semibold text-[var(--ink)]"
              >
                <Plus size={15} />10 min
              </button>
            </div>

            {cookError && (
              <div
                role="alert"
                className="mt-5 rounded-2xl bg-[var(--warn-soft)] px-4 py-3 text-[14px] font-medium text-[var(--warn-text)]"
              >
                {cookError}
              </div>
            )}
          </div>
        ) : (
          <p className="text-center text-[18px] text-[var(--muted)]">
            Inga steg inlagda i det här receptet ännu.
          </p>
        )}
      </div>

      {/* Aktiv timer-docka */}
      {timers.length > 0 && (
        <div className="border-t border-[var(--line)] bg-[var(--surface)] px-4 py-2.5">
          <div className="mx-auto flex max-w-2xl gap-2 overflow-x-auto pb-0.5">
            {timers.map((timer) => (
              <div
                key={timer.id}
                className={`flex shrink-0 items-center gap-2 rounded-2xl border px-3 py-2 ${
                  timer.finished
                    ? 'animate-pulse border-[var(--acc)] bg-[var(--acc)] text-[var(--acc-ink)]'
                    : 'border-[var(--line2)] bg-[var(--bg)] text-[var(--ink)]'
                }`}
              >
                {timer.finished ? (
                  <Bell size={16} className="shrink-0" />
                ) : (
                  <Timer size={16} className="shrink-0 text-[var(--acc)]" />
                )}
                <div className="leading-tight">
                  <div className="font-mono text-[17px] font-bold">
                    {timer.finished ? 'KLAR!' : formatCountdown(timer.remainingSeconds)}
                  </div>
                  <div className="max-w-[140px] truncate text-[11px] opacity-80">
                    {timer.label}
                  </div>
                </div>

                {!timer.finished && (
                  <button
                    type="button"
                    aria-label={timer.running ? 'Pausa timer' : 'Starta timer'}
                    onClick={() => toggleTimerRunning(timer.id)}
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--surface2)] text-[var(--ink)]"
                  >
                    {timer.running ? <Pause size={14} /> : <Play size={14} />}
                  </button>
                )}

                <button
                  type="button"
                  aria-label="Lägg till 1 minut"
                  onClick={() => addOneMinute(timer.id)}
                  className={`h-8 rounded-full px-2 text-[12px] font-bold ${
                    timer.finished
                      ? 'bg-white/20 text-white'
                      : 'bg-[var(--surface2)] text-[var(--ink)]'
                  }`}
                >
                  +1m
                </button>

                <button
                  type="button"
                  aria-label="Ta bort timer"
                  onClick={() => removeTimer(timer.id)}
                  className={`flex h-8 w-8 items-center justify-center rounded-full ${
                    timer.finished
                      ? 'bg-white/20 text-white'
                      : 'text-[var(--muted)] hover:bg-[var(--surface2)]'
                  }`}
                >
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Bottennavigering */}
      <footer className="border-t border-[var(--line)] bg-[var(--surface)] px-4 pt-3 pb-5">
        <div className="mx-auto grid max-w-2xl grid-cols-2 gap-3">
          <button
            type="button"
            disabled={isFirst}
            onClick={goPrev}
            className="flex h-14 items-center justify-center gap-1.5 rounded-full border border-[var(--line2)] bg-[var(--bg)] text-[16px] font-semibold text-[var(--ink)] disabled:opacity-35"
          >
            <ChevronLeft size={20} />
            Föregående
          </button>

          {isLast ? (
            <button
              type="button"
              disabled={finishing}
              onClick={() => void handleFinishAndLog()}
              className="flex h-14 items-center justify-center gap-2 rounded-full bg-[var(--herb)] px-4 text-[15px] font-bold text-white disabled:opacity-60"
            >
              <Check size={19} strokeWidth={2.8} />
              {finishedLogged
                ? 'Loggad idag!'
                : finishing
                  ? 'Loggar...'
                  : 'Klar – logga idag'}
            </button>
          ) : (
            <button
              type="button"
              onClick={goNext}
              className="flex h-14 items-center justify-center gap-1.5 rounded-full bg-[var(--acc)] text-[16px] font-bold text-[var(--acc-ink)]"
            >
              Nästa steg
              <ChevronRight size={20} />
            </button>
          )}
        </div>
      </footer>

      {/* Snabb ingredienspanel */}
      {ingredientsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Ingredienser"
          className="fixed inset-0 z-50 flex justify-end bg-black/45"
          onClick={() => setIngredientsOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-sm flex-col bg-[var(--surface)] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--line)] px-5 py-4">
              <div>
                <h2 className="font-serif-editorial text-[24px] leading-tight font-medium text-[var(--ink)]">
                  Ingredienser
                </h2>
                <p className="text-[12px] font-semibold text-[var(--muted)]">
                  {servings} {servings === 1 ? 'portion' : 'portioner'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Stäng ingredienser"
                onClick={() => setIngredientsOpen(false)}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--surface2)] text-[var(--ink)]"
              >
                <X size={19} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-3">
              {renderedGroups.map((group, groupIndex) => (
                <div key={`${group.title ?? 'main'}-${groupIndex}`} className="mb-3">
                  {group.title && (
                    <div className="pt-2 pb-1 text-[12px] font-bold tracking-[0.08em] text-[var(--acc-text)] uppercase">
                      {group.title}
                    </div>
                  )}
                  {group.items.map(({ ing, formatted }) => {
                    const checked = checkedIds.has(ing.id);
                    const hasQty = Boolean(formatted.amountText);
                    return (
                      <button
                        key={ing.id}
                        type="button"
                        onClick={() => onToggleIngredient(ing.id)}
                        className={`flex w-full items-baseline gap-2.5 border-b border-dashed border-[var(--line2)] py-2.5 text-left text-[15px] last:border-b-0 ${
                          checked ? 'opacity-45 line-through' : ''
                        }`}
                      >
                        <span
                          className={`flex h-5 w-5 shrink-0 translate-y-0.5 items-center justify-center rounded-md border-[1.5px] ${
                            checked
                              ? 'border-[var(--herb)] bg-[var(--herb)] text-white'
                              : 'border-[var(--line2)]'
                          }`}
                        >
                          {checked && <Check size={12} strokeWidth={3} />}
                        </span>
                        <span className="min-w-0 flex-1">
                          {hasQty && (
                            <strong className="mr-1.5">
                              {formatted.approx ? '≈' : ''}
                              {formatted.amountText}
                              {formatted.unitText ? ` ${formatted.unitText}` : ''}
                            </strong>
                          )}
                          <span>{ing.item}</span>
                          {ing.note && (
                            <span className="text-[var(--muted)]">, {ing.note}</span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
