'use client';

import { Building2, FileSpreadsheet, Gauge, MonitorSmartphone } from 'lucide-react';
import { StatCard } from '@/components/stat-card';

export interface DashboardKpiData {
  declaredCapacity: number | undefined;
  examinations: number | undefined;
  liveExaminations: number;
  devicesOnline: number | undefined;
  deviceSummaryTotal: number | undefined;
  activeCentres: number | undefined;
  pendingCentres: number;
}

/** Secondary KPI stat cards on the dashboard. */
export function DashboardKpiGrid({ data }: { data: DashboardKpiData }) {
  return (
    <div className="lg:col-span-2 grid grid-cols-1 gap-5 sm:grid-cols-2">
      <StatCard
        label="Declared capacity"
        value={data.declaredCapacity !== undefined ? data.declaredCapacity.toLocaleString() : '—'}
        hint="Across all registered centres"
        icon={Gauge}
        accent
      />
      <StatCard
        label="Examinations"
        value={data.examinations ?? '—'}
        hint={`${data.liveExaminations ?? 0} live now`}
        icon={FileSpreadsheet}
      />
      <StatCard
        label="Devices online"
        value={data.devicesOnline ?? '—'}
        hint={data.deviceSummaryTotal !== undefined ? `${data.deviceSummaryTotal} device(s) ever registered` : 'Live once a CBT centre connects'}
        icon={MonitorSmartphone}
      />
      <StatCard
        label="Active centres"
        value={data.activeCentres ?? '—'}
        hint={`${data.pendingCentres ?? 0} pending onboarding`}
        icon={Building2}
        accent
      />
    </div>
  );
}
