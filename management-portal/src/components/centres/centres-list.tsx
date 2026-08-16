'use client';

import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SuspendReasonDialog } from '@/components/centres/suspend-reason-dialog';
import { useActivateCentre, useCentres, useSuspendCentre } from '@/hooks/use-centres';
import { ApiError } from '@/lib/api-client';
import type { Centre } from '@/types/api';
import { CentresTable } from './centres-table';
import { CentreSearch } from './centre-search';

/** Centres list page — search, table, and suspend/activate actions. */
export function CentresList() {
  const [search, setSearch] = useState('');
  const { data, isLoading } = useCentres({ search: search || undefined });
  const suspend = useSuspendCentre();
  const activate = useActivateCentre();
  const [suspendTarget, setSuspendTarget] = useState<Centre | null>(null);

  async function handleActivate(id: string) {
    try {
      await activate.mutateAsync(id);
      toast.success('Centre reactivated.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not reactivate this centre.');
    }
  }

  async function handleConfirmSuspend(reason: string) {
    if (!suspendTarget) return;
    try {
      await suspend.mutateAsync({ id: suspendTarget.id, reason });
      toast.success('Centre suspended.');
      setSuspendTarget(null);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not suspend this centre.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-foreground">CBT Centres</h1>
          <p className="text-sm text-muted-foreground mt-1">{data?.total ?? 0} registered centre(s)</p>
        </div>
        <Button asChild>
          <Link href="/centres/new">
            <Plus className="h-4 w-4" /> Onboard a centre
          </Link>
        </Button>
      </div>

      <CentreSearch value={search} onChange={setSearch} />

      <CentresTable
        items={data?.items}
        isLoading={isLoading}
        pending={{ suspend: suspend.isPending, activate: activate.isPending }}
        onActivate={handleActivate}
        onSuspend={setSuspendTarget}
      />

      <SuspendReasonDialog
        open={suspendTarget != null}
        centreName={suspendTarget?.name ?? ''}
        isPending={suspend.isPending}
        onCancel={() => setSuspendTarget(null)}
        onConfirm={handleConfirmSuspend}
      />
    </div>
  );
}
