-- El hash permite limitar un mismo código desde varias IP.
-- Las filas anteriores no tienen hash y siguen contando solo por IP.

ALTER TABLE "RateLimitEvent" ADD COLUMN "codeHash" TEXT;

CREATE INDEX "RateLimitEvent_kind_codeHash_createdAt_idx"
ON "RateLimitEvent"("kind", "codeHash", "createdAt");
