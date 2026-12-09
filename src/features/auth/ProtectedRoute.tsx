import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { QueuelessLogo } from '../../components/brand/QueuelessLogo';
import { ActionButton } from '../../components/ui/ActionButton';
import { ErrorAlert } from '../../components/ui/ErrorAlert';
import { getDefaultRouteForRole } from '../../lib/redirect';
import type { UserRole } from '../../lib/types';
import { useAuth } from './AuthContext';

interface ProtectedRouteProps {
  requiredRole: UserRole;
  children: ReactNode;
}

export function ProtectedRoute({ requiredRole, children }: ProtectedRouteProps) {
  const { session, profile, loading, missingProfile, authError, signOut, refreshProfile } =
    useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen bg-surface flex flex-col items-center justify-center p-gutter-xl gap-gutter-md">
        <QueuelessLogo />
        <p className="font-body text-body-sm text-on-surface-muted">Loading workspace…</p>
      </div>
    );
  }

  if (!session) {
    const target = `${location.pathname}${location.search}`;
    const encoded = encodeURIComponent(target);
    return <Navigate to={`/login?redirect=${encoded}`} replace />;
  }

  if (missingProfile || authError || !profile) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center p-gutter-xl">
        <div className="w-full max-w-[440px] rounded-lg bg-surface-card border border-border-subtle p-gutter-xl flex flex-col gap-gutter-md">
          <QueuelessLogo />
          <ErrorAlert
            title={missingProfile ? 'Account profile missing' : 'Profile lookup failed'}
            message={
              authError ??
              'Your account is signed in, but no Queueless profile record was found. Contact an administrator to provision your role.'
            }
          />
          <div className="grid grid-cols-2 gap-gutter-sm">
            <ActionButton variant="outline" onClick={() => void refreshProfile()}>
              Retry
            </ActionButton>
            <ActionButton variant="danger" icon="logout" onClick={() => void signOut()}>
              Sign out
            </ActionButton>
          </div>
        </div>
      </div>
    );
  }

  if (profile.role !== requiredRole) {
    return <Navigate to={getDefaultRouteForRole(profile.role)} replace />;
  }

  return <>{children}</>;
}
