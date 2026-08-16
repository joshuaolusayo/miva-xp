'use client';

import { useState } from 'react';
import Link from 'next/link';
import { CalendarClock, Pencil, Plus, Trash2, ListChecks } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useExamPeriods } from '@/hooks/use-exam-periods';
import { fmtDateTime } from '@/lib/utils';
import type { ExamPeriod } from '@/types/api';
import { ExamPeriodDialog } from './exam-period-dialog';
import { ExamPeriodMembershipDialog } from './exam-period-membership-dialog';
import { ExamPeriodDeleteDialog } from './exam-period-delete-dialog';

/**
 * Exam periods admin page — the period-first view of the per-period centre
 * selection. Create/edit the period window, attach or remove examinations
 * from it, or delete it (attached exams are detached, never deleted).
 */
export function ExamPeriodsList() {
  const { data: periods, isLoading } = useExamPeriods();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<ExamPeriod | null>(null);
  const [managing, setManaging] = useState<ExamPeriod | null>(null);
  const [deleting, setDeleting] = useState<ExamPeriod | null>(null);

  const now = Date.now();

  function badgeFor(period: ExamPeriod) {
    const start = new Date(period.startsAt).getTime();
    const end = new Date(period.endsAt).getTime();
    if (now >= start && now < end) {
      return <Badge variant="accent">Current</Badge>;
    }
    if (now < start) {
      return <Badge variant="outline">Upcoming</Badge>;
    }
    return <Badge variant="secondary">Ended</Badge>;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-foreground">Exam periods</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Students pick ONE writing centre per period — that choice applies to every exam attached to it.
          </p>
        </div>
        <Button onClick={() => setCreating(true)}>
          <Plus className="h-4 w-4" /> Create period
        </Button>
      </div>

      {isLoading && <p className="text-sm text-muted-foreground">Loading exam periods…</p>}

      {!isLoading && (periods ?? []).length === 0 && (
        <Card>
          <CardContent className="px-5 py-8 text-center">
            <p className="text-sm font-semibold text-foreground">No exam periods yet</p>
            <p className="text-sm text-muted-foreground mt-1">Create your first period to open centre selection for a batch of examinations.</p>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4">
        {(periods ?? []).map((period) => (
          <Card key={period.id}>
            <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <CardTitle className="text-sm">{period.name}</CardTitle>
                  {badgeFor(period)}
                </div>
                <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1.5">
                  <CalendarClock className="h-3.5 w-3.5" />
                  {fmtDateTime(period.startsAt)} → {fmtDateTime(period.endsAt)}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <Button size="sm" variant="outline" onClick={() => setManaging(period)}>
                  <ListChecks className="h-3.5 w-3.5" />
                  {period._count?.exams ?? 0} exams
                </Button>
                <Button size="sm" variant="outline" onClick={() => setEditing(period)}>
                  <Pencil className="h-3.5 w-3.5" /> Edit
                </Button>
                <Button size="sm" variant="outline" className="text-destructive hover:bg-destructive/10" onClick={() => setDeleting(period)}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </CardHeader>
            <CardContent className="pt-0 text-xs text-muted-foreground">
              {period._count?.selections && period._count.selections > 0
                ? `${period._count.selections} student centre selection(s) recorded.`
                : 'No student selections yet.'}
              {period._count?.selections && period._count.selections > 0 && (
                <Link href="/examinations" className="ml-1.5 text-primary hover:underline">
                  View examinations
                </Link>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      {creating && <ExamPeriodDialog onClose={() => setCreating(false)} />}
      {editing && <ExamPeriodDialog period={editing} onClose={() => setEditing(null)} />}
      {managing && (
        <ExamPeriodMembershipDialog
          periodId={managing.id}
          periodName={managing.name}
          onClose={() => setManaging(null)}
        />
      )}
      {deleting && <ExamPeriodDeleteDialog period={deleting} onClose={() => setDeleting(null)} />}
    </div>
  );
}
