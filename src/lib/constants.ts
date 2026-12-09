import type { ServiceSlug } from './types';

export const CAMPUS_TIMEZONE = 'Asia/Kolkata';

export const DEFAULT_CHECKIN_FRESHNESS_SECONDS = 900; // 15 minutes
export const DEFAULT_MISSED_RECOVERY_SECONDS = 120; // 2 minutes
export const DEFAULT_ETA_SAMPLE_THRESHOLD = 5;
export const BOUNDED_POLL_INTERVAL_MS = 15_000;

export const SERVICE_META: Record<
  ServiceSlug,
  { name: string; icon: string; prefix: string; subtitle: string }
> = {
  canteen: {
    name: 'Canteen',
    icon: 'restaurant',
    prefix: 'CAN',
    subtitle: 'Arrival check-in required',
  },
  library: {
    name: 'Library',
    icon: 'menu_book',
    prefix: 'LIB',
    subtitle: 'Book issue, return & enquiries',
  },
  'academic-block': {
    name: 'Academic Block',
    icon: 'school',
    prefix: 'ACA',
    subtitle: 'Course, exam & document enquiries',
  },
  'admin-block': {
    name: 'Admin Block',
    icon: 'account_balance',
    prefix: 'ADM',
    subtitle: 'Fees, certificates & ID cards',
  },
};

export function getPublicAppOrigin(): string {
  const configured = import.meta.env.VITE_PUBLIC_APP_URL as string | undefined;
  if (configured && configured.trim().length > 0) {
    return configured.trim().replace(/\/+$/, '');
  }
  return window.location.origin;
}
