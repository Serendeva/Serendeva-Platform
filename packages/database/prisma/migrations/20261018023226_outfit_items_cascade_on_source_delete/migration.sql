-- DropForeignKey
ALTER TABLE "outfit_items" DROP CONSTRAINT "outfit_items_catalogItemId_fkey";

-- DropForeignKey
ALTER TABLE "outfit_items" DROP CONSTRAINT "outfit_items_garmentId_fkey";

-- AddForeignKey
ALTER TABLE "outfit_items" ADD CONSTRAINT "outfit_items_garmentId_fkey" FOREIGN KEY ("garmentId") REFERENCES "garments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outfit_items" ADD CONSTRAINT "outfit_items_catalogItemId_fkey" FOREIGN KEY ("catalogItemId") REFERENCES "catalog_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
