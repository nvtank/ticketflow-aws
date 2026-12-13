-- CreateEnum
CREATE TYPE "RefundStatus" AS ENUM ('REQUESTED', 'APPROVED', 'REJECTED', 'COMPLETED');

-- CreateEnum
CREATE TYPE "TransferStatus" AS ENUM ('PENDING', 'ACCEPTED', 'CANCELLED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "EmailStatus" AS ENUM ('PENDING', 'SENDING', 'SENT', 'FAILED');

-- AlterEnum
ALTER TYPE "EventStatus" ADD VALUE 'POSTPONED';

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "admissionClosesAt" TIMESTAMPTZ(3),
ADD COLUMN     "admissionOpensAt" TIMESTAMPTZ(3),
ADD COLUMN     "dynamicQrEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "manualCodeAllowed" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "scheduleRevision" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Ticket" ADD COLUMN     "credentialRevision" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "ownerId" UUID;

-- AlterTable
ALTER TABLE "CheckIn" ADD COLUMN     "gateId" UUID,
ADD COLUMN     "method" VARCHAR(20) NOT NULL DEFAULT 'QR',
ADD COLUMN     "reason" VARCHAR(500);

-- AlterTable
ALTER TABLE "EventStaffAssignment" ADD COLUMN     "gateIds" UUID[] DEFAULT ARRAY[]::UUID[];

-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "dedupeKey" VARCHAR(200),
ADD COLUMN     "href" VARCHAR(300);

-- CreateTable
CREATE TABLE "EventGate" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "sectionIds" UUID[] DEFAULT ARRAY[]::UUID[],

    CONSTRAINT "EventGate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RefundRequest" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "status" "RefundStatus" NOT NULL DEFAULT 'REQUESTED',
    "amountVnd" INTEGER NOT NULL,
    "reason" VARCHAR(1000) NOT NULL,
    "reviewNote" VARCHAR(1000),
    "reviewedBy" UUID,
    "paymentReference" VARCHAR(150),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "completedAt" TIMESTAMPTZ(3),

    CONSTRAINT "RefundRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TicketTransfer" (
    "id" UUID NOT NULL,
    "ticketId" UUID NOT NULL,
    "senderId" UUID NOT NULL,
    "recipientEmail" VARCHAR(254) NOT NULL,
    "recipientId" UUID,
    "status" "TransferStatus" NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMPTZ(3),

    CONSTRAINT "TicketTransfer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmailDelivery" (
    "id" UUID NOT NULL,
    "dedupeKey" VARCHAR(200) NOT NULL,
    "userId" UUID NOT NULL,
    "to" VARCHAR(254) NOT NULL,
    "subject" VARCHAR(150) NOT NULL,
    "text" TEXT NOT NULL,
    "status" "EmailStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockedAt" TIMESTAMPTZ(3),
    "providerId" VARCHAR(200),
    "lastError" VARCHAR(200),
    "sentAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EventGate_eventId_idx" ON "EventGate"("eventId");

-- CreateIndex
CREATE UNIQUE INDEX "EventGate_eventId_name_key" ON "EventGate"("eventId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "RefundRequest_orderId_key" ON "RefundRequest"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "RefundRequest_paymentReference_key" ON "RefundRequest"("paymentReference");

-- CreateIndex
CREATE INDEX "RefundRequest_status_createdAt_idx" ON "RefundRequest"("status", "createdAt");

-- CreateIndex
CREATE INDEX "TicketTransfer_recipientEmail_status_idx" ON "TicketTransfer"("recipientEmail", "status");

-- CreateIndex
CREATE INDEX "TicketTransfer_ticketId_status_idx" ON "TicketTransfer"("ticketId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "EmailDelivery_dedupeKey_key" ON "EmailDelivery"("dedupeKey");

-- CreateIndex
CREATE INDEX "EmailDelivery_status_nextAttemptAt_idx" ON "EmailDelivery"("status", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "Ticket_ownerId_createdAt_idx" ON "Ticket"("ownerId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_dedupeKey_key" ON "Notification"("dedupeKey");

-- AddForeignKey
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CheckIn" ADD CONSTRAINT "CheckIn_gateId_fkey" FOREIGN KEY ("gateId") REFERENCES "EventGate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventGate" ADD CONSTRAINT "EventGate_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RefundRequest" ADD CONSTRAINT "RefundRequest_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TicketTransfer" ADD CONSTRAINT "TicketTransfer_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Preserve ownership for tickets issued before transfers were introduced.
UPDATE "Ticket" t SET "ownerId"=o."userId" FROM "OrderItem" i JOIN "Order" o ON o.id=i."orderId" WHERE t."orderItemId"=i.id AND t."ownerId" IS NULL;
ALTER TABLE "Event" ADD CONSTRAINT "Event_dynamic_qr_manual_code_check" CHECK (NOT "dynamicQrEnabled" OR NOT "manualCodeAllowed");
ALTER TABLE "Event" ADD CONSTRAINT "Event_admission_window_check" CHECK ("admissionClosesAt" IS NULL OR "admissionOpensAt" IS NULL OR "admissionClosesAt">"admissionOpensAt");
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_credential_revision_check" CHECK ("credentialRevision">0);
ALTER TABLE "RefundRequest" ADD CONSTRAINT "RefundRequest_positive_amount_check" CHECK ("amountVnd">0);
ALTER TABLE "RefundRequest" ADD CONSTRAINT "RefundRequest_completed_receipt_check" CHECK (status<>'COMPLETED' OR ("paymentReference" IS NOT NULL AND "completedAt" IS NOT NULL));
CREATE UNIQUE INDEX "TicketTransfer_one_pending_per_ticket" ON "TicketTransfer" ("ticketId") WHERE status='PENDING';
ALTER TABLE "EventGate" ALTER COLUMN "sectionIds" SET NOT NULL;
ALTER TABLE "EventStaffAssignment" ALTER COLUMN "gateIds" SET NOT NULL;
