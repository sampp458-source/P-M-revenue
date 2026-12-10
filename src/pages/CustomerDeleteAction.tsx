import { MoreHorizontal } from 'lucide-react';

export function CustomerDeleteAction({ name, onDelete }: { name: string; onDelete: () => void }) {
  return (
    <details className="inline-block w-11 max-w-full align-top open:block open:w-full" onKeyDown={event => {
      if (event.key === 'Escape') {
        event.currentTarget.open = false;
        event.currentTarget.querySelector('summary')?.focus();
      }
    }}>
      <summary aria-label={`${name} 관리 더보기`} className="ml-auto flex h-11 w-11 cursor-pointer list-none items-center justify-center rounded-lg border border-border bg-surface text-text-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
        <MoreHorizontal size={20} aria-hidden="true" />
      </summary>
      <div className="mt-1 min-w-0 rounded-lg border border-border bg-surface p-1">
        <button type="button" className="min-h-11 w-full whitespace-normal break-words rounded-md px-2 py-2 text-left text-xs font-medium text-error hover:bg-error-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-error" onClick={event => {
          event.currentTarget.closest('details')?.removeAttribute('open');
          onDelete();
        }}>보호자 정보 삭제</button>
      </div>
    </details>
  );
}
