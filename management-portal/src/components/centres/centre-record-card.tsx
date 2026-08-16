'use client';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { fmtDateTime } from '@/lib/utils';

export function CentreRecordCard({ createdAt, updatedAt }: { createdAt: string; updatedAt: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">Record</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        <div className="flex items-center justify-between">
          <span className="text-muted-foreground">Onboarded</span>
          <span className="text-foreground">{fmtDateTime(createdAt)}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-muted-foreground">Last updated</span>
          <span className="text-foreground">{fmtDateTime(updatedAt)}</span>
        </div>
      </CardContent>
    </Card>
  );
}
