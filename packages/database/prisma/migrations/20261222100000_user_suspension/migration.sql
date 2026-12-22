-- Account suspension (#310): set by an operator, never by the owner. While set the account is
-- inactive and sign-in (password or Google) is refused.
-- AlterTable
ALTER TABLE "users" ADD COLUMN     "suspendedAt" TIMESTAMP(3);
