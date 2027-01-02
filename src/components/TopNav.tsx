import { Lock, LogOut, User as UserIcon } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { AppTab, MarketSessionSummary } from '../types';

interface TopNavProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  user: User | null;
  authLoading: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onLockApp?: () => void;
  openPositionsCount: number;
  unreadAlertsCount: number;
  aiActive?: boolean;
  marketStatus?: MarketSessionSummary | null;
}

const NAV_ITEMS: Array<{ id: AppTab; label: string }> = [
  { id: 'scanner', label: 'Stocks' },
  { id: 'chart', label: 'Live Chart' },
  { id: 'portfolio', label: 'My Trades' },
  { id: 'alerts', label: 'Alerts' },
];

export function TopNav({
  activeTab,
  onTabChange,
  user,
  authLoading,
  onSignIn,
  onSignOut,
  onLockApp,
  openPositionsCount,
  unreadAlertsCount,
  aiActive = false,
  marketStatus = null,
}: TopNavProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-zinc-800 bg-[#09090B]/95 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[1600px] items-center justify-between gap-4 px-4 sm:gap-8 sm:px-6">
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onTabChange('scanner')}
            className="text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-300 rounded-sm"
          >
            Balt Trading
          </button>
          {marketStatus && (
            <span
              title={
                marketStatus.nextOpenText
                  ? `${marketStatus.detail} · ${marketStatus.nextOpenText}`
                  : marketStatus.detail
              }
              className={`hidden md:inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide whitespace-nowrap ${
                marketStatus.anyRegularOpen
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  : marketStatus.anyOpen
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                  : 'border-red-500/40 bg-red-500/10 text-red-300'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  marketStatus.anyRegularOpen
                    ? 'bg-emerald-400'
                    : marketStatus.anyOpen
                    ? 'bg-amber-400'
                    : 'bg-red-400'
                }`}
              />
              {marketStatus.label}
            </span>
          )}
        </div>

        <nav className="flex items-center gap-4 overflow-x-auto sm:gap-7" aria-label="Primary">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            const suffix =
              item.id === 'portfolio' && openPositionsCount > 0
                ? ` (${openPositionsCount})`
                : item.id === 'alerts' && unreadAlertsCount > 0
                ? ` (${unreadAlertsCount})`
                : '';
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                className={`relative py-4 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-300 rounded-sm ${
                  active ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  {item.id === 'portfolio' && aiActive && (
                    <span
                      aria-label="AI Trading active"
                      className="h-1.5 w-1.5 rounded-full bg-emerald-400"
                    />
                  )}
                  <span>{item.label}</span>
                </span>
                {suffix && (
                  <span className="ml-0.5 font-mono text-xs tabular-nums text-zinc-300">
                    {suffix}
                  </span>
                )}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-0.5 bg-white"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          {onLockApp && (
            <button
              type="button"
              onClick={onLockApp}
              title="Lock app (require PIN)"
              aria-label="Lock app"
              className="flex h-8 w-8 items-center justify-center rounded-md border border-zinc-700 bg-zinc-900 text-zinc-300 transition-colors hover:border-zinc-500 hover:text-white shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-300"
            >
              <Lock className="h-3.5 w-3.5" />
            </button>
          )}
          {authLoading ? (
            <div className="h-8 w-20 animate-pulse rounded-md bg-zinc-800" />
          ) : user ? (
            <button
              type="button"
              onClick={onSignOut}
              title={`Signed in as ${user.email || 'user'} — Click to sign out`}
              className="flex items-center gap-2 rounded-md border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-zinc-500 hover:text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-300"
            >
              <UserIcon className="h-3.5 w-3.5 text-zinc-400" />
              <span className="max-w-[110px] truncate hidden sm:inline">
                {user.displayName?.split(' ')[0] || 'Account'}
              </span>
              <LogOut className="h-3.5 w-3.5 text-zinc-400" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="rounded-md bg-white px-3.5 py-1.5 text-xs font-semibold text-black transition-colors hover:bg-zinc-200 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-300"
            >
              Sign in
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
