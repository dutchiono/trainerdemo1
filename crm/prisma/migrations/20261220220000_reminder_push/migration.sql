-- Isolate opt-in device metadata from program and customer records.
CREATE TABLE "ReminderPushDevice" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "timeZone" TEXT NOT NULL,
    "lastSentDay" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ReminderPushDevice_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ReminderPushDevice_endpoint_key" ON "ReminderPushDevice"("endpoint");
CREATE INDEX "ReminderPushDevice_userId_idx" ON "ReminderPushDevice"("userId");
ALTER TABLE "ReminderPushDevice" ADD CONSTRAINT "ReminderPushDevice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
