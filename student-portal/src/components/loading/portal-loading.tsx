import { Loader2 } from 'lucide-react';

/**
 * Route-level loading fallback (Next.js loading.tsx) for the exam portal.
 * `dark` matches the exam-flow gradient pages; `light` matches the
 * centre-selection/default-background pages.
 */
export function PortalLoading({ message, dark = false }: { message?: string; dark?: boolean }) {
  const darkStyle = {
    background:
      'radial-gradient(130% 120% at 50% 0%, rgba(18,58,92,0.6) 0%, rgba(8,35,57,0) 65%), linear-gradient(160deg, #051726 0%, #082339 50%, #0d2c48 100%)',
  };

  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center gap-4 text-center px-4"
      style={dark ? darkStyle : undefined}
    >
      <Loader2 className={`h-6 w-6 animate-spin ${dark ? 'text-accent' : 'text-primary'}`} />
      {message && <p className={`text-sm ${dark ? 'text-white/50' : 'text-muted-foreground'}`}>{message}</p>}
    </div>
  );
}
