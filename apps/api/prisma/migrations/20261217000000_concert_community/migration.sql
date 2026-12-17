-- CreateTable
CREATE TABLE "ConcertGuide" (
    "eventId" UUID NOT NULL,
    "content" JSONB NOT NULL,

    CONSTRAINT "ConcertGuide_pkey" PRIMARY KEY ("eventId")
);

-- CreateTable
CREATE TABLE "EventComment" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "authorId" UUID,
    "sampleKey" TEXT,
    "sampleName" VARCHAR(100),
    "sampleRating" INTEGER,
    "message" VARCHAR(1000) NOT NULL,
    "replyToId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "EventComment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "EventComment_source" CHECK (
      ("authorId" IS NOT NULL AND "sampleKey" IS NULL AND "sampleName" IS NULL AND "sampleRating" IS NULL)
      OR ("authorId" IS NULL AND "sampleKey" IS NOT NULL AND "sampleName" IS NOT NULL AND ("sampleRating" IS NULL OR "sampleRating" BETWEEN 1 AND 5))
    )
);

-- CreateIndex
CREATE UNIQUE INDEX "EventComment_sampleKey_key" ON "EventComment"("sampleKey");

-- CreateIndex
CREATE INDEX "EventComment_eventId_createdAt_id_idx" ON "EventComment"("eventId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "EventComment_authorId_idx" ON "EventComment"("authorId");

-- CreateIndex
CREATE INDEX "EventComment_replyToId_idx" ON "EventComment"("replyToId");

-- AddForeignKey
ALTER TABLE "ConcertGuide" ADD CONSTRAINT "ConcertGuide_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventComment" ADD CONSTRAINT "EventComment_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventComment" ADD CONSTRAINT "EventComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventComment" ADD CONSTRAINT "EventComment_replyToId_fkey" FOREIGN KEY ("replyToId") REFERENCES "EventComment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
