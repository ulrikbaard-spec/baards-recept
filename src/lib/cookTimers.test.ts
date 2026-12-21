import { describe, expect, it } from 'vitest';
import { extractStepTimers, formatCountdown } from './cookTimers';

describe('cookTimers', () => {
  it('hittar minuter, intervall, kombinerade timmar, decimaler och sekunder', () => {
    expect(extractStepTimers('Låt sjuda i 15 min under lock.')).toMatchObject([
      { seconds: 900, label: '15 min' },
    ]);

    expect(extractStepTimers('Grädda i 20–25 minuter i 200 °C.')).toMatchObject([
      { seconds: 1200, label: '20 min (20–25 min)' },
    ]);

    expect(
      extractStepTimers('Koka i 1 timme och 15 min tills köttet är mört.')
    ).toMatchObject([{ seconds: 4500, label: '1 tim 15 min' }]);

    expect(extractStepTimers('Låt degen jäsa i 1,5 tim.')).toMatchObject([
      { seconds: 5400, label: '1 tim 30 min' },
    ]);

    expect(extractStepTimers('Vispa kraftigt i 45 sek.')).toMatchObject([
      { seconds: 45, label: '45 sek' },
    ]);

    expect(extractStepTimers('Simmer for 10-15 mins, then rest 2 min.')).toMatchObject([
      { seconds: 600, label: '10 min (10–15 min)' },
      { seconds: 120, label: '2 min' },
    ]);
  });

  it('ignorerar temperaturer/vanliga tal och använder fallback-tid vid behov', () => {
    expect(extractStepTimers('Sätt ugnen på 200 °C för 4 portioner.')).toEqual([]);
    expect(extractStepTimers('Låt stå tills klart.', 12)).toMatchObject([
      { seconds: 720, label: '12 min' },
    ]);
  });

  it('formaterar nedräkning korrekt som MM:SS och H:MM:SS', () => {
    expect(formatCountdown(-5)).toBe('00:00');
    expect(formatCountdown(0)).toBe('00:00');
    expect(formatCountdown(65)).toBe('01:05');
    expect(formatCountdown(599)).toBe('09:59');
    expect(formatCountdown(3661)).toBe('1:01:01');
  });
});
