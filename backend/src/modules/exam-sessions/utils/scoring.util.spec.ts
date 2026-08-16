import { ExamAnswer, ExamQuestion } from '@prisma/client';
import { computeScore, normalizeAnswer } from './scoring.util';

function question(overrides: Partial<ExamQuestion> = {}): ExamQuestion {
  return {
    id: `q-${Math.random().toString(36).slice(2)}`,
    examId: 'exam-1',
    questionNumber: 1,
    questionType: 'SINGLE_CHOICE',
    questionText: '?',
    options: null,
    correctAnswer: 'A',
    marks: 2,
    version: 1,
    ...overrides,
  } as ExamQuestion;
}

function answer(questionId: string, answer: string | null): ExamAnswer {
  return { id: 'a-1', examSessionId: 'session-1', questionId, answer, answeredAt: new Date() };
}

describe('scoring.util', () => {
  it('scores exact matches and ignores unanswered questions', () => {
    const questions = [question({ id: 'q1', correctAnswer: 'A', marks: 2 }), question({ id: 'q2', correctAnswer: 'B', marks: 3 })];
    const answers = [answer('q1', 'A')]; // q2 unanswered

    expect(computeScore(questions, answers)).toEqual({ score: 2, totalMarks: 5, answeredCount: 1, totalQuestions: 2 });
  });

  it('treats null answers as unanswered (they do not count against the candidate)', () => {
    const questions = [question({ id: 'q1', correctAnswer: 'A', marks: 2 })];
    expect(computeScore(questions, [answer('q1', null)])).toEqual({
      score: 0,
      totalMarks: 2,
      answeredCount: 0,
      totalQuestions: 1,
    });
  });

  it('normalises whitespace and case before comparing (A  vs  a) => correct', () => {
    const questions = [question({ id: 'q1', correctAnswer: 'A' })];
    expect(computeScore(questions, [answer('q1', ' a ')]).score).toBe(2);
  });

  it('gives no partial credit for a wrong answer', () => {
    const questions = [question({ id: 'q1', correctAnswer: 'C', marks: 5 })];
    expect(computeScore(questions, [answer('q1', 'B')]).score).toBe(0);
  });

  it('normalizeAnswer collapses repeated whitespace', () => {
    expect(normalizeAnswer('  foo   bar  ')).toBe('foo bar');
  });
});
