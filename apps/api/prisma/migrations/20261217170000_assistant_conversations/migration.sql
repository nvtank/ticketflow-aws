BEGIN;
CREATE TABLE "AssistantConversation" (
    "id" UUID NOT NULL PRIMARY KEY,
    "userId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "role" "UserRole" NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX "AssistantConversation_userId_role_updatedAt_id_idx"
    ON "AssistantConversation"("userId", "role", "updatedAt", "id");

-- Nullable during the rolling deployment so older API tasks can still finish requests.
ALTER TABLE "AssistantTurn"
    ADD COLUMN "conversationId" UUID REFERENCES "AssistantConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    ADD COLUMN "context" JSONB,
    ADD COLUMN "links" JSONB;
CREATE INDEX "AssistantTurn_conversationId_createdAt_id_idx" ON "AssistantTurn"("conversationId","createdAt","id");

INSERT INTO "AssistantConversation" ("id", "userId", "role", "title", "updatedAt")
SELECT gen_random_uuid(), u.id, u.role, 'Hội thoại trước đây', max(t."createdAt")
FROM "AssistantTurn" t JOIN "User" u ON u.id = t."userId" GROUP BY u.id, u.role;
UPDATE "AssistantTurn" t SET "conversationId" = c.id
FROM "AssistantConversation" c WHERE c."userId" = t."userId";
COMMIT;
