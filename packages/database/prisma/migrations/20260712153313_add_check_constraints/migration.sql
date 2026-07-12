-- Hand-written constraints Prisma's DSL can't express (DATABASE_SCHEMA.md §5, DATA_LIFECYCLE.md §7).

-- OutfitItem: exactly one of garmentId / catalogItemId must be set (XOR).
ALTER TABLE "outfit_items"
  ADD CONSTRAINT "outfit_items_source_xor"
  CHECK (("garmentId" IS NULL) <> ("catalogItemId" IS NULL));

-- Case-insensitive unique email (defense in depth; emails are also lowercased at the app layer).
CREATE UNIQUE INDEX "users_email_lower_key" ON "users" (lower("email"));
