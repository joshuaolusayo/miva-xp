'use client';

import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Building2, Loader2 } from 'lucide-react';
import { CentreStatus, ExamAvailabilityMode } from '@shared/enums';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useCentres } from '@/hooks/use-centres';
import { useAssignExamCentres, useExamCentreAssignments, useUpdateExamCentreAssignment } from '@/hooks/use-exam-centres';
import { useUpdateExam } from '@/hooks/use-exams';
import { ApiError } from '@/lib/api-client';

interface CentreAssignmentPanelProps {
  examId: string;
  editable: boolean;
  availabilityMode: ExamAvailabilityMode;
}

export function CentreAssignmentPanel({ examId, editable, availabilityMode }: CentreAssignmentPanelProps) {
  const updateExam = useUpdateExam(examId);
  const { data: assignments } = useExamCentreAssignments(examId);
  const assignCentres = useAssignExamCentres(examId);
  const updateAssignment = useUpdateExamCentreAssignment(examId);
  const { data: activeCentresPage } = useCentres({ page: 1, pageSize: 100, status: CentreStatus.ACTIVE });
  const [selectedCentreIds, setSelectedCentreIds] = useState<string[]>([]);

  // Sync the checkbox selection from the server once per exam, not on every
  // background refetch of `assignments` — otherwise any in-progress,
  // unsaved checkbox changes get silently wiped out from under the user.
  const syncedForExamId = useRef<string | null>(null);
  useEffect(() => {
    if (!assignments || syncedForExamId.current === examId) return;
    syncedForExamId.current = examId;
    setSelectedCentreIds(assignments.map((a) => a.centreId));
  }, [assignments, examId]);

  async function handleAvailabilityToggle() {
    const next =
      availabilityMode === ExamAvailabilityMode.SELECTED_CENTRES
        ? ExamAvailabilityMode.ALL_ACTIVE_CENTRES
        : ExamAvailabilityMode.SELECTED_CENTRES;
    try {
      await updateExam.mutateAsync({ availabilityMode: next });
      toast.success(`Availability set to ${next === ExamAvailabilityMode.ALL_ACTIVE_CENTRES ? 'all active centres' : 'selected centres'}.`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not change availability mode.');
    }
  }

  function toggleCentreSelection(centreId: string) {
    setSelectedCentreIds((prev) => (prev.includes(centreId) ? prev.filter((id) => id !== centreId) : [...prev, centreId]));
  }

  async function handleSaveAssignment() {
    try {
      await assignCentres.mutateAsync(selectedCentreIds);
      toast.success('Centre assignment saved.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not save centre assignment.');
    }
  }

  async function handleToggleAssignmentEnabled(centreId: string, enabled: boolean) {
    try {
      await updateAssignment.mutateAsync({ centreId, enabled: !enabled });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not update this centre.');
    }
  }

  const assignedCentreIdSet = new Set((assignments ?? []).map((a) => a.centreId));
  const assignmentIsDirty =
    selectedCentreIds.length !== assignedCentreIdSet.size || selectedCentreIds.some((id) => !assignedCentreIdSet.has(id));

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <div>
          <CardTitle className="text-sm flex items-center gap-1.5">
            <Building2 className="h-3.5 w-3.5" /> Centre availability
          </CardTitle>
          <CardDescription>
            {availabilityMode === ExamAvailabilityMode.ALL_ACTIVE_CENTRES
              ? 'Open to every active centre platform-wide.'
              : 'Restricted to the centres selected below.'}
          </CardDescription>
        </div>
        {editable && (
          <Button variant="outline" size="sm" onClick={handleAvailabilityToggle} disabled={updateExam.isPending}>
            {availabilityMode === ExamAvailabilityMode.ALL_ACTIVE_CENTRES ? 'Switch to selected centres' : 'Switch to all active centres'}
          </Button>
        )}
      </CardHeader>
      {availabilityMode === ExamAvailabilityMode.SELECTED_CENTRES && (
        <CardContent className="space-y-3">
          {editable ? (
            <>
              <div className="max-h-64 overflow-y-auto rounded-lg border border-border divide-y divide-border">
                {(activeCentresPage?.items.length ?? 0) === 0 && (
                  <p className="p-3 text-xs text-muted-foreground">No active centres to assign yet.</p>
                )}
                {activeCentresPage?.items.map((centre) => (
                  <label key={centre.id} className="flex items-center gap-2.5 px-3 py-2 text-sm hover:bg-secondary/60 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedCentreIds.includes(centre.id)}
                      onChange={() => toggleCentreSelection(centre.id)}
                      className="h-3.5 w-3.5 accent-primary"
                    />
                    <span className="text-foreground">{centre.name}</span>
                    <span className="text-muted-foreground text-xs font-mono">{centre.centreId}</span>
                  </label>
                ))}
              </div>
              <Button size="sm" onClick={handleSaveAssignment} disabled={!assignmentIsDirty || assignCentres.isPending}>
                {assignCentres.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                Save assignment ({selectedCentreIds.length} selected)
              </Button>
            </>
          ) : (
            <div className="space-y-1.5">
              {(assignments?.length ?? 0) === 0 && <p className="text-xs text-muted-foreground">No centres were assigned.</p>}
              {assignments?.map((a) => (
                <div key={a.id} className="flex items-center justify-between text-sm px-2 py-1.5 rounded-lg hover:bg-secondary/60">
                  <span className="text-foreground">
                    {a.centre.name} <span className="text-muted-foreground text-xs font-mono ml-1">{a.centre.centreId}</span>
                  </span>
                  <Badge variant={a.enabled ? 'success' : 'secondary'}>{a.enabled ? 'Enabled' : 'Disabled'}</Badge>
                </div>
              ))}
            </div>
          )}
          {editable && (assignments?.length ?? 0) > 0 && (
            <div className="pt-2 border-t border-border space-y-1.5">
              <p className="text-xs text-muted-foreground">Assigned centres — toggle without changing the full list:</p>
              {assignments?.map((a) => (
                <div key={a.id} className="flex items-center justify-between text-sm px-2 py-1.5 rounded-lg hover:bg-secondary/60">
                  <span className="text-foreground">{a.centre.name}</span>
                  <button onClick={() => handleToggleAssignmentEnabled(a.centreId, a.enabled)} disabled={updateAssignment.isPending}>
                    <Badge variant={a.enabled ? 'success' : 'secondary'}>{a.enabled ? 'Enabled' : 'Disabled'}</Badge>
                  </button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      )}
    </Card>
  );
}
