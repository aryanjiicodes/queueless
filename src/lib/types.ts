export type UserRole = 'student' | 'staff';

export type ServiceSlug = 'canteen' | 'library' | 'academic-block' | 'admin-block';

export type QueueMode = 'standard' | 'arrival_aware';

export type ServiceStatus = 'open' | 'paused' | 'closed';

export type TokenState = 'waiting' | 'called' | 'completed' | 'cancelled' | 'missed';

export type CheckinMethod = 'qr_poster' | 'staff_manual' | 'walk_in';

export type ApiErrorCode =
  | 'OK'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN_SERVICE'
  | 'SERVICE_CLOSED'
  | 'SERVICE_PAUSED'
  | 'SERVICE_FULL'
  | 'COUNTER_OCCUPIED'
  | 'ALREADY_IN_QUEUE'
  | 'INVALID_STATE_TRANSITION'
  | 'RECOVERY_EXPIRED'
  | 'QR_DISABLED_OR_REVOKED'
  | 'CLOSE_REQUIRES_MODE'
  | 'VALIDATION_ERROR'
  | 'NOT_FOUND';

export interface RpcResponse<T> {
  ok: boolean;
  code: ApiErrorCode;
  message?: string;
  data?: T;
}

export interface Profile {
  id: string;
  display_name: string;
  role: UserRole;
  is_demo: boolean;
  created_at: string;
}

export interface ServiceConfig {
  id: string;
  slug: ServiceSlug;
  name: string;
  code_prefix: string;
  queue_mode: QueueMode;
  status: ServiceStatus;
  status_reason: string | null;
  drain_mode: boolean;
  active_counters: number;
  max_capacity: number;
  default_service_seconds: number;
  reasons: string[];
  checkin_freshness_seconds: number;
  missed_recovery_seconds: number;
  alert_ahead_threshold: number;
  alert_minutes_threshold: number;
}

export interface QueueToken {
  id: string;
  service_id: string;
  student_id: string | null;
  created_by: string;
  is_walk_in: boolean;
  walk_in_label: string | null;
  service_date: string;
  sequence_no: number;
  token_code: string;
  reason: string | null;
  order_receipt_ref: string | null;
  state: TokenState;
  checked_in_at: string | null;
  checkin_expires_at: string | null;
  checkin_method: CheckinMethod | null;
  last_poster_id: string | null;
  called_at: string | null;
  missed_at: string | null;
  recovery_expires_at: string | null;
  reentry_count: number;
  completed_at: string | null;
  cancelled_at: string | null;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
}
