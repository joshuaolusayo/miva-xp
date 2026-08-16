import { NewExamForm } from '@/components/examinations/new-exam-form';

export default function NewExaminationPage() {
  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-xl font-bold text-foreground">Create examination</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Created as <strong>Draft</strong> — you&apos;ll upload questions and assign centres on the next screen.
        </p>
      </div>

      <NewExamForm />
    </div>
  );
}
