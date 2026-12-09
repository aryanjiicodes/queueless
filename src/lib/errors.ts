import type { ApiErrorCode } from './types';

const ERROR_MESSAGES: Record<ApiErrorCode, string> = {
  OK: '',
  UNAUTHORIZED: 'Please sign in with an authorized account to continue.',
  FORBIDDEN_SERVICE: 'You do not have staff access to manage this service.',
  SERVICE_CLOSED: 'This service queue is currently closed.',
  SERVICE_PAUSED: 'This service queue is temporarily paused.',
  SERVICE_FULL: 'This queue has reached maximum capacity.',
  COUNTER_OCCUPIED: 'Finish or mark the currently called token before calling the next student.',
  ALREADY_IN_QUEUE: 'You already have an active token in this queue.',
  INVALID_STATE_TRANSITION: 'Token state changed in another session. Queue refreshed.',
  RECOVERY_EXPIRED: 'The one-time recovery window has elapsed.',
  QR_DISABLED_OR_REVOKED: 'This QR poster is disabled or replaced. Ask counter staff for help.',
  CLOSE_REQUIRES_MODE: 'Select whether to drain remaining tokens or cancel waiting tokens.',
  VALIDATION_ERROR: 'Please check your input and try again.',
  NOT_FOUND: 'The requested queue item could not be found.',
};

export function mapRpcError(code: ApiErrorCode | undefined, fallbackMessage?: string): string {
  if (fallbackMessage && fallbackMessage.trim().length > 0) {
    return fallbackMessage;
  }
  if (code && code in ERROR_MESSAGES) {
    return ERROR_MESSAGES[code];
  }
  return 'Something went wrong. Please refresh and try again.';
}
