-- Every feature fully flexible, step 1 (2026-11-28): repeat rules, money on reminders, part payback.
ALTER TABLE "items" ADD COLUMN "repeat_rule" JSONB,
ADD COLUMN "money" JSONB;

ALTER TABLE "daftar_entries" ADD COLUMN "paid" DECIMAL(12,2) NOT NULL DEFAULT 0;
