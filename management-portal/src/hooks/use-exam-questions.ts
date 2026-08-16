import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import { ExamQuestionRecord, QuestionImportResult } from '@/types/api';

export function useExamQuestions(examId: string | undefined) {
  return useQuery({
    queryKey: ['exam-questions', examId],
    queryFn: () => api.get<ExamQuestionRecord[]>(`/exams/${examId}/questions`),
    enabled: Boolean(examId),
  });
}

export function useUploadExamQuestions(examId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => {
      const formData = new FormData();
      formData.append('file', file);
      return api.postForm<QuestionImportResult>(`/exams/${examId}/questions/upload`, formData);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['exam-questions', examId] });
      qc.invalidateQueries({ queryKey: ['exams', 'detail', examId] });
    },
  });
}

/** Triggers a browser download of the CSV import template via an authenticated blob fetch (no anchor href, no public endpoint needed). */
export async function downloadQuestionTemplate(examId: string) {
  const blob = await api.getBlob(`/exams/${examId}/questions/template`);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'question-import-template.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
