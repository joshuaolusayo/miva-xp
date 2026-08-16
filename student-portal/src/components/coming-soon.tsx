import Link from 'next/link';
import { ArrowLeft, Construction } from 'lucide-react';

export function ComingSoon({ title, phase }: { title: string; phase: string }) {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-12 text-center">
      <Construction className="h-8 w-8 text-muted-foreground mb-3" />
      <h1 className="text-lg font-semibold text-foreground">{title}</h1>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">This step ships in {phase} of the implementation plan.</p>
      <Link href="/" className="mt-6 inline-flex items-center gap-1.5 text-sm text-primary hover:underline">
        <ArrowLeft className="h-3.5 w-3.5" /> Back to start
      </Link>
    </div>
  );
}
