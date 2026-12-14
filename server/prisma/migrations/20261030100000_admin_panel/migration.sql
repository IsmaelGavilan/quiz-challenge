-- Panel administrador, categorías y departamentos por evento.
-- No borra participantes, partidas, snapshots ni hashes de recuperación.

ALTER TYPE "QuestionStatus" ADD VALUE 'archived';
ALTER TYPE "RateLimitKind" ADD VALUE 'adminLogin';

CREATE TYPE "AdminRole" AS ENUM ('SUPER_ADMIN', 'ADMIN');

ALTER TABLE "Event" ADD COLUMN "description" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Event" ADD COLUMN "numberOfFinalQuestions" INTEGER NOT NULL DEFAULT 10;
ALTER TABLE "Event" ADD COLUMN "languages" TEXT NOT NULL DEFAULT 'es,ca,en';

ALTER TABLE "Department" ADD COLUMN "slug" TEXT;
ALTER TABLE "Department" ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Department" ADD COLUMN "surrogateId" TEXT;

UPDATE "Department"
SET
    "slug" = "id",
    "surrogateId" = md5("eventId" || ':' || "id");

ALTER TABLE "Participant" DROP CONSTRAINT "Participant_departmentId_fkey";

UPDATE "Participant" AS participant
SET "departmentId" = department."surrogateId"
FROM "Department" AS department
WHERE participant."departmentId" = department."id"
  AND participant."eventId" = department."eventId";

DROP INDEX "Department_eventId_name_key";
ALTER TABLE "Department" DROP CONSTRAINT "Department_pkey";
ALTER TABLE "Department" DROP COLUMN "id";
ALTER TABLE "Department" RENAME COLUMN "surrogateId" TO "id";
ALTER TABLE "Department" ALTER COLUMN "id" SET NOT NULL;
ALTER TABLE "Department" ALTER COLUMN "slug" SET NOT NULL;
ALTER TABLE "Department" ADD CONSTRAINT "Department_pkey" PRIMARY KEY ("id");

CREATE UNIQUE INDEX "Department_eventId_slug_key" ON "Department"("eventId", "slug");
CREATE UNIQUE INDEX "Department_eventId_name_key" ON "Department"("eventId", "name");
CREATE INDEX "Department_eventId_isActive_idx" ON "Department"("eventId", "isActive");

ALTER TABLE "Participant"
ADD CONSTRAINT "Participant_departmentId_fkey"
FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "Category" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Category_pkey" PRIMARY KEY ("id")
);

INSERT INTO "Category" ("id", "eventId", "name", "slug", "isActive", "createdAt", "updatedAt")
SELECT
    md5(question."eventId" || ':cat:' || question."category"),
    question."eventId",
    question."category",
    CASE
        WHEN length(trim(both '-' from lower(regexp_replace(question."category", '[^a-zA-Z0-9]+', '-', 'g')))) > 0
        THEN trim(both '-' from lower(regexp_replace(question."category", '[^a-zA-Z0-9]+', '-', 'g')))
        ELSE 'general'
    END,
    true,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM "Question" AS question
GROUP BY question."eventId", question."category";

CREATE UNIQUE INDEX "Category_eventId_slug_key" ON "Category"("eventId", "slug");
CREATE INDEX "Category_eventId_isActive_idx" ON "Category"("eventId", "isActive");

ALTER TABLE "Category"
ADD CONSTRAINT "Category_eventId_fkey"
FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Question" ADD COLUMN "categoryId" TEXT;

UPDATE "Question" AS question
SET "categoryId" = category."id"
FROM "Category" AS category
WHERE question."eventId" = category."eventId"
  AND question."category" = category."name";

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM "Question" WHERE "categoryId" IS NULL) THEN
        RAISE EXCEPTION 'No se pudo relacionar una pregunta con su categoría';
    END IF;
    IF EXISTS (
        SELECT 1 FROM "Participant" AS participant
        LEFT JOIN "Department" AS department ON department."id" = participant."departmentId"
        WHERE department."id" IS NULL
    ) THEN
        RAISE EXCEPTION 'Un participante quedó sin departamento';
    END IF;
END $$;

ALTER TABLE "Question" ALTER COLUMN "categoryId" SET NOT NULL;

ALTER TABLE "Question"
ADD CONSTRAINT "Question_categoryId_fkey"
FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "Question_eventId_categoryId_idx" ON "Question"("eventId", "categoryId");
CREATE INDEX "Question_eventId_updatedAt_idx" ON "Question"("eventId", "updatedAt");

CREATE TABLE "FinalSelection" (
    "eventId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "FinalSelection_pkey" PRIMARY KEY ("eventId","questionId")
);

CREATE UNIQUE INDEX "FinalSelection_eventId_position_key" ON "FinalSelection"("eventId", "position");

ALTER TABLE "FinalSelection"
ADD CONSTRAINT "FinalSelection_eventId_fkey"
FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "FinalSelection"
ADD CONSTRAINT "FinalSelection_questionId_fkey"
FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "AdminUser" (
    "id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "usernameNormalized" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "AdminRole" NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "mfaEnabled" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "lastLoginAt" TIMESTAMP(3),

    CONSTRAINT "AdminUser_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AdminUser_usernameNormalized_key" ON "AdminUser"("usernameNormalized");

CREATE TABLE "AdminSession" (
    "id" TEXT NOT NULL,
    "adminUserId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "absoluteExpiresAt" TIMESTAMP(3) NOT NULL,
    "idleExpiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "AdminSession_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AdminSession_tokenHash_key" ON "AdminSession"("tokenHash");
CREATE INDEX "AdminSession_adminUserId_idx" ON "AdminSession"("adminUserId");

ALTER TABLE "AdminSession"
ADD CONSTRAINT "AdminSession_adminUserId_fkey"
FOREIGN KEY ("adminUserId") REFERENCES "AdminUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "AdminInvitation" (
    "id" TEXT NOT NULL,
    "adminUserId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminInvitation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AdminInvitation_tokenHash_key" ON "AdminInvitation"("tokenHash");
CREATE INDEX "AdminInvitation_adminUserId_idx" ON "AdminInvitation"("adminUserId");

ALTER TABLE "AdminInvitation"
ADD CONSTRAINT "AdminInvitation_adminUserId_fkey"
FOREIGN KEY ("adminUserId") REFERENCES "AdminUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "AdminAuditLog" (
    "id" TEXT NOT NULL,
    "adminUserId" TEXT,
    "eventId" TEXT,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "ip" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminAuditLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AdminAuditLog_createdAt_idx" ON "AdminAuditLog"("createdAt");
CREATE INDEX "AdminAuditLog_adminUserId_idx" ON "AdminAuditLog"("adminUserId");

ALTER TABLE "AdminAuditLog"
ADD CONSTRAINT "AdminAuditLog_adminUserId_fkey"
FOREIGN KEY ("adminUserId") REFERENCES "AdminUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;
