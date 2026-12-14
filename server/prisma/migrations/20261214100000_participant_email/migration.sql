ALTER TABLE "Participant" ADD COLUMN "email" TEXT;
ALTER TABLE "Participant" ADD COLUMN "emailNormalized" TEXT;

CREATE UNIQUE INDEX "Participant_eventId_emailNormalized_key" ON "Participant"("eventId", "emailNormalized");
