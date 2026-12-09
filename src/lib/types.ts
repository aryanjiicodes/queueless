export type UserRole = 'student' | 'staff';

export type ServiceSlug =
  | 'canteen'
  | 'shakes-brother'
  | 'nescafe'
  | 'tapri'
  | 'library'
  | 'academic-block'
  | 'admin-block';

export type QueueMode = 'standard' | 'arrival_aware';

export type ServiceStatus = 'open' | 'paused' | 'closed';

export type TokenState = 'waiting' | 'called' | 'completed' | 'cancelled' | 'missed';

export type CheckinMethod = 'qr_poster' | 'staff_manual' | 'walk_in';

export type ConnectionHealth = 'live' | 'reconnecting' | 'polling' | 'offline';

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
  queue_version: number;
  updated_at: string;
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

export interface StudentServiceOverview {
  id: string;
  slug: ServiceSlug;
  name: string;
  code_prefix: string;
  queue_mode: QueueMode;
  status: ServiceStatus;
  status_reason: string | null;
  drain_mode: boolean;
  max_capacity: number;
  reasons: string[];
  queue_version: number;
  waiting_count: number;
  reserved_count: number;
  eligible_waiting_count: number;
  on_the_way_count: number;
  current_called_code: string | null;
  effective_service_seconds: number;
  sample_count: number;
}

export interface FoodOrderItemSnapshot {
  name: string;
  quantity: number;
  unit_price_inr: number;
  line_total_inr: number;
  is_custom: boolean;
}

export interface FoodOrder {
  id: string;
  token_id: string;
  service_id: string;
  student_id: string;
  order_ref: string;
  items: FoodOrderItemSnapshot[];
  total_amount_inr: number;
  payment_status: 'demo_unpaid';
  is_demo: boolean;
  created_at: string;
}

export interface FoodOrderInputItem {
  menu_item_id?: string;
  name: string;
  quantity: number;
  unit_price_inr: number;
  is_custom: boolean;
}

export interface StudentTokenStatus {
  token: QueueToken;
  food_order?: FoodOrder | null;
  is_active: boolean;
  is_prior_day: boolean;
  service: {
    id: string;
    slug: ServiceSlug;
    name: string;
    queue_mode: QueueMode;
    status: ServiceStatus;
    status_reason: string | null;
    drain_mode: boolean;
    alert_ahead_threshold: number;
    alert_minutes_threshold: number;
  };
  current_called_code: string | null;
  has_active_call: boolean;
  people_ahead: number;
  eligible_ahead: number;
  on_the_way_ahead: number;
  is_checkin_fresh: boolean;
  can_recover_missed: boolean;
  effective_service_seconds: number;
  sample_count: number;
}

export interface StaffServiceMetrics {
  service: ServiceConfig;
  campus_today: string;
  waiting_count: number;
  on_site_count: number;
  on_the_way_count: number;
  current_called_code: string | null;
  completed_today: number;
  missed_events_today: number;
  currently_missed_count: number;
  median_student_wait_seconds: number | null;
  effective_service_seconds: number;
  service_duration_samples: number;
}
