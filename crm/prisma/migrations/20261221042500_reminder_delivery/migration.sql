-- Minimal delivery events. No subscription endpoints, notification text or coaching notes.
CREATE TABLE "ReminderDelivery" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "targets" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acceptedAt" TIMESTAMP(3),
    "openedAt" TIMESTAMP(3),
    CONSTRAINT "ReminderDelivery_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ReminderDelivery_deviceId_dedupeKey_key" ON "ReminderDelivery"("deviceId", "dedupeKey");
CREATE INDEX "ReminderDelivery_organizationId_createdAt_idx" ON "ReminderDelivery"("organizationId", "createdAt");
CREATE INDEX "ReminderDelivery_userId_createdAt_idx" ON "ReminderDelivery"("userId", "createdAt");
CREATE INDEX "ReminderDelivery_createdAt_idx" ON "ReminderDelivery"("createdAt");
ALTER TABLE "ReminderDelivery" ADD CONSTRAINT "ReminderDelivery_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReminderDelivery" ADD CONSTRAINT "ReminderDelivery_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
