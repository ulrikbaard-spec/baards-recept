import React from 'react';
import { NavLink } from 'react-router-dom';
import { BookOpen, CheckSquare, MoreHorizontal, Plus } from 'lucide-react';
import { useShoppingList } from '@/hooks/useShoppingList';

export function AppShell({ children }: { children: React.ReactNode }) {
  const { uncheckedCount } = useShoppingList();
  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)]">
      <main className="mx-auto w-full max-w-2xl pb-32">{children}</main>

      <nav
        aria-label="Huvudnavigation"
        className="fixed bottom-5 left-1/2 z-20 grid h-[68px] w-[calc(100%-28px)] max-w-[640px] -translate-x-1/2 grid-cols-4 items-center rounded-[24px] bg-[var(--nav)] px-2 shadow-[0_10px_30px_rgba(0,0,0,0.22)]"
      >
        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            `flex h-[58px] flex-col items-center justify-center gap-0.5 text-[12px] font-semibold transition-colors ${
              isActive ? 'text-[#FFFFFF]' : 'text-[var(--nav-muted)] hover:text-[#FFFFFF]'
            }`
          }
        >
          <BookOpen size={22} strokeWidth={1.8} />
          <span>Recept</span>
        </NavLink>

        <div className="flex justify-center">
          <NavLink
            to="/importera"
            className={({ isActive }) =>
              `flex h-12 items-center gap-1.5 rounded-[16px] bg-[var(--acc)] px-3.5 text-[14px] font-bold text-[var(--acc-ink)] transition-transform active:scale-95 ${
                isActive ? 'ring-2 ring-white/40' : ''
              }`
            }
          >
            <Plus size={19} strokeWidth={2.4} />
            <span>Importera</span>
          </NavLink>
        </div>

        <NavLink
          to="/inkopslista"
          className={({ isActive }) =>
            `relative flex h-[58px] flex-col items-center justify-center gap-0.5 text-[12px] font-semibold transition-colors ${
              isActive ? 'text-[#FFFFFF]' : 'text-[var(--nav-muted)] hover:text-[#FFFFFF]'
            }`
          }
        >
          <span className="relative">
            <CheckSquare size={22} strokeWidth={1.8} />
            {uncheckedCount > 0 && (
              <span className="absolute -top-1.5 -right-2.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--acc)] px-1 text-[10px] font-bold text-[var(--acc-ink)]">
                {uncheckedCount > 99 ? '99+' : uncheckedCount}
              </span>
            )}
          </span>
          <span>Inköpslista</span>
        </NavLink>

        <NavLink
          to="/mer"
          className={({ isActive }) =>
            `flex h-[58px] flex-col items-center justify-center gap-0.5 text-[12px] font-semibold transition-colors ${
              isActive ? 'text-[#FFFFFF]' : 'text-[var(--nav-muted)] hover:text-[#FFFFFF]'
            }`
          }
        >
          <MoreHorizontal size={22} strokeWidth={2} />
          <span>Mer</span>
        </NavLink>
      </nav>
    </div>
  );
}
