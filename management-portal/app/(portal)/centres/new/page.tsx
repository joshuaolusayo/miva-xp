import { NewCentreForm } from '@/components/centres/new-centre-form';

export default function NewCentrePage() {
  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-xl font-bold text-foreground">Onboard a CBT centre</h1>
        <p className="text-sm text-muted-foreground mt-1">A unique Centre ID and temporary password are generated automatically.</p>
      </div>

      <NewCentreForm />
    </div>
  );
}
