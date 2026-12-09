import { DEFAULT_ETA_SAMPLE_THRESHOLD } from './constants';

export function formatEtaRange(
  peopleAhead: number,
  effectiveServiceSeconds: number,
  hasActiveCall: boolean,
): string {
  const workUnits = Math.max(0, peopleAhead) + (hasActiveCall ? 0.5 : 1);
  const centerMinutes = (workUnits * effectiveServiceSeconds) / 60;
  const minMinutes = Math.max(1, Math.floor(centerMinutes * 0.8));
  const maxMinutes = Math.max(minMinutes + 1, Math.ceil(centerMinutes * 1.25));
  return `${minMinutes}–${maxMinutes} min`;
}

export function formatServiceEtaPreview(
  waitingCount: number,
  effectiveServiceSeconds: number,
  hasActiveCall: boolean,
  status: 'open' | 'paused' | 'closed',
): string {
  if (status === 'paused' || status === 'closed') {
    return 'Unavailable';
  }
  return formatEtaRange(waitingCount, effectiveServiceSeconds, hasActiveCall);
}

export function formatMinutesText(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return '—';
  const mins = Math.max(1, Math.round(seconds / 60));
  return `${mins} min`;
}

export function formatEtaBasisNote(sampleCount: number): string {
  if (sampleCount >= DEFAULT_ETA_SAMPLE_THRESHOLD) {
    return `Approximate range · based on recent median service time (${sampleCount} samples)`;
  }
  return 'Approximate range · based on default service estimate';
}

export function formatElapsedSince(isoTimestamp: string): string {
  const diffMs = Math.max(0, Date.now() - new Date(isoTimestamp).getTime());
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return '<1 min';
  return `${mins} min`;
}
