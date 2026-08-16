'use client';

import { Info } from 'lucide-react';
import { CentreStatus, DeviceStatus, ExamStatus } from '@shared/enums';
import { useCentreCapacitySummary, useCentres } from '@/hooks/use-centres';
import { useDeviceSummary } from '@/hooks/use-devices';
import { useExams } from '@/hooks/use-exams';
import { useAuthStore } from '@/store/auth-store';
import { DashboardKpiGrid, type DashboardKpiData } from './dashboard-kpi-grid';
import { RegisteredCentresCard, type CentreStatusBreakdown } from './registered-centres-card';

/** Dashboard composition — owns all the live queries and renders the KPI cards. */
export function DashboardOverview() {
  const user = useAuthStore((s) => s.user);
  const { data: centresPage } = useCentres({ page: 1 });
  const { data: activeCentresPage } = useCentres({ page: 1, status: CentreStatus.ACTIVE });
  const { data: pendingCentresPage } = useCentres({ page: 1, status: CentreStatus.PENDING });
  const { data: suspendedCentresPage } = useCentres({ page: 1, status: CentreStatus.SUSPENDED });
  const { data: examsPage } = useExams({ page: 1 });
  const { data: liveExamsPage } = useExams({ page: 1, status: ExamStatus.LIVE });
  const { data: deviceSummary } = useDeviceSummary();
  const { data: capacitySummary } = useCentreCapacitySummary();

  const devicesOnlineNow = deviceSummary
    ? deviceSummary.byStatus[DeviceStatus.ONLINE] +
      deviceSummary.byStatus[DeviceStatus.IN_EXAMINATION] +
      deviceSummary.byStatus[DeviceStatus.IDLE] +
      deviceSummary.byStatus[DeviceStatus.CONNECTING]
    : undefined;

  const breakdown: CentreStatusBreakdown[] = [
    { status: CentreStatus.ACTIVE, label: 'Active', total: activeCentresPage?.total },
    { status: CentreStatus.PENDING, label: 'Pending', total: pendingCentresPage?.total },
    { status: CentreStatus.SUSPENDED, label: 'Suspended', total: suspendedCentresPage?.total },
  ];

  const kpi: DashboardKpiData = {
    declaredCapacity: capacitySummary?.totalDeclaredCapacity,
    examinations: examsPage?.total,
    liveExaminations: liveExamsPage?.total ?? 0,
    devicesOnline: devicesOnlineNow,
    deviceSummaryTotal: deviceSummary?.total,
    activeCentres: activeCentresPage?.total,
    pendingCentres: pendingCentresPage?.total ?? 0,
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-foreground">Welcome back{user?.name ? `, ${user.name.split(' ')[0]}` : ''}</h1>
        <p className="text-sm text-muted-foreground mt-1">Here&apos;s the current state of the examination platform.</p>
      </div>

      <div className="flex items-start gap-3 rounded-lg border border-accent/30 bg-accent/10 px-4 py-3 text-sm text-foreground">
        <Info className="h-4 w-4 mt-0.5 flex-shrink-0 text-accent-foreground" />
        <p>
          Centre and examination management, authentication, audit logging, live device presence, CSV question
          upload, exam-centre assignment, monitoring, reports/exports, and the student exam-taking flow are all
          live. See <code className="text-xs">docs/FEATURES.md</code> for the full build status.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <RegisteredCentresCard total={centresPage?.total} breakdown={breakdown} />
        <DashboardKpiGrid data={kpi} />
      </div>
    </div>
  );
}
