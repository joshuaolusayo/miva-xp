'use client';

export function StudentCredentialsBanner({
  created,
}: {
  created: { studentIdentifier: string; temporaryPassword: string } | null;
}) {
  if (!created) return null;

  return (
    <div className="rounded-lg border border-accent/30 bg-accent/10 p-4 text-sm font-mono">
      <strong>{created.studentIdentifier}</strong> — temporary password:{' '}
      <strong>{created.temporaryPassword}</strong> (must be changed on first sign-in)
    </div>
  );
}
