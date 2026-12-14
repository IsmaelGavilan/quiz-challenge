-- Copia inmutable de las preguntas ya asignadas.
-- Las partidas existentes se rellenan con el banco actual: es el único contenido
-- que había guardado. A partir de esta migración, ese contenido ya no cambia
-- si alguien edita Question o QuestionTranslation.

ALTER TABLE "SessionQuestion" ADD COLUMN "correctOptionId" TEXT;
ALTER TABLE "SessionQuestion" ADD COLUMN "category" TEXT;

CREATE TABLE "SessionQuestionTranslation" (
    "sessionId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "language" "Language" NOT NULL,
    "text" TEXT NOT NULL,
    "optionA" TEXT NOT NULL,
    "optionB" TEXT NOT NULL,
    "optionC" TEXT NOT NULL,

    CONSTRAINT "SessionQuestionTranslation_pkey" PRIMARY KEY ("sessionId","position","language")
);

UPDATE "SessionQuestion" AS sq
SET
    "correctOptionId" = q."correctOptionId",
    "category" = q."category"
FROM "Question" AS q
WHERE sq."questionId" = q."id";

INSERT INTO "SessionQuestionTranslation" ("sessionId", "position", "language", "text", "optionA", "optionB", "optionC")
SELECT sq."sessionId", sq."position", qt."language", qt."text", qt."optionA", qt."optionB", qt."optionC"
FROM "SessionQuestion" AS sq
INNER JOIN "QuestionTranslation" AS qt ON qt."questionId" = sq."questionId";

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM "SessionQuestion"
        WHERE "correctOptionId" IS NULL OR "category" IS NULL
    ) THEN
        RAISE EXCEPTION 'No se pudo copiar la pregunta de una partida ya iniciada';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM "SessionQuestion" AS sq
        WHERE (
            SELECT COUNT(*)
            FROM "SessionQuestionTranslation" AS translation
            WHERE translation."sessionId" = sq."sessionId"
              AND translation."position" = sq."position"
              AND translation."language" IN ('es', 'ca', 'en')
        ) < 3
    ) THEN
        RAISE EXCEPTION 'No se pudieron copiar los tres idiomas de una partida ya iniciada';
    END IF;
END $$;

ALTER TABLE "SessionQuestion" ALTER COLUMN "correctOptionId" SET NOT NULL;
ALTER TABLE "SessionQuestion" ALTER COLUMN "category" SET NOT NULL;

ALTER TABLE "SessionQuestionTranslation"
ADD CONSTRAINT "SessionQuestionTranslation_sessionId_position_fkey"
FOREIGN KEY ("sessionId", "position")
REFERENCES "SessionQuestion"("sessionId", "position")
ON DELETE CASCADE ON UPDATE CASCADE;
