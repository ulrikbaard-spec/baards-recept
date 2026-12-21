export interface DetectedTimer {
  seconds: number;
  label: string;
  rawText: string;
}

function parseLocaleDecimal(raw: string): number {
  return Number(raw.trim().replace(',', '.'));
}

function formatDurationLabel(totalSeconds: number): string {
  const safe = Math.max(1, Math.round(totalSeconds));
  if (safe < 60) return `${safe} sek`;
  const totalMinutes = Math.round(safe / 60);
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins > 0 ? `${hours} tim ${mins} min` : `${hours} tim`;
}

function overlapsRange(
  start: number,
  end: number,
  ranges: Array<[number, number]>
): boolean {
  return ranges.some(([rStart, rEnd]) => start < rEnd && end > rStart);
}

export function extractStepTimers(
  instruction: string,
  fallbackDurationMinutes?: number | null
): DetectedTimer[] {
  const results: DetectedTimer[] = [];
  const usedRanges: Array<[number, number]> = [];
  const seenSeconds = new Set<number>();

  const pushTimer = (
    seconds: number,
    rawText: string,
    start: number,
    end: number,
    customLabel?: string
  ) => {
    const rounded = Math.round(seconds);
    if (!Number.isFinite(rounded) || rounded <= 0) return;
    if (overlapsRange(start, end, usedRanges)) return;
    usedRanges.push([start, end]);
    if (seenSeconds.has(rounded)) return;
    seenSeconds.add(rounded);
    results.push({
      seconds: rounded,
      label: customLabel ?? formatDurationLabel(rounded),
      rawText: rawText.trim(),
    });
  };

  // 1. Kombinerade timmar + minuter (t.ex. "1 timme och 15 min", "1 h 30 min")
  const hoursAndMinsRegex =
    /\b(\d+(?:[.,]\d+)?)\s*(?:timmar|timme|tim|hours|hour|hr|hrs|h)\s*(?:och|and)?\s*(\d+)\s*(?:minuter|minut|mins|min|m)\b/gi;
  for (const match of instruction.matchAll(hoursAndMinsRegex)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    const h = parseLocaleDecimal(match[1]);
    const m = Number(match[2]);
    const totalSec = h * 3600 + m * 60;
    pushTimer(totalSec, match[0], start, end);
  }

  // 2. Enkla timmar eller intervall i timmar (t.ex. "1,5 tim", "2 timmar", "1–2 h")
  const hoursRegex =
    /\b(\d+(?:[.,]\d+)?)(?:\s*[–-]\s*(\d+(?:[.,]\d+)?))?\s*(?:timmar|timme|tim|hours|hour|hr|hrs|h)\b/gi;
  for (const match of instruction.matchAll(hoursRegex)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    const first = parseLocaleDecimal(match[1]);
    const second = match[2] ? parseLocaleDecimal(match[2]) : null;
    const sec = first * 3600;
    const label =
      second !== null
        ? `${formatDurationLabel(sec)} (${match[0].trim()})`
        : formatDurationLabel(sec);
    pushTimer(sec, match[0], start, end, label);
  }

  // 3. Minuter eller intervall (t.ex. "15 min", "20–25 minuter", "10-15 mins")
  const minutesRegex =
    /\b(\d+(?:[.,]\d+)?)(?:\s*[–-]\s*(\d+(?:[.,]\d+)?))?\s*(?:minuter|minut|mins|min|m)\b/gi;
  for (const match of instruction.matchAll(minutesRegex)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    const first = parseLocaleDecimal(match[1]);
    const second = match[2] ? parseLocaleDecimal(match[2]) : null;
    const sec = first * 60;
    const label =
      second !== null
        ? `${formatDurationLabel(sec)} (${match[1]}–${match[2]} min)`
        : formatDurationLabel(sec);
    pushTimer(sec, match[0], start, end, label);
  }

  // 4. Sekunder (t.ex. "30 sek", "45 sekunder")
  const secondsRegex =
    /\b(\d+)(?:\s*[–-]\s*(\d+))?\s*(?:sekunder|sekund|seconds|second|secs|sek|sec|s)\b/gi;
  for (const match of instruction.matchAll(secondsRegex)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    const first = Number(match[1]);
    const second = match[2] ? Number(match[2]) : null;
    const label =
      second !== null ? `${first} sek (${first}–${second} sek)` : `${first} sek`;
    pushTimer(first, match[0], start, end, label);
  }

  if (
    results.length === 0 &&
    typeof fallbackDurationMinutes === 'number' &&
    Number.isFinite(fallbackDurationMinutes) &&
    fallbackDurationMinutes > 0
  ) {
    const sec = Math.round(fallbackDurationMinutes * 60);
    results.push({
      seconds: sec,
      label: formatDurationLabel(sec),
      rawText: `${fallbackDurationMinutes} min`,
    });
  }

  return results;
}

export function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = clamped % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

let sharedAudioCtx: AudioContext | null = null;

function getOrCreateAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

export function primeTimerAudio(): void {
  try {
    const ctx = getOrCreateAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume();
    }
  } catch {
    // Ignorera ljudfel
  }
}

export function playKitchenTimerChime(): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([220, 100, 220, 100, 260]);
    }
  } catch {
    // Ignorera vibrationsfel
  }

  try {
    const ctx = getOrCreateAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const now = ctx.currentTime;
    const notes = [880, 1174.66, 1318.51];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.22);
      gain.gain.setValueAtTime(0.001, now + idx * 0.22);
      gain.gain.exponentialRampToValueAtTime(0.22, now + idx * 0.22 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.22 + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.22);
      osc.stop(now + idx * 0.22 + 0.6);
    });
  } catch {
    // Ignorera ljudfel i webbläsare utan Web Audio
  }
}
