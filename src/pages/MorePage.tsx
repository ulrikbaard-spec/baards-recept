import { LogOut, Users } from 'lucide-react';
import { ALLOWED_MEMBERS, FAMILY_NAME } from '@/config/family';
import { useAuth } from '@/hooks/useAuth';
import {
  usePreferences,
  type ThemePreference,
  type UnitPreference,
} from '@/hooks/usePreferences';

const UNIT_OPTIONS: readonly { value: UnitPreference; label: string }[] = [
  { value: 'metric', label: 'Metriskt (dl, msk, g)' },
  { value: 'us', label: 'US (cups, oz, °F)' },
];

const THEME_OPTIONS: readonly { value: ThemePreference; label: string }[] = [
  { value: 'light', label: 'Ljust' },
  { value: 'dark', label: 'Mörkt' },
  { value: 'system', label: 'System' },
];

export function MorePage() {
  const { member, isLiveSupabase, signOut } = useAuth();
  const { units, theme, setUnits, setTheme } = usePreferences();

  return (
    <div className="px-5 pt-10">
      <h1 className="font-serif-editorial text-[36px] leading-[1.08] font-medium tracking-[-0.015em] text-[var(--ink)]">
        Mer
      </h1>

      <section className="mt-5">
        <div className="mb-2 flex items-center gap-2 text-[14px] font-bold text-[var(--ink)]">
          <Users size={16} className="text-[var(--muted)]" />
          <span>{FAMILY_NAME}</span>
        </div>
        <div className="linne-shadow rounded-[22px] bg-[var(--surface)] px-4 py-1">
          {ALLOWED_MEMBERS.map((m) => {
            const isCurrent = m.email === member?.email;
            return (
              <div
                key={m.email}
                className="flex min-h-[62px] items-center gap-3 border-b border-[var(--line)] last:border-b-0"
              >
                <span
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[15px] font-bold text-[#2A211B]"
                  style={{ backgroundColor: m.avatarBg }}
                >
                  {m.initial}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[16px] font-semibold text-[var(--ink)]">{m.name}</div>
                  <div className="truncate text-[13px] text-[var(--muted)]">{m.email}</div>
                </div>
                {isCurrent && (
                  <span className="rounded-full bg-[var(--herb-soft)] px-2.5 py-1 text-[12px] font-bold text-[var(--herb-text)]">
                    Inloggad
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className="mt-6">
        <div className="mb-2 text-[14px] font-bold text-[var(--ink)]">Standardmått</div>
        <div className="grid grid-cols-2 gap-1 rounded-[20px] bg-[var(--surface2)] p-1">
          {UNIT_OPTIONS.map((opt) => {
            const active = units === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setUnits(opt.value)}
                className={`h-11 rounded-[16px] px-2 text-[14px] font-semibold transition-colors ${
                  active
                    ? 'bg-[var(--surface)] text-[var(--ink)] linne-shadow'
                    : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </section>

      <section className="mt-5">
        <div className="mb-2 text-[14px] font-bold text-[var(--ink)]">Utseende</div>
        <div className="grid grid-cols-3 gap-1 rounded-[20px] bg-[var(--surface2)] p-1">
          {THEME_OPTIONS.map((opt) => {
            const active = theme === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setTheme(opt.value)}
                className={`h-11 rounded-[16px] text-[15px] font-semibold transition-colors ${
                  active
                    ? 'bg-[var(--surface)] text-[var(--ink)] linne-shadow'
                    : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </section>

      <section className="mt-6">
        <div className="mb-2 text-[14px] font-bold text-[var(--ink)]">Konto</div>
        <div className="linne-shadow overflow-hidden rounded-[22px] bg-[var(--surface)]">
          <div className="border-b border-[var(--line)] px-4 py-3.5">
            <div className="text-[15px] font-semibold text-[var(--ink)]">
              {member?.name} ({member?.email})
            </div>
            <div className="mt-0.5 text-[13px] text-[var(--muted)]">
              {isLiveSupabase
                ? 'Ansluten till Supabase EU'
                : 'Lokalt förhandsvisningsläge (ingen .env ännu)'}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void signOut()}
            className="flex h-14 w-full items-center gap-2.5 px-4 text-left text-[16px] font-semibold text-[var(--danger)] transition-colors hover:bg-[var(--surface2)]"
          >
            <LogOut size={18} />
            Logga ut
          </button>
        </div>
      </section>

      <p className="mt-7 text-center text-[13px] text-[var(--muted)]">Baards recept · Steg 1</p>
    </div>
  );
}
