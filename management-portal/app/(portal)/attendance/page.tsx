import { CentreAttendanceSection } from '@/components/attendance/centre-attendance-section';
import { ExamAttendanceSection } from '@/components/attendance/exam-attendance-section';

export default function AttendancePage() {
  return (
    <div className="space-y-10">
      <div>
        <h1 className="text-xl font-bold text-foreground">Attendance</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Derived live from exam sessions — no separate sign-in sheet.
        </p>
      </div>

      <section>
        <h2 className="text-base font-semibold text-foreground mb-4">By examination</h2>
        <ExamAttendanceSection />
      </section>

      <section>
        <h2 className="text-base font-semibold text-foreground mb-4">By centre</h2>
        <CentreAttendanceSection />
      </section>
    </div>
  );
}
