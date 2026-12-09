import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { QueuelessLogo } from '../brand/QueuelessLogo';
import { ActionButton } from '../ui/ActionButton';
import { StatusPill, type StatusVariant } from '../ui/StatusPill';
import { ProfileMenu } from './ProfileMenu';
import type { ConnectionHealth, Profile } from '../../lib/types';

interface StaffShellProps {
  profile: Profile | null;
  connection: ConnectionHealth;
  onSignOut: () => Promise<void>;
  children: ReactNode;
}

const CONNECTION_MAP: Record<ConnectionHealth, StatusVariant> = {
  live: 'live',
  polling: 'polling',
  reconnecting: 'reconnecting',
  offline: 'offline',
};

function getInitials(name: string | undefined): string {
  if (!name) return 'ST';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function StaffShell({ profile, connection, onSignOut, children }: StaffShellProps) {
  return (
    <div className="min-h-screen bg-surface text-on-surface flex flex-col lg:flex-row">
      {/* Desktop Persistent Sidebar */}
      <aside className="hidden lg:flex w-[240px] shrink-0 min-h-screen bg-surface-card border-r border-border-subtle p-gutter-lg flex-col justify-between sticky top-0">
        <div className="flex flex-col gap-gutter-xl">
          <div className="flex flex-col gap-gutter-sm">
            <QueuelessLogo />
            <span className="self-start px-gutter-sm py-gutter-xs rounded-xs bg-surface-container text-on-surface-muted font-label text-label-sm">
              Staff workspace
            </span>
          </div>

          <nav aria-label="Staff navigation" className="flex flex-col gap-gutter-xs">
            <NavLink
              to="/staff"
              end
              className={({ isActive }) =>
                `min-h-[44px] px-gutter-md rounded-md text-label-lg flex items-center gap-gutter-sm ${
                  isActive
                    ? 'bg-primary-tint text-on-primary-tint font-headline'
                    : 'text-on-surface-muted hover:bg-surface-container hover:text-on-surface font-label'
                }`
              }
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                dashboard
              </span>
              <span>Overview</span>
            </NavLink>
            <NavLink
              to="/staff/queue/library"
              className={({ isActive }) =>
                `min-h-[44px] px-gutter-md rounded-md text-label-lg flex items-center gap-gutter-sm ${
                  isActive
                    ? 'bg-primary-tint text-on-primary-tint font-headline'
                    : 'text-on-surface-muted hover:bg-surface-container hover:text-on-surface font-label'
                }`
              }
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                view_list
              </span>
              <span>Live Queues</span>
            </NavLink>
            <span
              aria-disabled="true"
              title="Canteen QR unlocks in Slice 3"
              className="min-h-[44px] px-gutter-md rounded-md text-on-surface-muted/60 font-label text-label-lg flex items-center justify-between gap-gutter-sm cursor-not-allowed"
            >
              <span className="flex items-center gap-gutter-sm">
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  qr_code_2
                </span>
                <span>Canteen QR</span>
              </span>
              <span className="px-gutter-xs py-0.5 rounded-xs bg-surface-container text-label-sm">
                Slice 3
              </span>
            </span>
          </nav>
        </div>

        <div className="pt-gutter-md border-t border-border-subtle flex flex-col gap-gutter-sm">
          <div className="flex items-center gap-gutter-sm">
            <span className="w-9 h-9 rounded-full bg-primary text-on-primary font-headline text-label-md flex items-center justify-center shrink-0">
              {getInitials(profile?.display_name)}
            </span>
            <div className="min-w-0">
              <p className="font-headline text-label-md text-on-surface truncate">
                {profile?.display_name ?? 'Counter Staff'}
              </p>
              <p className="font-body text-label-sm text-on-surface-muted truncate">
                Counter Staff{profile?.is_demo ? ' · Demo' : ''}
              </p>
            </div>
          </div>
          <ActionButton
            variant="ghost"
            icon="logout"
            onClick={() => void onSignOut()}
            className="w-full justify-start bg-surface-container text-on-surface-muted"
          >
            Sign out
          </ActionButton>
        </div>
      </aside>

      {/* Mobile Compact Staff Header */}
      <header className="lg:hidden px-page-x pt-gutter-md pb-gutter-sm flex flex-col gap-gutter-sm bg-surface-card border-b border-border-subtle sticky top-0 z-20">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-gutter-sm">
            <QueuelessLogo />
            <span className="px-gutter-xs py-0.5 rounded-xs bg-surface-container text-on-surface-muted font-label text-label-sm">
              Staff
            </span>
          </div>
          <div className="flex items-center gap-gutter-xs">
            <StatusPill variant={CONNECTION_MAP[connection]} compact />
            <ProfileMenu profile={profile} onSignOut={onSignOut} />
          </div>
        </div>

        <nav aria-label="Staff navigation" className="grid grid-cols-3 gap-gutter-xs">
          <NavLink
            to="/staff"
            end
            className={({ isActive }) =>
              `min-h-[44px] rounded-sm text-label-sm flex items-center justify-center gap-1 ${
                isActive
                  ? 'bg-primary-tint text-on-primary-tint font-headline'
                  : 'text-on-surface-muted hover:bg-surface-container font-label'
              }`
            }
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              dashboard
            </span>
            <span>Overview</span>
          </NavLink>
          <NavLink
            to="/staff/queue/library"
            className={({ isActive }) =>
              `min-h-[44px] rounded-sm text-label-sm flex items-center justify-center gap-1 ${
                isActive
                  ? 'bg-primary-tint text-on-primary-tint font-headline'
                  : 'text-on-surface-muted hover:bg-surface-container font-label'
              }`
            }
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              view_list
            </span>
            <span>Live Queues</span>
          </NavLink>
          <span
            aria-disabled="true"
            className="min-h-[44px] rounded-sm text-on-surface-muted/60 font-label text-label-sm flex items-center justify-center gap-1 cursor-not-allowed"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              qr_code_2
            </span>
            <span>QR (Slice 3)</span>
          </span>
        </nav>
      </header>

      <main className="flex-1 p-page-x lg:p-gutter-xl flex flex-col gap-gutter-lg max-w-[1200px] w-full mx-auto">
        {children}
      </main>
    </div>
  );
}
