import { Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { AuthProvider, useAuth } from './features/auth/AuthContext';
import { LoginPage } from './features/auth/LoginPage';
import { ProtectedRoute } from './features/auth/ProtectedRoute';
import { QueueManagerPage } from './features/staff/QueueManagerPage';
import { StaffDashboardPage } from './features/staff/StaffDashboardPage';
import { MyTokenPage } from './features/student/MyTokenPage';
import { StudentHomePage } from './features/student/StudentHomePage';
import { getDefaultRouteForRole } from './lib/redirect';

function RootRedirect() {
  const { session, profile, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center">
        <p className="font-body text-body-sm text-on-surface-muted">Loading…</p>
      </div>
    );
  }
  if (!session || !profile) {
    return <Navigate to="/login" replace />;
  }
  return <Navigate to={getDefaultRouteForRole(profile.role)} replace />;
}

export function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<RootRedirect />} />
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/student"
            element={
              <ProtectedRoute requiredRole="student">
                <StudentHomePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/student/token"
            element={
              <ProtectedRoute requiredRole="student">
                <MyTokenPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/staff"
            element={
              <ProtectedRoute requiredRole="staff">
                <StaffDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/staff/queue/:serviceSlug?"
            element={
              <ProtectedRoute requiredRole="staff">
                <QueueManagerPage />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </ErrorBoundary>
  );
}
