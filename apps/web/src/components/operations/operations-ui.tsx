'use client';
import { Button } from '@/components/ui/button';
export function Pagination({
  page,
  totalPages,
  onChange,
}: {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 pt-4">
      <Button variant="outline" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        Trang trước
      </Button>
      <span className="text-xs text-muted-foreground">
        Trang {page}/{Math.max(1, totalPages)}
      </span>
      <Button variant="outline" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>
        Trang sau
      </Button>
    </div>
  );
}
