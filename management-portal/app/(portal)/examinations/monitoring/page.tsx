import { AlertFeed } from '@/components/monitoring/alert-feed';
import { CentreStatusTable } from '@/components/monitoring/centre-status-table';
import { LiveExamTable } from '@/components/monitoring/live-exam-table';

export default function ExaminationMonitoringPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-foreground">Live examination monitoring</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Live dashboards refresh every 15s and on every socket event. Click an examination to drill down.
        </p>
      </div>

      <LiveExamTable />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-1">
          <AlertFeed />
        </div>
        <div className="lg:col-span-2">
          <h2 className="text-base font-semibold text-foreground mb-3">Centre device status</h2>
          <CentreStatusTable />
        </div>
      </div>
    </div>
  );
}
