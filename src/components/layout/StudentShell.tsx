import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { QueuelessLogo } from '../brand/QueuelessLogo';
import { StatusPill, type StatusVariant } from '../ui/StatusPill';
import { ProfileMenu } from './ProfileMenu';
import type { ConnectionHealth, Profile } from '../../lib/types';

interface StudentShellProps {
  profile: Profile | null;
  connection: ConnectionHealth;
  onRefresh: () => void;
  refreshing?: boolean;
  onSignOut: () => Promise<void>;
  children: ReactNode;
}

const CONNECTION_MAP: Record<ConnectionHealth, StatusVariant> = {
  live: 'live',
  polling: 'polling',
  reconnecting: 'reconnecting',
  offline: 'offline',
};

export function StudentShell({
  profile,
  connection,
  onRefresh,
  refreshing = false,
  onSignOut,
  children,
}: StudentShellProps) {
  return (
    <div className="min-h-screen bg-surface text-on-surface flex flex-col">
      <div className="min-h-screen w-full max-w-[390px] sm:max-w-[540px] mx-auto bg-surface flex flex-col justify-between relative">
        <header className="px-page-x pt-gutter-md pb-gutter-sm flex items-center justify-between bg-surface-card border-b border-border-subtle sticky top-0 z-20">
          <QueuelessLogo />
          <div className="flex items-center gap-gutter-xs">
            <StatusPill variant={CONNECTION_MAP[connection]} />
            <button
              type="button"
              aria-label="Refresh queue status"
              onClick={onRefresh}
              disabled={refreshing}
              className="w-[44px] h-[44px] rounded text-on-surface-muted inline-flex items-center justify-center hover:bg-surface-container hover:text-on-surface"
            >
              <span
                className={`material-symbols-outlined text-[18px] ${refreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              >
                refresh
              </span>
            </button>
            <ProfileMenu profile={profile} onSignOut={onSignOut} />
          </div>
        </header>

        <main className="flex-1 px-page-x pt-gutter-lg pb-28 flex flex-col gap-gutter-lg">
          {children}
        </main>

        <nav
          aria-label="Primary navigation"
          className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[390px] sm:max-w-[540px] bg-surface-card border-t border-border-subtle px-gutter-xl pt-gutter-sm pb-gutter-lg z-20"
        >
          <div className="grid grid-cols-2 gap-gutter-sm">
            <NavLink
              to="/student"
              end
              className={({ isActive }) =>
                `min-h-[44px] rounded-md flex items-center justify-center gap-gutter-sm ${
                  isActive
                    ? 'bg-primary-tint text-on-primary-tint font-headline'
                    : 'text-on-surface-muted hover:bg-surface-container font-label'
                }`
              }
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                home
              </span>
              <span className="text-label-md">Home</span>
            </NavLink>
            <NavLink
              to="/student/token"
              className={({ isActive }) =>
                `min-h-[44px] rounded-md flex items-center justify-center gap-gutter-sm ${
                  isActive
                    ? 'bg-primary-tint text-on-primary-tint font-headline'
                    : 'text-on-surface-muted hover:bg-surface-container font-label'
                }`
              }
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                confirmation_number
              </span>
              <span className="text-label-md">My Token</span>
            </NavLink>
          </div>
        </nav>
      </div>
    </div>
  );
}
