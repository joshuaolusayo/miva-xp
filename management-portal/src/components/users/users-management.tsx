'use client';

import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useUsers } from '@/hooks/use-users';
import { UserCreateForm } from './user-create-form';
import { UsersTable } from './users-table';

/** Users & roles administration page — create platform/centre admins and view the account list. */
export function UsersManagement() {
  const { data, isLoading } = useUsers();
  const [showForm, setShowForm] = useState(false);
  const [created, setCreated] = useState<{ email: string; temporaryPassword: string } | null>(null);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-foreground">Users & Roles</h1>
          <p className="text-sm text-muted-foreground mt-1">{data?.total ?? 0} administrator account(s)</p>
        </div>
        <Button onClick={() => setShowForm((v) => !v)}>
          {showForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          {showForm ? 'Cancel' : 'New administrator'}
        </Button>
      </div>

      {created && (
        <div className="rounded-lg border border-accent/30 bg-accent/10 p-4 text-sm font-mono">
          Created <strong>{created.email}</strong> — temporary password: <strong>{created.temporaryPassword}</strong>
        </div>
      )}

      {showForm && <UserCreateForm onCreated={setCreated} onClose={() => setShowForm(false)} />}

      <UsersTable items={data?.items} isLoading={isLoading} />
    </div>
  );
}
