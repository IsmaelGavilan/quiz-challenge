-- Gran final sincronizada. No modifica partidas ni respuestas de la clasificatoria.

CREATE TYPE "FinalStatus" AS ENUM (
  'NOT_READY',
  'READY',
  'WAITING',
  'COUNTDOWN',
  'QUESTION_ACTIVE',
  'QUESTION_CLOSED',
  'BETWEEN_QUESTIONS',
  'COMPLETED'
);

CREATE TABLE "FinalRound" (
  "id" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "status" "FinalStatus" NOT NULL DEFAULT 'NOT_READY',
  "configuredQuestionTimeMs" INTEGER NOT NULL DEFAULT 20000,
  "currentQuestionIndex" INTEGER NOT NULL DEFAULT -1,
  "version" INTEGER NOT NULL DEFAULT 0,
  "countdownStartsAt" TIMESTAMP(3),
  "countdownEndsAt" TIMESTAMP(3),
  "startedAt" TIMESTAMP(3),
  "finishedAt" TIMESTAMP(3),
  "preparedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "FinalRound_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "FinalRound_eventId_key" ON "FinalRound"("eventId");
CREATE INDEX "FinalRound_status_idx" ON "FinalRound"("status");

ALTER TABLE "FinalRound"
  ADD CONSTRAINT "FinalRound_eventId_fkey"
  FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "FinalParticipant" (
  "id" TEXT NOT NULL,
  "finalRoundId" TEXT NOT NULL,
  "participantId" TEXT NOT NULL,
  "qualifyingRank" INTEGER NOT NULL,
  "confirmedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "FinalParticipant_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "FinalParticipant_finalRoundId_participantId_key" ON "FinalParticipant"("finalRoundId", "participantId");
CREATE INDEX "FinalParticipant_participantId_idx" ON "FinalParticipant"("participantId");

ALTER TABLE "FinalParticipant"
  ADD CONSTRAINT "FinalParticipant_finalRoundId_fkey"
  FOREIGN KEY ("finalRoundId") REFERENCES "FinalRound"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FinalParticipant"
  ADD CONSTRAINT "FinalParticipant_participantId_fkey"
  FOREIGN KEY ("participantId") REFERENCES "Participant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "FinalQuestion" (
  "id" TEXT NOT NULL,
  "finalRoundId" TEXT NOT NULL,
  "originalQuestionId" TEXT NOT NULL,
  "position" INTEGER NOT NULL,
  "correctOptionId" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "openedAt" TIMESTAMP(3),
  "closesAt" TIMESTAMP(3),
  "closedAt" TIMESTAMP(3),
  CONSTRAINT "FinalQuestion_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "FinalQuestion_finalRoundId_position_key" ON "FinalQuestion"("finalRoundId", "position");
CREATE UNIQUE INDEX "FinalQuestion_finalRoundId_originalQuestionId_key" ON "FinalQuestion"("finalRoundId", "originalQuestionId");

ALTER TABLE "FinalQuestion"
  ADD CONSTRAINT "FinalQuestion_finalRoundId_fkey"
  FOREIGN KEY ("finalRoundId") REFERENCES "FinalRound"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FinalQuestion"
  ADD CONSTRAINT "FinalQuestion_originalQuestionId_fkey"
  FOREIGN KEY ("originalQuestionId") REFERENCES "Question"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "FinalQuestionTranslation" (
  "finalQuestionId" TEXT NOT NULL,
  "language" "Language" NOT NULL,
  "text" TEXT NOT NULL,
  "optionA" TEXT NOT NULL,
  "optionB" TEXT NOT NULL,
  "optionC" TEXT NOT NULL,
  CONSTRAINT "FinalQuestionTranslation_pkey" PRIMARY KEY ("finalQuestionId", "language")
);

ALTER TABLE "FinalQuestionTranslation"
  ADD CONSTRAINT "FinalQuestionTranslation_finalQuestionId_fkey"
  FOREIGN KEY ("finalQuestionId") REFERENCES "FinalQuestion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "FinalAnswer" (
  "id" TEXT NOT NULL,
  "finalQuestionId" TEXT NOT NULL,
  "participantId" TEXT NOT NULL,
  "selectedOptionId" TEXT,
  "isCorrect" BOOLEAN NOT NULL,
  "responseTimeMs" INTEGER NOT NULL,
  "answeredAt" TIMESTAMP(3),
  CONSTRAINT "FinalAnswer_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "FinalAnswer_finalQuestionId_participantId_key" ON "FinalAnswer"("finalQuestionId", "participantId");
CREATE INDEX "FinalAnswer_participantId_idx" ON "FinalAnswer"("participantId");

ALTER TABLE "FinalAnswer"
  ADD CONSTRAINT "FinalAnswer_finalQuestionId_fkey"
  FOREIGN KEY ("finalQuestionId") REFERENCES "FinalQuestion"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FinalAnswer"
  ADD CONSTRAINT "FinalAnswer_participantId_fkey"
  FOREIGN KEY ("participantId") REFERENCES "Participant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "FinalResult" (
  "id" TEXT NOT NULL,
  "finalRoundId" TEXT NOT NULL,
  "participantId" TEXT NOT NULL,
  "correctAnswers" INTEGER NOT NULL,
  "totalResponseTimeMs" INTEGER NOT NULL,
  "position" INTEGER NOT NULL,
  "sortIndex" INTEGER NOT NULL,
  "completedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "FinalResult_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "FinalResult_finalRoundId_participantId_key" ON "FinalResult"("finalRoundId", "participantId");
CREATE UNIQUE INDEX "FinalResult_finalRoundId_sortIndex_key" ON "FinalResult"("finalRoundId", "sortIndex");
CREATE INDEX "FinalResult_finalRoundId_position_idx" ON "FinalResult"("finalRoundId", "position");

ALTER TABLE "FinalResult"
  ADD CONSTRAINT "FinalResult_finalRoundId_fkey"
  FOREIGN KEY ("finalRoundId") REFERENCES "FinalRound"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FinalResult"
  ADD CONSTRAINT "FinalResult_participantId_fkey"
  FOREIGN KEY ("participantId") REFERENCES "Participant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
