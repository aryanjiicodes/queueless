import { useState, type ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import {
  CAMPUS_STANDARD_SLUGS,
  FOOD_OUTLET_SLUGS,
  getServiceMeta,
} from '../../lib/constants';
import type { ConnectionHealth, Profile, StaffServiceMetrics } from '../../lib/types';
import { QueuelessLogo } from '../brand/QueuelessLogo';
import { ActionButton } from '../ui/ActionButton';
import { StatusPill, type StatusVariant } from '../ui/StatusPill';
import { ProfileMenu } from './ProfileMenu';

interface StaffShellProps {
  profile: Profile | null;
  connection: ConnectionHealth;
  metricsList?: StaffServiceMetrics[];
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

function SidebarServiceLink({
  item,
  onNavigate,
}: {
  item: StaffServiceMetrics;
  onNavigate?: () => void;
}) {
  const meta = getServiceMeta(item.service.slug);

  return (
    <NavLink
      to={`/staff/queue/${item.service.slug}`}
      onClick={onNavigate}
      className={({ isActive }) =>
        `min-h-[44px] px-gutter-md rounded-md text-label-md flex items-center justify-between gap-gutter-sm transition-colors duration-state-change ${
          isActive
            ? 'bg-primary-tint text-on-primary-tint font-headline'
            : 'text-on-surface-muted hover:bg-surface-container hover:text-on-surface font-label'
        }`
      }
    >
      <span className="flex items-center gap-gutter-sm min-w-0">
        <span className="material-symbols-outlined text-[18px] shrink-0" aria-hidden="true">
          {meta.icon}
        </span>
        <span className="truncate">{item.service.name}</span>
      </span>
      <span
        className={`px-gutter-xs py-0.5 rounded-xs font-label text-label-sm tabular-nums shrink-0 ${
          item.waiting_count > 0
            ? 'bg-primary text-on-primary'
            : 'bg-surface-container text-on-surface-muted'
        }`}
      >
        {item.waiting_count}
      </span>
    </NavLink>
  );
}

export function StaffShell({
  profile,
  connection,
  metricsList = [],
  onSignOut,
  children,
}: StaffShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  const campusServices = metricsList.filter((m) =>
    CAMPUS_STANDARD_SLUGS.includes(m.service.slug),
  );
  const foodOutlets = metricsList.filter((m) =>
    FOOD_OUTLET_SLUGS.includes(m.service.slug),
  );

  function renderNavContent(onNavigate?: () => void) {
    return (
      <nav aria-label="Staff navigation" className="flex flex-col gap-gutter-lg">
        <div className="flex flex-col gap-gutter-xs">
          <NavLink
            to="/staff"
            end
            onClick={onNavigate}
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
        </div>

        {campusServices.length > 0 ? (
          <div className="flex flex-col gap-gutter-xs">
            <p className="px-gutter-md font-label text-[11px] uppercase tracking-wider text-on-surface-muted">
              Campus Services
            </p>
            {campusServices.map((item) => (
              <SidebarServiceLink
                key={item.service.id}
                item={item}
                onNavigate={onNavigate}
              />
            ))}
          </div>
        ) : null}

        {foodOutlets.length > 0 ? (
          <div className="flex flex-col gap-gutter-xs">
            <p className="px-gutter-md font-label text-[11px] uppercase tracking-wider text-on-surface-muted">
              Food Outlets
            </p>
            {foodOutlets.map((item) => (
              <SidebarServiceLink
                key={item.service.id}
                item={item}
                onNavigate={onNavigate}
              />
            ))}
          </div>
        ) : null}
      </nav>
    );
  }

  return (
    <div className="min-h-screen bg-surface text-on-surface flex flex-col lg:flex-row">
      {/* Desktop Persistent Sidebar */}
      <aside className="hidden lg:flex w-[248px] shrink-0 min-h-screen bg-surface-card border-r border-border-subtle p-gutter-lg flex-col justify-between sticky top-0 max-h-screen overflow-y-auto">
        <div className="flex flex-col gap-gutter-lg">
          <div className="flex flex-col gap-gutter-sm">
            <QueuelessLogo />
            <span className="self-start px-gutter-sm py-gutter-xs rounded-xs bg-surface-container text-on-surface-muted font-label text-label-sm">
              Staff workspace
            </span>
          </div>

          {renderNavContent()}
        </div>

        <div className="pt-gutter-md mt-gutter-md border-t border-border-subtle flex flex-col gap-gutter-sm">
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
      <header className="lg:hidden px-page-x py-gutter-sm flex items-center justify-between bg-surface-card border-b border-border-subtle sticky top-0 z-20">
        <div className="flex items-center gap-gutter-xs">
          <button
            type="button"
            aria-label="Open staff navigation"
            onClick={() => setDrawerOpen(true)}
            className="w-[44px] h-[44px] -ml-2 rounded text-on-surface inline-flex items-center justify-center hover:bg-surface-container"
          >
            <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
              menu
            </span>
          </button>
          <QueuelessLogo />
        </div>
        <div className="flex items-center gap-gutter-xs">
          <StatusPill variant={CONNECTION_MAP[connection]} compact />
          <ProfileMenu profile={profile} onSignOut={onSignOut} />
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      {drawerOpen ? (
        <div
          className="fixed inset-0 z-40 bg-on-surface/40 lg:hidden flex"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <aside className="w-[280px] max-w-[85vw] h-full bg-surface-card border-r border-border-subtle p-gutter-lg flex flex-col justify-between overflow-y-auto">
            <div className="flex flex-col gap-gutter-lg">
              <div className="flex items-center justify-between">
                <QueuelessLogo />
                <button
                  type="button"
                  aria-label="Close navigation"
                  onClick={() => setDrawerOpen(false)}
                  className="w-[44px] h-[44px] rounded text-on-surface-muted inline-flex items-center justify-center hover:bg-surface-container"
                >
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                    close
                  </span>
                </button>
              </div>
              {renderNavContent(() => setDrawerOpen(false))}
            </div>

            <div className="pt-gutter-md mt-gutter-md border-t border-border-subtle flex flex-col gap-gutter-sm">
              <p className="font-headline text-label-md text-on-surface truncate">
                {profile?.display_name ?? 'Counter Staff'}
              </p>
              <ActionButton
                variant="ghost"
                icon="logout"
                onClick={() => {
                  setDrawerOpen(false);
                  void onSignOut();
                }}
                className="w-full justify-start bg-surface-container text-on-surface-muted"
              >
                Sign out
              </ActionButton>
            </div>
          </aside>
        </div>
      ) : null}

      <main className="flex-1 p-page-x lg:p-gutter-xl flex flex-col gap-gutter-lg max-w-[1280px] w-full mx-auto">
        {children}
      </main>
    </div>
  );
}
