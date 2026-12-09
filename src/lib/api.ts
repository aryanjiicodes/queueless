import { supabase } from './supabase';
import type {
  FoodOrder,
  FoodOrderInputItem,
  QueueToken,
  RpcResponse,
  ServiceConfig,
  ServiceSlug,
  StaffServiceMetrics,
  StudentServiceOverview,
  StudentTokenStatus,
} from './types';

async function callRpc<T>(fnName: string, params?: Record<string, unknown>): Promise<RpcResponse<T>> {
  if (!supabase) {
    return {
      ok: false,
      code: 'UNAUTHORIZED',
      message: 'Supabase environment variables are not configured.',
    };
  }

  const { data, error } = await supabase.rpc(fnName, params ?? {});
  if (error) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      message: error.message || 'Database request failed.',
    };
  }

  return data as RpcResponse<T>;
}

export function fetchStudentOverview() {
  return callRpc<StudentServiceOverview[]>('get_student_queue_overview');
}

export function fetchMyTokenStatus(tokenId?: string) {
  return callRpc<StudentTokenStatus[]>('get_my_token_status', {
    p_token_id: tokenId ?? null,
  });
}

export function joinQueueRpc(
  serviceSlug: ServiceSlug,
  reason?: string | null,
  orderReceiptRef?: string | null,
) {
  return callRpc<{ token: QueueToken; active_other_services: string[] }>('join_queue', {
    p_service_slug: serviceSlug,
    p_reason: reason ?? null,
    p_order_receipt_ref: orderReceiptRef ?? null,
  });
}

export function submitFoodOrderAndJoinRpc(
  serviceSlug: ServiceSlug,
  items: FoodOrderInputItem[],
  reason?: string | null,
) {
  return callRpc<{ token: QueueToken; order: FoodOrder }>('submit_food_order_and_join', {
    p_service_slug: serviceSlug,
    p_items: items,
    p_reason: reason ?? null,
  });
}

export function cancelMyTokenRpc(tokenId: string) {
  return callRpc<{ token: QueueToken }>('cancel_my_token', {
    p_token_id: tokenId,
  });
}

export function fetchStaffMetrics(serviceId?: string) {
  return callRpc<StaffServiceMetrics[]>('get_staff_service_metrics', {
    p_service_id: serviceId ?? null,
  });
}

export async function fetchStaffServiceQueue(serviceId: string): Promise<{
  ok: boolean;
  tokens: QueueToken[];
  ordersByTokenId: Record<string, FoodOrder>;
  message?: string;
}> {
  if (!supabase) {
    return { ok: false, tokens: [], ordersByTokenId: {}, message: 'Supabase not configured.' };
  }

  const { data, error } = await supabase
    .from('queue_tokens')
    .select('*')
    .eq('service_id', serviceId)
    .in('state', ['waiting', 'called', 'missed'])
    .order('service_date', { ascending: true })
    .order('sequence_no', { ascending: true });

  if (error) {
    return { ok: false, tokens: [], ordersByTokenId: {}, message: error.message };
  }

  const tokens = (data ?? []) as QueueToken[];
  const ordersByTokenId: Record<string, FoodOrder> = {};

  if (tokens.length > 0) {
    const tokenIds = tokens.map((t) => t.id);
    const { data: orderRows } = await supabase
      .from('food_orders')
      .select('*')
      .in('token_id', tokenIds);

    for (const row of (orderRows ?? []) as FoodOrder[]) {
      ordersByTokenId[row.token_id] = row;
    }
  }

  return { ok: true, tokens, ordersByTokenId };
}

export function callNextTokenRpc(serviceId: string) {
  return callRpc<{ token: QueueToken }>('call_next_token', {
    p_service_id: serviceId,
  });
}

export function completeTokenRpc(tokenId: string) {
  return callRpc<{ token: QueueToken; already_completed: boolean }>('complete_token', {
    p_token_id: tokenId,
  });
}

export function completeAndCallNextRpc(tokenId: string) {
  return callRpc<{ completed_token: QueueToken; next_token: QueueToken | null }>(
    'complete_and_call_next',
    {
      p_token_id: tokenId,
    },
  );
}

export function markMissedRpc(tokenId: string) {
  return callRpc<{ token: QueueToken }>('mark_missed', {
    p_token_id: tokenId,
  });
}

export function markMissedAndCallNextRpc(tokenId: string) {
  return callRpc<{ missed_token: QueueToken; next_token: QueueToken | null }>(
    'mark_missed_and_call_next',
    {
      p_token_id: tokenId,
    },
  );
}

export function reenterMissedTokenRpc(tokenId: string) {
  return callRpc<{ token: QueueToken }>('reenter_missed_token', {
    p_token_id: tokenId,
  });
}

export function cancelTokenByStaffRpc(tokenId: string) {
  return callRpc<{ token: QueueToken }>('cancel_token_by_staff', {
    p_token_id: tokenId,
  });
}

export function addWalkInRpc(
  serviceId: string,
  walkInLabel?: string | null,
  reason?: string | null,
  orderReceiptRef?: string | null,
) {
  return callRpc<{ token: QueueToken }>('add_walk_in', {
    p_service_id: serviceId,
    p_walk_in_label: walkInLabel ?? null,
    p_reason: reason ?? null,
    p_order_receipt_ref: orderReceiptRef ?? null,
  });
}

export function openServiceRpc(serviceId: string) {
  return callRpc<{ service: ServiceConfig }>('open_service', {
    p_service_id: serviceId,
  });
}

export function pauseServiceRpc(serviceId: string, reason?: string | null) {
  return callRpc<{ service: ServiceConfig }>('pause_service', {
    p_service_id: serviceId,
    p_reason: reason ?? null,
  });
}

export function closeServiceRpc(
  serviceId: string,
  mode: 'drain' | 'cancel_remaining',
  reason?: string | null,
) {
  return callRpc<{ service: ServiceConfig; cancelled_count: number }>('close_service', {
    p_service_id: serviceId,
    p_mode: mode,
    p_reason: reason ?? null,
  });
}

export function updateServiceConfigRpc(
  serviceId: string,
  maxCapacity: number,
  defaultServiceSeconds: number,
  alertAheadThreshold?: number,
  alertMinutesThreshold?: number,
) {
  return callRpc<{ service: ServiceConfig }>('update_service_config', {
    p_service_id: serviceId,
    p_max_capacity: maxCapacity,
    p_default_service_seconds: defaultServiceSeconds,
    p_alert_ahead_threshold: alertAheadThreshold ?? null,
    p_alert_minutes_threshold: alertMinutesThreshold ?? null,
  });
}

export function staffMarkCheckedInRpc(tokenId: string) {
  return callRpc<{ token: QueueToken }>('staff_mark_checked_in', {
    p_token_id: tokenId,
  });
}
