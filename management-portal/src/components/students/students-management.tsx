'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useResetStudentCredentials, useStudents } from '@/hooks/use-students';
import { ApiError } from '@/lib/api-client';
import type { Student } from '@/types/api';
import { ReassignCentreDialog } from '@/components/administration/reassign-centre-dialog';
import { StudentCreateForm, type CreatedStudentCredentials } from './student-create-form';
import { StudentCredentialsBanner } from './student-credentials-banner';
import { StudentsTable } from './students-table';
import { StudentSearch } from './student-search';

/** Students administration page — search, create, credential resets and centre reassignment. */
export function StudentsManagement() {
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [created, setCreated] = useState<CreatedStudentCredentials | null>(null);
  const [reassigning, setReassigning] = useState<Student | null>(null);

  const { data, isLoading, isFetching } = useStudents({ page: 1, pageSize: 50, search: debouncedSearch || undefined });
  const resetCredentials = useResetStudentCredentials();

  function handleSearchChange(value: string) {
    setSearch(value);
    setTimeout(() => setDebouncedSearch(value), 300);
  }

  async function onResetCredentials(student: Student) {
    try {
      const { temporaryPassword } = await resetCredentials.mutateAsync(student.id);
      setCreated({ studentIdentifier: student.studentIdentifier, temporaryPassword });
      toast.success('Password reset — the new temporary password is shown above.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not reset this student\'s credentials.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-foreground">Students</h1>
          <p className="text-sm text-muted-foreground mt-1">{data?.total ?? 0} student account(s)</p>
        </div>
        <Button onClick={() => setShowForm((v) => !v)}>
          {showForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          {showForm ? 'Cancel' : 'New student'}
        </Button>
      </div>

      <StudentCredentialsBanner created={created} />

      {showForm && (
        <StudentCreateForm
          onCreated={setCreated}
          onClose={() => setShowForm(false)}
        />
      )}

      <StudentSearch value={search} onChange={handleSearchChange} />

      <StudentsTable
        items={data?.items}
        isLoading={isLoading}
        isFetching={isFetching}
        resetPending={resetCredentials.isPending}
        onResetCredentials={onResetCredentials}
        onReassign={setReassigning}
      />

      {reassigning && <ReassignCentreDialog student={reassigning} onClose={() => setReassigning(null)} />}
    </div>
  );
}
