ALTER TABLE "FinalRound" ALTER COLUMN "configuredQuestionTimeMs" SET DEFAULT 30000;

UPDATE "FinalRound"
SET "configuredQuestionTimeMs" = 30000
WHERE status::text IN ('NOT_READY', 'READY');

UPDATE "Event"
SET "numberOfFinalists" = 20,
    "numberOfFinalQuestions" = 10
WHERE id = 'event-demo-2026';
