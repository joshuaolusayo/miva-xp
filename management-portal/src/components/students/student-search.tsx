'use client';

import { Search } from 'lucide-react';
import { Input } from '@/components/ui/input';

export function StudentSearch({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <div className="relative max-w-sm">
      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
      <Input
        placeholder="Search by matric, name or email…"
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
        }}
        className="pl-9"
      />
    </div>
  );
}
