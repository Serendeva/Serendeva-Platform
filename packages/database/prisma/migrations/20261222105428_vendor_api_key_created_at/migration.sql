-- BL-141: when the vendor's current API key was made, so the portal can show it; null = no key.
-- AlterTable
ALTER TABLE "vendors" ADD COLUMN     "apiKeyCreatedAt" TIMESTAMP(3);

-- Hand-written backfill: a key minted before this column existed gets the row's last update as its
-- best-known creation time (what POST /vendors/me/api-keys returned as `createdAt`), so "has a key"
-- and "apiKeyCreatedAt is set" agree from the start.
UPDATE "vendors" SET "apiKeyCreatedAt" = "updatedAt" WHERE "apiKeyHash" IS NOT NULL;

-- Hand-written CHECK (DATA_LIFECYCLE.md §7 carve-out): a key and its creation time are written and
-- cleared together, so the portal can tell from `apiKeyCreatedAt` alone whether a key exists.
ALTER TABLE "vendors" ADD CONSTRAINT "vendors_api_key_created_at_check"
  CHECK (("apiKeyHash" IS NULL) = ("apiKeyCreatedAt" IS NULL));
