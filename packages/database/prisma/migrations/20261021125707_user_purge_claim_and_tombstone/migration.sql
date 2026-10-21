-- AlterTable
ALTER TABLE "users" ADD COLUMN     "purgeStartedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "deleted_accounts" (
    "id" TEXT NOT NULL,
    "emailHash" TEXT NOT NULL,
    "deletedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "deleted_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "deleted_accounts_emailHash_key" ON "deleted_accounts"("emailHash");
