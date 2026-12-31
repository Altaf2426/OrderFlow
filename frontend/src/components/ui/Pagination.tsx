import { Button } from './Button';

interface Props { page: number; totalPages: number; totalElements: number; onChange: (page: number) => void; disabled?: boolean }

export function Pagination({ page, totalPages, totalElements, onChange, disabled }: Props) {
  if (totalPages <= 1) return <p className="mt-4 text-sm text-ink-faint">{totalElements} result{totalElements === 1 ? '' : 's'}</p>;
  return (
    <nav aria-label="Pagination" className="mt-6 flex items-center justify-between gap-4">
      <p className="text-sm text-ink-faint">{totalElements} results · Page {page + 1} of {totalPages}</p>
      <div className="flex gap-2">
        <Button variant="secondary" disabled={disabled || page === 0} onClick={() => onChange(page - 1)}>Previous</Button>
        <Button variant="secondary" disabled={disabled || page >= totalPages - 1} onClick={() => onChange(page + 1)}>Next</Button>
      </div>
    </nav>
  );
}
