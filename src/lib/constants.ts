import type { ServiceSlug } from './types';

export const CAMPUS_TIMEZONE = 'Asia/Kolkata';

export const DEFAULT_CHECKIN_FRESHNESS_SECONDS = 900; // 15 minutes
export const DEFAULT_MISSED_RECOVERY_SECONDS = 120; // 2 minutes
export const DEFAULT_ETA_SAMPLE_THRESHOLD = 5;
export const BOUNDED_POLL_INTERVAL_MS = 15_000;

export const FOOD_OUTLET_SLUGS: readonly ServiceSlug[] = [
  'canteen',
  'shakes-brother',
  'nescafe',
  'tapri',
];

export const CAMPUS_STANDARD_SLUGS: readonly ServiceSlug[] = [
  'library',
  'academic-block',
  'admin-block',
];

export const SERVICE_META: Record<
  ServiceSlug,
  { name: string; icon: string; prefix: string; subtitle: string }
> = {
  canteen: {
    name: 'Canteen',
    icon: 'restaurant',
    prefix: 'CAN',
    subtitle: 'Main counter meals & snacks',
  },
  'shakes-brother': {
    name: 'Shakes Brother',
    icon: 'local_drink',
    prefix: 'SHK',
    subtitle: 'Shakes, smoothies & beverages',
  },
  nescafe: {
    name: 'Nescafé',
    icon: 'coffee',
    prefix: 'NES',
    subtitle: 'Coffee, snacks & quick bites',
  },
  tapri: {
    name: 'Tapri',
    icon: 'emoji_food_beverage',
    prefix: 'TAP',
    subtitle: 'Chai, snacks & refreshments',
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

export function getServiceMeta(slug: ServiceSlug | string) {
  if (slug in SERVICE_META) {
    return SERVICE_META[slug as ServiceSlug];
  }
  return {
    name: slug,
    icon: 'confirmation_number',
    prefix: 'QUE',
    subtitle: 'Campus service counter',
  };
}

export function validatePrintableQrOrigin():
  | { ok: true; origin: string }
  | { ok: false; error: string } {
  const configured = (import.meta.env.VITE_PUBLIC_APP_URL as string | undefined)?.trim();
  const rawOrigin =
    configured && configured.length > 0 ? configured.replace(/\/+$/, '') : window.location.origin;

  let parsed: URL;
  try {
    parsed = new URL(rawOrigin);
  } catch {
    return {
      ok: false,
      error: 'Configured public app URL is invalid. Set a valid HTTPS origin in VITE_PUBLIC_APP_URL.',
    };
  }

  if (parsed.hostname.endsWith('campus.edu')) {
    return {
      ok: false,
      error: 'Placeholder campus.edu domain cannot be used for printable QR links.',
    };
  }

  if (parsed.protocol !== 'https:') {
    return {
      ok: false,
      error:
        'A deployed HTTPS origin is required before generating printable Canteen QR posters.',
    };
  }

  return { ok: true, origin: parsed.origin };
}
