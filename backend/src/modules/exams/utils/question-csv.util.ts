import { QuestionType } from '@prisma/client';

/**
 * Pure CSV-row parsing/validation for question import, split out of
 * ExamQuestionsService so that service can stay focused on
 * orchestration/persistence (transaction, versioning) while this stays a
 * plain, independently-testable function with no Prisma/NestJS dependency.
 */
const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;
const QUESTION_TYPE_VALUES = Object.values(QuestionType);
const CHOICE_TYPES: QuestionType[] = [QuestionType.SINGLE_CHOICE, QuestionType.MULTIPLE_CHOICE];

export interface RowError {
  row: number;
  errors: string[];
}

export interface ParsedQuestion {
  questionNumber: number;
  questionType: QuestionType;
  questionText: string;
  options: Record<string, string> | null;
  correctAnswer: string;
  marks: number;
}

export function csvTemplate(): string {
  const header = 'question_number,question_type,question_text,option_a,option_b,option_c,option_d,correct_answer,marks';
  const rows = [
    '1,SINGLE_CHOICE,"What is the capital of Nigeria?",Lagos,Abuja,Kano,Ibadan,B,1',
    '2,MULTIPLE_CHOICE,"Which of these are Nigerian states?",Lagos,Accra,Kano,Nairobi,"A,C",2',
    '3,TRUE_FALSE,"Lagos is the capital of Nigeria.",,,,,FALSE,1',
    '4,SHORT_ANSWER,"Name the current president of Nigeria.",,,,,Bola Tinubu,2',
  ];
  return [header, ...rows].join('\n') + '\n';
}

export function validateRows(rawRows: Record<string, string>[]): { questions: ParsedQuestion[]; rowErrors: RowError[] } {
  const questions: ParsedQuestion[] = [];
  const rowErrors: RowError[] = [];
  const seenNumbers = new Set<number>();

  rawRows.forEach((raw, index) => {
    const rowNumber = index + 2; // +1 for 0-index, +1 for the header row itself
    const errors: string[] = [];

    const questionNumber = Number.parseInt(raw['question_number'], 10);
    if (!Number.isInteger(questionNumber) || questionNumber <= 0) {
      errors.push('question_number must be a positive whole number.');
    } else if (seenNumbers.has(questionNumber)) {
      errors.push(`question_number ${questionNumber} is duplicated in this file.`);
    } else {
      seenNumbers.add(questionNumber);
    }

    const questionType = (raw['question_type'] ?? '').trim().toUpperCase() as QuestionType;
    if (!QUESTION_TYPE_VALUES.includes(questionType)) {
      errors.push(`question_type must be one of ${QUESTION_TYPE_VALUES.join(', ')}.`);
    }

    const questionText = (raw['question_text'] ?? '').trim();
    if (!questionText) errors.push('question_text is required.');

    const marks = Number.parseInt(raw['marks'], 10);
    if (!Number.isInteger(marks) || marks <= 0) errors.push('marks must be a positive whole number.');

    let options: Record<string, string> | null = null;
    let correctAnswer = '';

    if (CHOICE_TYPES.includes(questionType)) {
      const provided: Record<string, string> = {};
      for (const letter of OPTION_LETTERS) {
        const value = (raw[`option_${letter.toLowerCase()}`] ?? '').trim();
        if (value) provided[letter] = value;
      }
      if (Object.keys(provided).length < 2) {
        errors.push('At least two options (option_a, option_b, ...) are required for choice questions.');
      }
      options = provided;

      const rawAnswer = (raw['correct_answer'] ?? '').trim().toUpperCase();
      if (!rawAnswer) {
        errors.push('correct_answer is required.');
      } else if (questionType === QuestionType.SINGLE_CHOICE) {
        if (!(rawAnswer in provided)) {
          errors.push(`correct_answer "${rawAnswer}" must match one of the provided options.`);
        }
        correctAnswer = rawAnswer;
      } else {
        const letters = rawAnswer
          .split(/[,|;]/)
          .map((s) => s.trim())
          .filter(Boolean);
        const invalid = letters.filter((l) => !(l in provided));
        if (letters.length === 0) {
          errors.push('correct_answer is required.');
        } else if (invalid.length > 0) {
          errors.push(`correct_answer references option(s) not provided: ${invalid.join(', ')}.`);
        } else if (new Set(letters).size !== letters.length) {
          errors.push('correct_answer lists the same option more than once.');
        }
        correctAnswer = [...new Set(letters)].sort().join(',');
      }
    } else if (questionType === QuestionType.TRUE_FALSE) {
      const rawAnswer = (raw['correct_answer'] ?? '').trim().toUpperCase();
      if (rawAnswer === 'TRUE' || rawAnswer === 'T') correctAnswer = 'TRUE';
      else if (rawAnswer === 'FALSE' || rawAnswer === 'F') correctAnswer = 'FALSE';
      else errors.push('correct_answer must be TRUE or FALSE for a true/false question.');
    } else if (questionType === QuestionType.SHORT_ANSWER) {
      correctAnswer = (raw['correct_answer'] ?? '').trim();
      if (!correctAnswer) errors.push('correct_answer is required.');
    }

    if (errors.length > 0) {
      rowErrors.push({ row: rowNumber, errors });
      return;
    }

    questions.push({ questionNumber, questionType, questionText, options, correctAnswer, marks });
  });

  return { questions, rowErrors };
}
