import type { UserRole } from './types';

const ALLOWED_STUDENT_PREFIXES = ['/student'];
const ALLOWED_STAFF_PREFIXES = ['/staff'];

export function getDefaultRouteForRole(role: UserRole): string {
  return role === 'staff' ? '/staff' : '/student';
}

export function sanitizeInternalRedirect(
  rawRedirect: string | null | undefined,
  role: UserRole,
): string {
  const fallback = getDefaultRouteForRole(role);
  if (!rawRedirect) return fallback;

  const trimmed = rawRedirect.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return fallback;
  }

  const allowedPrefixes = role === 'staff' ? ALLOWED_STAFF_PREFIXES : ALLOWED_STUDENT_PREFIXES;
  const isAllowed = allowedPrefixes.some(
    (prefix) => trimmed === prefix || trimmed.startsWith(`${prefix}/`) || trimmed.startsWith(`${prefix}?`),
  );

  return isAllowed ? trimmed : fallback;
}
