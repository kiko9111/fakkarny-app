
-- AlterTable
ALTER TABLE "items" ADD COLUMN     "details" JSONB;

-- CreateTable
CREATE TABLE "rotations" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "circle_id" UUID,
    "title" TEXT NOT NULL,
    "people" JSONB NOT NULL,
    "turn" INTEGER NOT NULL DEFAULT 0,
    "repeat_rule" JSONB NOT NULL,
    "time_zone" TEXT NOT NULL,
    "next_at" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rotations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "rotations_user_id_idx" ON "rotations"("user_id");

-- CreateIndex
CREATE INDEX "rotations_circle_id_idx" ON "rotations"("circle_id");

-- CreateIndex
CREATE INDEX "rotations_active_next_at_idx" ON "rotations"("active", "next_at");

-- AddForeignKey
ALTER TABLE "rotations" ADD CONSTRAINT "rotations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rotations" ADD CONSTRAINT "rotations_circle_id_fkey" FOREIGN KEY ("circle_id") REFERENCES "circles"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Row level security on, no policies (the API connects as the owner).
ALTER TABLE "rotations" ENABLE ROW LEVEL SECURITY;
