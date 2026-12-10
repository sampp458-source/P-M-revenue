import { useEffect, useRef, useState } from 'react';
import { Button, Field, Input, Modal } from '../components/ui';
import { CustomerDeletionFailure, deleteUnusedCustomer, previewCustomerDeletion, type CustomerDeletePreview, type CustomerDeleteResult } from './customerDeletionRepository';

const labels: Record<string,string> = {dogs:'반려견',sales:'매출',messages:'메시지',payments:'결제',schedules:'예약·이용·상담 일정',bookings:'가족 예약',journals:'이용 일지',stays:'호텔·장기 이용',history:'기타 보존 기록'};
export function CustomerDeleteModal({customerId,onClose,onDeleted}:{customerId:string;onClose:()=>void;onDeleted:()=>void}) {
  const [preview,setPreview]=useState<CustomerDeletePreview|null>(null);
  const [name,setName]=useState(''); const [checked,setChecked]=useState(false);
  const [loading,setLoading]=useState(true); const [processing,setProcessing]=useState(false);
  const [error,setError]=useState(''); const [retry,setRetry]=useState(0);
  const [result,setResult]=useState<CustomerDeleteResult|null>(null);
  const request=useRef(''); const inFlight=useRef(false);
  useEffect(()=>{
    let active=true; setLoading(true);setPreview(null);setName('');setChecked(false);setError('');
    request.current=crypto.randomUUID();
    void previewCustomerDeletion(customerId).then(p=>{if(active)setPreview(p);})
      .catch(e=>{if(active)setError(e instanceof Error?e.message:'연결 기록 확인에 실패했습니다.');})
      .finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[customerId,retry]);
  const close=()=>{if(inFlight.current)return;if(result)onDeleted();else onClose();};
  const confirm=async()=>{
    if(inFlight.current||!preview?.canDelete||!checked||name!==preview.customerName)return;
    inFlight.current=true;setProcessing(true);setError('');
    try {setResult(await deleteUnusedCustomer(preview,name,request.current));}
    catch(e){setError(e instanceof Error?e.message:'삭제 결과를 확인하지 못했습니다.');if(e instanceof CustomerDeletionFailure&&e.requiresRefresh){setPreview(null);setChecked(false);}}
    finally{inFlight.current=false;setProcessing(false);}
  };
  return <Modal open title="보호자 정보 삭제" onClose={close}>
    <div className="min-w-0 space-y-4 break-words">
      {result ? <><p role="status"><strong>{result.customerName}</strong> 보호자 기록을 삭제했습니다.</p><p>삭제 이력은 보존됩니다.</p><Button onClick={close}>완료</Button></> : <>
        {loading&&<p role="status">활성·비활성 여부와 관계없이 연결 기록을 확인하고 있습니다.</p>}
        {preview&&<>
          <p className="font-semibold">삭제 대상: {preview.customerName}</p>
          {preview.canDelete ? <>
            <p>보존할 연결 기록이 없습니다. 보호자 기록만 완전히 삭제되며 복구할 수 없습니다. 다른 기록은 삭제하지 않습니다.</p>
            <Field label="확인할 보호자 이름"><Input autoComplete="off" value={name} disabled={processing} onChange={e=>setName(e.target.value)}/></Field>
            <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={checked} disabled={processing} onChange={e=>setChecked(e.target.checked)}/>이 보호자 기록을 복구할 수 없다는 점을 확인했습니다.</label>
          </> : <><p role="alert">연결된 보존 기록이 있어 삭제할 수 없습니다. 비활성·취소·완료된 기록도 포함됩니다.</p>
            <ul className="list-disc pl-5">{preview.blockers.map(b=><li key={b.source}>{labels[b.category]??labels.history} {b.count}건</li>)}</ul></>}
        </>}
        {error&&<p role="alert" className="text-error">{error}</p>}
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="secondary" disabled={processing} onClick={close}>닫기</Button>
          {!loading&&<Button variant="secondary" disabled={processing} onClick={()=>setRetry(v=>v+1)}>다시 확인</Button>}
          <Button variant="danger" disabled={loading||processing||!preview?.canDelete||!checked||name!==preview.customerName} onClick={()=>void confirm()}>{processing?'삭제 중…':'보호자 완전 삭제'}</Button>
        </div>
      </>}
    </div>
  </Modal>;
}
