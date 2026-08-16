'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import { CentreStatus } from '@shared/enums';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { CentreDetailsForm } from '@/components/centres/centre-details-form';
import { CentreCredentialsCard } from '@/components/centres/centre-credentials-card';
import { ConnectedDevicesCard } from '@/components/centres/connected-devices-card';
import { SuspendReasonDialog } from '@/components/centres/suspend-reason-dialog';
import { useActivateCentre, useCentre, useSuspendCentre } from '@/hooks/use-centres';
import { ApiError } from '@/lib/api-client';
import { CentreRecordCard } from './centre-record-card';

const STATUS_VARIANT: Record<CentreStatus, 'success' | 'warning' | 'destructive' | 'secondary'> = {
  ACTIVE: 'success',
  PENDING: 'warning',
  SUSPENDED: 'destructive',
  INACTIVE: 'secondary',
};

/** Centre detail page — profile, credentials, connected devices and suspend/reactivate. */
export function CentreDetail({ centreId }: { centreId: string }) {
  const router = useRouter();
  const { data: centre, isLoading, isError, refetch, isRefetching } = useCentre(centreId);
  const suspend = useSuspendCentre();
  const activate = useActivateCentre();
  const [suspendDialogOpen, setSuspendDialogOpen] = useState(false);

  async function handleReactivate() {
    try {
      await activate.mutateAsync(centreId);
      toast.success('Centre reactivated.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not reactivate this centre.');
    }
  }

  async function handleConfirmSuspend(reason: string) {
    try {
      await suspend.mutateAsync({ id: centreId, reason });
      toast.success('Centre suspended.');
      setSuspendDialogOpen(false);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not suspend this centre.');
    }
  }

  if (isLoading) {
    return <div className="text-sm text-muted-foreground">Loading centre…</div>;
  }

  if (isError || !centre) {
    return (
      <div className="max-w-md mx-auto text-center space-y-3 py-16">
        <p className="text-sm text-foreground font-medium">Could not load this centre.</p>
        <p className="text-xs text-muted-foreground">It may have been removed, or there was a network problem.</p>
        <div className="flex items-center justify-center gap-2 pt-1">
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isRefetching}>
            <RefreshCw className={`h-3.5 w-3.5 ${isRefetching ? 'animate-spin' : ''}`} /> Retry
          </Button>
          <Button variant="outline" size="sm" onClick={() => router.push('/centres')}>
            Back to centres
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <button
          onClick={() => router.push('/centres')}
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-3"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to centres
        </button>
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl font-bold text-foreground">{centre.name}</h1>
              <Badge variant={STATUS_VARIANT[centre.status]}>{centre.status}</Badge>
            </div>
            <p className="text-sm text-muted-foreground mt-1 font-mono">{centre.centreId}</p>
          </div>
          <Button
            variant="outline"
            onClick={() => (centre.status === CentreStatus.SUSPENDED ? handleReactivate() : setSuspendDialogOpen(true))}
            disabled={suspend.isPending || activate.isPending}
          >
            {centre.status === CentreStatus.SUSPENDED ? 'Reactivate centre' : 'Suspend centre'}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <CentreDetailsForm centre={centre} />
        </div>

        <div className="space-y-6">
          <CentreCredentialsCard centreId={centreId} mustChangePassword={centre.mustChangePassword} />
          <ConnectedDevicesCard centreId={centreId} />
          <CentreRecordCard createdAt={centre.createdAt} updatedAt={centre.updatedAt} />
        </div>
      </div>

      <SuspendReasonDialog
        open={suspendDialogOpen}
        centreName={centre.name}
        isPending={suspend.isPending}
        onCancel={() => setSuspendDialogOpen(false)}
        onConfirm={handleConfirmSuspend}
      />
    </div>
  );
}
