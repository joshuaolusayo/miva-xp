'use client';

import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { ChevronDown, ChevronRight, Download, FileSpreadsheet, Loader2, Upload } from 'lucide-react';
import { QuestionType } from '@shared/enums';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { downloadQuestionTemplate, useExamQuestions, useUploadExamQuestions } from '@/hooks/use-exam-questions';
import { ApiError } from '@/lib/api-client';
import type { ExamQuestionRecord, QuestionImportRowError } from '@/types/api';

const QUESTION_TYPE_LABEL: Record<QuestionType, string> = {
  SINGLE_CHOICE: 'Single choice',
  MULTIPLE_CHOICE: 'Multiple choice',
  TRUE_FALSE: 'True / False',
  SHORT_ANSWER: 'Short answer',
};

export function QuestionsPanel({ examId, editable }: { examId: string; editable: boolean }) {
  const { data: questions } = useExamQuestions(examId);
  const uploadQuestions = useUploadExamQuestions(examId);
  const [uploadRowErrors, setUploadRowErrors] = useState<QuestionImportRowError[] | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploadRowErrors(null);
    try {
      const result = await uploadQuestions.mutateAsync(file);
      toast.success(`Imported ${result.imported} question(s) as version ${result.version}.`);
    } catch (err) {
      if (err instanceof ApiError) {
        const rowErrors = err.details?.rowErrors as QuestionImportRowError[] | undefined;
        if (rowErrors) {
          setUploadRowErrors(rowErrors);
          toast.error('The file has validation errors — nothing was imported.');
          return;
        }
        toast.error(err.message);
      } else {
        toast.error('Could not upload this file.');
      }
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <div>
          <CardTitle className="text-sm flex items-center gap-1.5">
            <FileSpreadsheet className="h-3.5 w-3.5" /> Questions
          </CardTitle>
          <CardDescription>
            {editable
              ? 'Upload a CSV to (re)populate the question set. Re-uploading replaces it as a new version — old versions are kept for any sessions already using them.'
              : 'The question set is locked — it can no longer be changed once an examination has gone live.'}
          </CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => downloadQuestionTemplate(examId)}>
            <Download className="h-3.5 w-3.5" /> Template
          </Button>
          {editable && (
            <Button size="sm" onClick={() => fileInputRef.current?.click()} disabled={uploadQuestions.isPending}>
              {uploadQuestions.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
              Upload CSV
            </Button>
          )}
          <input ref={fileInputRef} type="file" accept=".csv,text/csv" className="hidden" onChange={handleFileChange} />
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {uploadRowErrors && uploadRowErrors.length > 0 && (
          <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 space-y-1 max-h-48 overflow-y-auto">
            <p className="text-xs font-semibold text-destructive">{uploadRowErrors.length} row(s) failed validation — nothing was imported:</p>
            {uploadRowErrors.map((re) => (
              <p key={re.row} className="text-xs text-destructive">
                Row {re.row}: {re.errors.join(' ')}
              </p>
            ))}
          </div>
        )}
        {(questions?.length ?? 0) === 0 && <p className="text-xs text-muted-foreground">No questions uploaded yet.</p>}
        {(questions?.length ?? 0) > 0 && (
          <div className="rounded-lg border border-border overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-secondary">
                <tr className="text-left">
                  <th className="px-3 py-2 text-xs font-semibold text-muted-foreground">#</th>
                  <th className="px-3 py-2 text-xs font-semibold text-muted-foreground">Question</th>
                  <th className="px-3 py-2 text-xs font-semibold text-muted-foreground">Type</th>
                  <th className="px-3 py-2 text-xs font-semibold text-muted-foreground text-right">Marks</th>
                </tr>
              </thead>
              <tbody>
                {questions!.map((q) => {
                  const expanded = expandedId === q.id;
                  return (
                    <QuestionRow
                      key={q.id}
                      question={q}
                      expanded={expanded}
                      onToggle={() => setExpandedId(expanded ? null : q.id)}
                    />
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/** A single question row that expands in place to reveal the full text, options and correct answer. */
function QuestionRow({
  question,
  expanded,
  onToggle,
}: {
  question: ExamQuestionRecord;
  expanded: boolean;
  onToggle: () => void;
}) {
  return (
    <>
      <tr className="border-t border-border">
        <td className="px-3 py-2 tabular-nums text-muted-foreground">{question.questionNumber}</td>
        <td className="px-3 py-2">
          <button onClick={onToggle} className="flex items-center gap-1.5 text-left text-foreground hover:text-primary max-w-md">
            {expanded ? (
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            )}
            <span className="truncate">{question.questionText}</span>
          </button>
        </td>
        <td className="px-3 py-2 text-muted-foreground">{QUESTION_TYPE_LABEL[question.questionType]}</td>
        <td className="px-3 py-2 text-right tabular-nums">{question.marks}</td>
      </tr>
      {expanded && (
        <tr className="border-t border-border bg-secondary/40">
          <td colSpan={4} className="px-3 py-3 space-y-2">
            <p className="text-sm text-foreground">{question.questionText}</p>
            {question.options && Object.keys(question.options).length > 0 && (
              <ul className="space-y-1">
                {Object.keys(question.options)
                  .sort()
                  .map((key) => (
                    <li key={key} className="text-xs text-muted-foreground">
                      <span className="font-medium text-foreground">{key}.</span> {question.options![key]}
                    </li>
                  ))}
              </ul>
            )}
            <p className="text-xs text-muted-foreground">
              <span className="font-medium text-foreground">Correct answer:</span>{' '}
              {question.questionType === QuestionType.SHORT_ANSWER ? (
                <span className="italic">“{question.correctAnswer}” (free text — non-exact answers are marked wrong)</span>
              ) : (
                question.correctAnswer
              )}
            </p>
          </td>
        </tr>
      )}
    </>
  );
}
