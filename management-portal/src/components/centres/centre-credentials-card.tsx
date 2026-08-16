'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { KeyRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useResetCentreCredentials } from '@/hooks/use-centres';
import { ApiError } from '@/lib/api-client';

/** The "Credentials" card (reset centre login credentials) — split out of the centre detail page. */
export function CentreCredentialsCard({ centreId, mustChangePassword }: { centreId: string; mustChangePassword: boolean }) {
  const resetCredentials = useResetCentreCredentials();
  const [newCredentials, setNewCredentials] = useState<{ temporaryPassword: string } | null>(null);

  async function handleResetCredentials() {
    try {
      const { temporaryPassword } = await resetCredentials.mutateAsync(centreId);
      setNewCredentials({ temporaryPassword });
      toast.success('Credentials reset.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not reset credentials.');
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">Credentials</CardTitle>
        <CardDescription>
          {mustChangePassword
            ? 'A temporary password is active — share it with the centre and reset again once they confirm receipt.'
            : 'Centre login credentials are set.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {newCredentials ? (
          <div className="rounded-lg bg-secondary p-3 font-mono text-xs space-y-1">
            <p>
              New temporary password: <strong>{newCredentials.temporaryPassword}</strong>
            </p>
            <p className="text-muted-foreground">Shown once — copy it now.</p>
          </div>
        ) : (
          <Button variant="outline" size="sm" className="w-full" onClick={handleResetCredentials} disabled={resetCredentials.isPending}>
            <KeyRound className="h-3.5 w-3.5" />
            Reset credentials
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
