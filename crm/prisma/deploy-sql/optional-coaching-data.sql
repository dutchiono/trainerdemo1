-- Additive and safe for existing rows: NULL means not opted in.
ALTER TABLE "Client" ADD COLUMN IF NOT EXISTS "optionalCoachingDataOptInAt" TIMESTAMP(3);
