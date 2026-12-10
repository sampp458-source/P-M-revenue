// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CustomerManagementPage } from './CustomerManagement';

const f=vi.hoisted(()=>({role:'admin',active:true,status:'active',exists:true,blocked:false,fail:'',hold:false,release:null as (()=>void)|null,calls:[] as {name:string;input:Record<string,unknown>}[]}));
vi.mock('../auth/AuthContext',()=>({useAuth:()=>({profile:{id:'qa-admin',role:f.role,isActive:f.active,accountStatus:f.status}})}));
vi.mock('./customerDogDirectory',()=>({loadCustomerDogDirectory:async()=>({customers:f.exists?[{id:'qa-customer',name:'검증 보호자',phone:null,address:null,memo:null,active:true,isDaycareStudent:false,createdAt:'2026-12-10',updatedAt:'2026-12-10'}]:[],dogs:[],hotelSnapshot:null,services:[],timeline:[],recentUseByCustomerId:new Map(),recentUseDetailByCustomerId:new Map(),serviceStatusAvailable:true})}));
vi.mock('../platform/familyBookingRepository',()=>({familyBookingRepository:{listByCustomer:async()=>[]}}));
vi.mock('./LongStayProfileSection',()=>({LongStayProfileSection:()=>null}));
vi.mock('./DaycareReservationModal',()=>({DaycareReservationModal:()=>null}));
vi.mock('../guardianMessages/GuardianMessageShortcut',()=>({GuardianMessageShortcut:()=>null}));
vi.mock('../lib/supabase',()=>({supabase:{rpc:async(name:string,input:Record<string,unknown>)=>{
  f.calls.push({name,input});
  if(name==='preview_customer_deletion_v1')return {data:{customerId:'qa-customer',customerName:'검증 보호자',fingerprint:'snapshot',canDelete:!f.blocked,blockers:f.blocked?[{source:'dogs',category:'dogs',count:1}]:[]},error:null};
  if(f.hold)await new Promise<void>(resolve=>{f.release=resolve;});
  if(f.fail)return {data:null,error:{message:f.fail}};
  f.exists=false;return {data:{customerId:'qa-customer',customerName:'검증 보호자',requestId:input.p_request_id,deleted:true},error:null};
}}}));
beforeEach(()=>{Object.assign(f,{role:'admin',active:true,status:'active',exists:true,blocked:false,fail:'',hold:false,release:null,calls:[]});});
afterEach(cleanup);
async function open(path='/customer-management') {
  render(<MemoryRouter initialEntries={[path]}><CustomerManagementPage/></MemoryRouter>);
  fireEvent.click((await screen.findAllByRole('button',{name:'검증 보호자'}))[0]);
  return await screen.findByRole('dialog',{name:'보호자 프로필'});
}
async function deletion(path?:string) {
  const p=await open(path);fireEvent.click(await within(p).findByRole('button',{name:'보호자 정보 삭제'}));
  const d=await screen.findByRole('dialog',{name:'보호자 정보 삭제'});await within(d).findByText('삭제 대상: 검증 보호자');return d;
}
async function confirm(d:HTMLElement){fireEvent.change(within(d).getByLabelText('확인할 보호자 이름'),{target:{value:'검증 보호자'}});fireEvent.click(within(d).getByRole('checkbox'));fireEvent.click(within(d).getByRole('button',{name:'보호자 완전 삭제'}));}
it.each(['/customer-management','/operations/customer-management'])('deletes through the actual shared profile from %s and refreshes the list',async path=>{
  const d=await deletion(path);expect(within(d).getByRole('button',{name:'보호자 완전 삭제'})).toBeDisabled();
  fireEvent.change(within(d).getByLabelText('확인할 보호자 이름'),{target:{value:'다른 보호자'}});fireEvent.click(within(d).getByRole('checkbox'));
  expect(within(d).getByRole('button',{name:'보호자 완전 삭제'})).toBeDisabled();fireEvent.click(within(d).getByRole('checkbox'));
  await confirm(d);await waitFor(()=>expect(within(d).getByRole('status')).toHaveTextContent('검증 보호자 보호자 기록을 삭제했습니다.'));
  expect(f.calls.filter(c=>c.name==='delete_unused_customer_v1')).toHaveLength(1);
  fireEvent.click(within(d).getByRole('button',{name:'완료'}));await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  await waitFor(()=>expect(screen.queryByRole('button',{name:'검증 보호자'})).not.toBeInTheDocument());
});
it('blocks even when the visible profile has no active dogs',async()=>{
  f.blocked=true;const d=await deletion();expect(within(d).getByText('반려견 1건')).toBeInTheDocument();expect(within(d).getByRole('button',{name:'보호자 완전 삭제'})).toBeDisabled();
  expect(f.calls.filter(c=>c.name==='delete_unused_customer_v1')).toHaveLength(0);
});
it.each([['staff',true,'active'],['admin',false,'inactive'],['admin',true,'pending']])('hides deletion from %s / %s / %s',async(role,active,status)=>{
  Object.assign(f,{role,active,status});const p=await open();await within(p).findByText('현재 이용 현황');expect(within(p).queryByRole('button',{name:'보호자 정보 삭제'})).not.toBeInTheDocument();expect(f.calls).toHaveLength(0);
});
it('invalidates confirmation when a link appears after preview',async()=>{
  const d=await deletion();f.fail='CUSTOMER_LINKED_RECORDS';await confirm(d);await within(d).findByText(/연결된 보존 기록이 있어 삭제하지 않았습니다/);expect(within(d).getByRole('button',{name:'보호자 완전 삭제'})).toBeDisabled();expect(f.exists).toBe(true);
  f.fail='';f.blocked=true;fireEvent.click(within(d).getByRole('button',{name:'다시 확인'}));await within(d).findByText('반려견 1건');
});
it('retries an uncertain result with the same request ID and never claims success early',async()=>{
  const d=await deletion();f.fail='network failure';await confirm(d);await within(d).findByText(/삭제 결과를 확인하지 못했습니다/);expect(within(d).queryByText(/기록을 삭제했습니다/)).not.toBeInTheDocument();
  f.fail='';fireEvent.click(within(d).getByRole('button',{name:'보호자 완전 삭제'}));await waitFor(()=>expect(within(d).getByRole('status')).toHaveTextContent('기록을 삭제했습니다'));
  const calls=f.calls.filter(c=>c.name==='delete_unused_customer_v1');expect(calls).toHaveLength(2);expect(calls[0].input.p_request_id).toBe(calls[1].input.p_request_id);
});

it('cancel returns to the profile without a delete command',async()=>{
  const d=await deletion();fireEvent.click(within(d).getAllByRole('button',{name:'닫기'})[1]);
  await screen.findByRole('dialog',{name:'보호자 프로필'});
  expect(f.calls.filter(c=>c.name==='delete_unused_customer_v1')).toHaveLength(0);
});
it('keeps the result available across Escape and repeated clicks while deletion is pending',async()=>{
  const d=await deletion();f.hold=true;await confirm(d);
  expect(within(d).getByRole('button',{name:'삭제 중…'})).toBeDisabled();
  fireEvent.keyDown(document,{key:'Escape'});fireEvent.click(within(d).getByRole('button',{name:'삭제 중…'}));
  expect(screen.getByRole('dialog',{name:'보호자 정보 삭제'})).toBeInTheDocument();
  expect(f.calls.filter(c=>c.name==='delete_unused_customer_v1')).toHaveLength(1);
  f.release?.();await waitFor(()=>expect(within(d).getByRole('status')).toHaveTextContent('기록을 삭제했습니다.'));
});

const listEntries = ['/customer-management','/operations/customer-management'].flatMap(path => [0,1].map(surface => ({path,surface})));
async function listDeletion(path:string,surface:number) {
  render(<MemoryRouter initialEntries={[path]}><CustomerManagementPage/></MemoryRouter>);
  const summary=(await screen.findAllByLabelText('검증 보호자 관리 더보기'))[surface];
  fireEvent.click(summary);
  const details=summary.closest('details')!;
  fireEvent.click(within(details).getByRole('button',{name:'보호자 정보 삭제'}));
  const d=await screen.findByRole('dialog',{name:'보호자 정보 삭제'});
  await within(d).findByText('삭제 대상: 검증 보호자');
  expect(details).not.toHaveAttribute('open');
  expect(screen.queryByRole('dialog',{name:'보호자 프로필'})).not.toBeInTheDocument();
  return d;
}
it.each(listEntries)('opens the existing guarded dialog directly from $path list surface $surface',async({path,surface})=>{
  const d=await listDeletion(path,surface);
  fireEvent.change(within(d).getByLabelText('확인할 보호자 이름'),{target:{value:'다른 보호자'}});
  fireEvent.click(within(d).getByRole('checkbox'));
  expect(within(d).getByRole('button',{name:'보호자 완전 삭제'})).toBeDisabled();
  expect(f.calls.filter(c=>c.name==='delete_unused_customer_v1')).toHaveLength(0);
  fireEvent.change(within(d).getByLabelText('확인할 보호자 이름'),{target:{value:'검증 보호자'}});
  fireEvent.click(within(d).getByRole('button',{name:'보호자 완전 삭제'}));
  await waitFor(()=>expect(within(d).getByRole('status')).toHaveTextContent('검증 보호자 보호자 기록을 삭제했습니다.'));
  expect(f.calls.filter(c=>c.name==='delete_unused_customer_v1')).toHaveLength(1);
  fireEvent.click(within(d).getByRole('button',{name:'완료'}));
  await waitFor(()=>expect(screen.queryByLabelText('검증 보호자 관리 더보기')).not.toBeInTheDocument());
});
it.each(listEntries)('blocks linked records directly from $path list surface $surface',async({path,surface})=>{
  f.blocked=true;const d=await listDeletion(path,surface);
  expect(within(d).getByText('반려견 1건')).toBeInTheDocument();
  expect(within(d).getByRole('button',{name:'보호자 완전 삭제'})).toBeDisabled();
  fireEvent.click(within(d).getAllByRole('button',{name:'닫기'})[1]);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(f.calls.filter(c=>c.name==='delete_unused_customer_v1')).toHaveLength(0);
});
it.each(['/customer-management','/operations/customer-management'])('hides both list disclosures from all disallowed profiles at %s',async path=>{
  for(const profile of [{role:'staff',active:true,status:'active'},{role:'admin',active:false,status:'active'},{role:'admin',active:true,status:'pending'}]){
    Object.assign(f,profile);render(<MemoryRouter initialEntries={[path]}><CustomerManagementPage/></MemoryRouter>);
    await screen.findAllByRole('button',{name:'검증 보호자'});
    expect(screen.queryByLabelText('검증 보호자 관리 더보기')).not.toBeInTheDocument();
    expect(screen.queryByRole('button',{name:'보호자 정보 삭제'})).not.toBeInTheDocument();cleanup();
  }
  expect(f.calls).toHaveLength(0);
});
it('Escape closes the disclosure and restores focus without previewing or deleting',async()=>{
  render(<MemoryRouter><CustomerManagementPage/></MemoryRouter>);
  const summary=(await screen.findAllByLabelText('검증 보호자 관리 더보기'))[0];
  fireEvent.click(summary);const details=summary.closest('details')!;
  fireEvent.keyDown(details,{key:'Escape'});
  expect(details).not.toHaveAttribute('open');expect(summary).toHaveFocus();expect(f.calls).toHaveLength(0);
});
