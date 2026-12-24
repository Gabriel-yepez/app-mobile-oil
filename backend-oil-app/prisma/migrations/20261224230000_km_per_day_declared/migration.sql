-- AlterTable
ALTER TABLE "Vehicle" ADD COLUMN     "kmPerDayDeclared" DECIMAL(6,2);

-- En los que nunca se midieron, el ritmo actual ES el declarado. En los medidos
-- ese dato ya se perdió: quedan en null.
UPDATE "Vehicle" SET "kmPerDayDeclared" = "kmPerDay" WHERE "kmPerDaySource" = 'DECLARED';
