export type LanguageCode = 'es' | 'ca' | 'en';
export type OptionId = 'a' | 'b' | 'c';
export type SessionStatus = 'REGISTERED' | 'IN_PROGRESS' | 'COMPLETED';

export interface DepartmentDto {
  id: string;
  name: string;
}

export interface EventDto {
  id: string;
  name: string;
  status: string;
  numberOfQuestions: number;
  numberOfFinalists: number;
}

/** Pregunta visible. El servidor la rellena con la copia congelada al empezar, no con el banco en vivo. */
export interface PublicQuestion {
  id: string;
  category: string;
  prompt: string;
  options: { id: OptionId; text: string }[];
}

/** La opción correcta es la que quedó guardada en la partida, no la del banco si alguien la cambia después. */
export interface RevealedAnswer {
  selectedOptionId: OptionId;
  correctOptionId: OptionId;
  isCorrect: boolean;
}

export interface OfficialResult {
  correctAnswers: number;
  incorrectAnswers: number;
  totalQuestions: number;
  accuracyPercent: number;
  durationMs: number;
  completedAt: string;
}

export interface PlayerState {
    participant: {
      nickname: string;
      departmentId: string;
      departmentName: string;
      language: LanguageCode;
    };
  session: {
    status: SessionStatus;
    startedAt: string | null;
    finishedAt: string | null;
    serverNow: string;
    currentQuestionIndex: number;
    totalQuestions: number;
    answeredCount: number;
    correctCount: number;
  };
  question: PublicQuestion | null;
  revealed: RevealedAnswer | null;
  result: OfficialResult | null;
}

export interface RegisterResponse extends PlayerState {
  recoveryCode: string;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    fields?: Record<string, string>;
  };
}
