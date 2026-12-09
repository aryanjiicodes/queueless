import { useState } from 'react';
import { ActionButton } from '../ui/ActionButton';
import type { Profile } from '../../lib/types';

interface ProfileMenuProps {
  profile: Profile | null;
  onSignOut: () => Promise<void>;
}

function getInitials(name: string | undefined): string {
  if (!name) return 'QL';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function ProfileMenu({ profile, onSignOut }: ProfileMenuProps) {
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const initials = getInitials(profile?.display_name);
  const roleLabel = profile?.role === 'staff' ? 'Counter Staff' : 'Student';

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await onSignOut();
    } finally {
      setSigningOut(false);
      setOpen(false);
    }
  }

  return (
    <div className="relative">
      <button
        type="button"
        aria-label={`Profile menu: ${profile?.display_name ?? 'User'}`}
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="w-[44px] h-[44px] -mr-2 rounded-full flex items-center justify-center"
      >
        <span className="w-8 h-8 rounded-full bg-primary text-on-primary font-headline text-label-sm flex items-center justify-center">
          {initials}
        </span>
      </button>

      {open ? (
        <>
          <div
            className="fixed inset-0 z-30"
            aria-hidden="true"
            onClick={() => setOpen(false)}
          />
          <div
            role="menu"
            className="absolute right-0 mt-1 w-[220px] z-40 rounded-md bg-surface-card border border-border-subtle p-gutter-md flex flex-col gap-gutter-sm shadow-sm"
          >
            <div className="pb-gutter-sm border-b border-border-subtle">
              <p className="font-headline text-label-lg text-on-surface truncate">
                {profile?.display_name ?? 'Campus User'}
              </p>
              <p className="font-label text-label-sm text-on-surface-muted">
                {roleLabel}
                {profile?.is_demo ? ' · Demo' : ''}
              </p>
            </div>
            <ActionButton
              variant="outline"
              icon="logout"
              loading={signingOut}
              onClick={handleSignOut}
              className="w-full justify-start"
            >
              Sign out
            </ActionButton>
          </div>
        </>
      ) : null}
    </div>
  );
}
