CREATE TYPE "RefundKind" AS ENUM ('ORDER','PAYMENT_EXCEPTION');
DROP INDEX "RefundRequest_orderId_key";
ALTER TABLE "RefundRequest" ADD COLUMN "kind" "RefundKind" NOT NULL DEFAULT 'ORDER', ADD COLUMN "dedupeKey" VARCHAR(200);
UPDATE "RefundRequest" SET "dedupeKey"='order:' || "orderId"::text;
ALTER TABLE "RefundRequest" ALTER COLUMN "dedupeKey" SET NOT NULL;
CREATE UNIQUE INDEX "RefundRequest_dedupeKey_key" ON "RefundRequest"("dedupeKey");
CREATE INDEX "RefundRequest_orderId_idx" ON "RefundRequest"("orderId");
