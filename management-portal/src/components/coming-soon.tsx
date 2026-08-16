import { Construction } from 'lucide-react';

export function ComingSoon({ title, phase }: { title: string; phase: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-20 text-center">
      <Construction className="h-8 w-8 text-muted-foreground mb-3" />
      <h2 className="text-lg font-semibold text-foreground">{title}</h2>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">
        This section ships in {phase} of the implementation plan. See <code className="text-xs">docs/FEATURES.md</code> for
        the full roadmap.
      </p>
    </div>
  );
}
