import { supabase } from '../lib/supabase';

export interface CustomerDeleteBlocker { source: string; category: string; count: number }
export interface CustomerDeletePreview { customerId: string; customerName: string; fingerprint: string; canDelete: boolean; blockers: CustomerDeleteBlocker[] }
export interface CustomerDeleteResult { customerId: string; customerName: string; requestId: string; deleted: true }
const messages: Record<string, string> = {
  CUSTOMER_DELETE_FORBIDDEN: '활성 관리자만 보호자를 삭제할 수 있습니다.',
  CUSTOMER_NOT_FOUND: '이미 삭제되었거나 찾을 수 없는 보호자입니다. 목록을 다시 확인해 주세요.',
  CUSTOMER_BUSY: '다른 업무에서 기록을 변경 중입니다. 잠시 후 다시 확인해 주세요.',
  CUSTOMER_STALE_PREVIEW: '보호자 정보가 변경되었습니다. 이름과 연결 기록을 다시 확인해 주세요.',
  CUSTOMER_LINKED_RECORDS: '연결된 보존 기록이 있어 삭제하지 않았습니다. 연결 기록을 다시 확인해 주세요.',
  CUSTOMER_REFERENCE_CHECK_UNAVAILABLE: '연결 기록을 안전하게 확인할 수 없어 삭제하지 않았습니다.',
  CUSTOMER_DELETE_INVALID_CONFIRMATION: '확인 화면의 보호자 이름을 정확히 입력해 주세요.',
  CUSTOMER_DELETE_REQUEST_CONFLICT: '삭제 요청 정보가 달라졌습니다. 창을 닫고 다시 확인해 주세요.',
  CUSTOMER_RETRY_TRANSACTION: '삭제를 실행할 수 없습니다. 다시 확인해 주세요.',
};
export class CustomerDeletionFailure extends Error {
  constructor(message: string, readonly requiresRefresh: boolean) { super(message); }
}
function failure(error: {message?: string; code?: string}) {
  const message = messages[error.message ?? ''];
  return new CustomerDeletionFailure(message ?? (error.code === '23503'
    ? messages.CUSTOMER_LINKED_RECORDS
    : error.code === 'PGRST202' ? '보호자 삭제 기능이 아직 준비되지 않았습니다. 삭제하지 않았습니다.'
    : '삭제 결과를 확인하지 못했습니다. 같은 요청으로 다시 시도하거나 목록을 확인해 주세요.'), Boolean(message) || ['23503','PGRST202'].includes(error.code ?? ''));
}
export async function previewCustomerDeletion(customerId: string): Promise<CustomerDeletePreview> {
  const {data,error} = await supabase.rpc('preview_customer_deletion_v1', {p_customer_id:customerId});
  if (error) throw failure(error);
  if (data?.customerId !== customerId || typeof data.customerName !== 'string' || typeof data.fingerprint !== 'string'
    || typeof data.canDelete !== 'boolean' || !Array.isArray(data.blockers)
    || data.blockers.some((b: CustomerDeleteBlocker) => !b || typeof b.source !== 'string' || typeof b.category !== 'string' || !Number.isSafeInteger(b.count) || b.count <= 0)
    || data.canDelete !== (data.blockers.length === 0)) throw new CustomerDeletionFailure(messages.CUSTOMER_REFERENCE_CHECK_UNAVAILABLE,true);
  return data as CustomerDeletePreview;
}
export async function deleteUnusedCustomer(preview: CustomerDeletePreview, confirmationName: string, requestId: string): Promise<CustomerDeleteResult> {
  if (!preview.canDelete || preview.blockers.length || confirmationName !== preview.customerName) throw new CustomerDeletionFailure(messages.CUSTOMER_DELETE_INVALID_CONFIRMATION,true);
  const {data,error} = await supabase.rpc('delete_unused_customer_v1', {p_customer_id:preview.customerId,
    p_expected_fingerprint:preview.fingerprint,p_confirmation_name:confirmationName,p_request_id:requestId});
  if (error) throw failure(error);
  if (data?.customerId !== preview.customerId || data?.requestId !== requestId || data?.customerName !== preview.customerName || data?.deleted !== true) {
    throw new CustomerDeletionFailure('삭제 결과를 확인하지 못했습니다. 같은 요청으로 다시 시도해 주세요.',false);
  }
  return data as CustomerDeleteResult;
}
