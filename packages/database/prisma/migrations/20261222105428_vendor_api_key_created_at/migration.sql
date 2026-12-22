-- BL-141: when the vendor's current API key was made, so the portal can show it; null = no key.
-- AlterTable
ALTER TABLE "vendors" ADD COLUMN     "apiKeyCreatedAt" TIMESTAMP(3);

-- Hand-written backfill: a key minted before this column existed gets the row's last update as its
-- best-known creation time (what POST /vendors/me/api-keys returned as `createdAt`), so "has a key"
-- and "apiKeyCreatedAt is set" agree from the start.
UPDATE "vendors" SET "apiKeyCreatedAt" = "updatedAt" WHERE "apiKeyHash" IS NOT NULL;
