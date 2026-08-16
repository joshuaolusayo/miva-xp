import { ExamAnswer, ExamQuestion } from '@prisma/client';

/**
 * Answer grading for the MVP (spec section 75-adjacent). Deliberately exact:
 * answers are trimmed and case-folded, then compared to the stored
 * `correctAnswer` string. No fuzzy/partial credit for SHORT_ANSWER yet —
 * that's a documented simplification in docs/FEATURES.md. Kept as a pure
 * function so it's unit-testable without Prisma.
 */
export function normalizeAnswer(answer: string): string {
  return answer.trim().toLowerCase().replace(/\s+/g, ' ');
}

export interface ScoreResult {
  score: number;
  totalMarks: number;
  answeredCount: number;
  totalQuestions: number;
}

export function computeScore(questions: ExamQuestion[], answers: ExamAnswer[]): ScoreResult {
  const answersByQuestion = new Map(
    answers
      .filter((a): a is ExamAnswer & { answer: string } => a.answer !== null)
      .map((a) => [a.questionId, normalizeAnswer(a.answer)]),
  );

  let score = 0;
  let answeredCount = 0;
  let totalMarks = 0;

  for (const question of questions) {
    totalMarks += question.marks;
    const given = answersByQuestion.get(question.id);
    if (given === undefined) continue;
    answeredCount += 1;
    if (given === normalizeAnswer(question.correctAnswer)) {
      score += question.marks;
    }
  }

  return { score, totalMarks, answeredCount, totalQuestions: questions.length };
}
