-- Masukan opsional peserta setelah mengumpulkan ujian.
CREATE TABLE "exam_feedbacks" (
  "id" UUID NOT NULL,
  "exam_session_id" UUID NOT NULL,
  "competition_subject_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "rating" INTEGER,
  "message" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "exam_feedbacks_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "exam_feedbacks_exam_session_id_fkey" FOREIGN KEY ("exam_session_id") REFERENCES "exam_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "exam_feedbacks_exam_session_id_key" ON "exam_feedbacks"("exam_session_id");
CREATE INDEX "exam_feedbacks_competition_subject_id_created_at_idx" ON "exam_feedbacks"("competition_subject_id", "created_at" DESC);
