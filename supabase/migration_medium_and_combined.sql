-- =========================================================================
-- VidyaCore Migration:
-- 1. Strict Hindi / English Medium Segregation (Student.medium + Hindi Demo Student)
-- 2. Collaborative Multi-Teacher Combined Test Papers (Test.isCombined + TestSection owner/status)
-- Safe to run multiple times (idempotent) in Supabase SQL Editor or psql!
-- =========================================================================

-- 1. Add medium column to Student ('ENGLISH' | 'HINDI')
ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "medium" TEXT NOT NULL DEFAULT 'ENGLISH';

-- 2. Add collaborative combined test paper columns
ALTER TABLE "Test" ADD COLUMN IF NOT EXISTS "isCombined" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "TestSection" ADD COLUMN IF NOT EXISTS "assignedTeacherId" TEXT;
ALTER TABLE "TestSection" ADD COLUMN IF NOT EXISTS "targetQuestions" INTEGER NOT NULL DEFAULT 10;
ALTER TABLE "TestSection" ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'OPEN';
ALTER TABLE "TestSection" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'TestSection_assignedTeacherId_fkey'
  ) THEN
    ALTER TABLE "TestSection"
      ADD CONSTRAINT "TestSection_assignedTeacherId_fkey"
      FOREIGN KEY ("assignedTeacherId") REFERENCES "Teacher"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

ALTER TABLE "TestQuestion" ADD COLUMN IF NOT EXISTS "addedByTeacherId" TEXT;

-- 3. Seed Hindi Medium Demo Student (rohan.hindi@vidyacore.in / Password@123 / 9829012399)
--    + Sample Combined Multi-Teacher Test Paper (PCM)
DO $$
DECLARE
  v_inst_id     TEXT;
  v_sess_id     TEXT;
  v_b12_hi_id   TEXT;
  v_b_en_id     TEXT;
  v_c12_id      TEXT;
  v_phy_id      TEXT;
  v_che_id      TEXT;
  v_mth_id      TEXT;
  v_ch_phy_id   TEXT;
  v_t_phy_id    TEXT;
  v_t_che_id    TEXT;
  v_t_mth_id    TEXT;
  v_pwd_hash    TEXT;
  v_user_hi_id  TEXT := 'user_student_hi_01';
  v_stud_hi_id  TEXT := 'stud_hi_12_01';
  v_q_phy_id    TEXT;
  v_q_mth_id    TEXT;
BEGIN
  SELECT id INTO v_inst_id FROM "Institute" ORDER BY "createdAt" ASC LIMIT 1;
  SELECT id INTO v_sess_id FROM "AcademicSession" WHERE "isCurrent" = true LIMIT 1;
  IF v_sess_id IS NULL THEN
    SELECT id INTO v_sess_id FROM "AcademicSession" LIMIT 1;
  END IF;
  SELECT id INTO v_b12_hi_id FROM "Batch" WHERE code = 'CBSE12-HINDI' LIMIT 1;
  SELECT id INTO v_b_en_id FROM "Batch" WHERE medium = 'ENGLISH' LIMIT 1;
  SELECT id INTO v_c12_id FROM "ClassLevel" WHERE level = 12 LIMIT 1;
  SELECT id INTO v_phy_id FROM "Subject" WHERE lower(name) LIKE '%phys%' LIMIT 1;
  SELECT id INTO v_che_id FROM "Subject" WHERE lower(name) LIKE '%chem%' LIMIT 1;
  SELECT id INTO v_mth_id FROM "Subject" WHERE lower(name) LIKE '%math%' LIMIT 1;
  SELECT id INTO v_ch_phy_id FROM "Chapter" WHERE "subjectId" = v_phy_id LIMIT 1;
  SELECT id INTO v_t_phy_id FROM "Teacher" WHERE "employeeCode" LIKE '%PHY%' OR specialization ILIKE '%phys%' LIMIT 1;
  IF v_t_phy_id IS NULL THEN SELECT id INTO v_t_phy_id FROM "Teacher" LIMIT 1; END IF;
  SELECT id INTO v_t_che_id FROM "Teacher" WHERE specialization ILIKE '%chem%' LIMIT 1;
  IF v_t_che_id IS NULL THEN v_t_che_id := v_t_phy_id; END IF;
  SELECT id INTO v_t_mth_id FROM "Teacher" WHERE specialization ILIKE '%math%' LIMIT 1;
  IF v_t_mth_id IS NULL THEN v_t_mth_id := v_t_phy_id; END IF;

  -- Reuse exact bcrypt hash of Password@123 from existing demo user
  SELECT "passwordHash" INTO v_pwd_hash FROM "User" WHERE email = 'aarav@vidyacore.in' LIMIT 1;

  IF v_inst_id IS NULL OR v_pwd_hash IS NULL THEN
    RAISE NOTICE 'Base seed data missing; run seed.sql first.';
    RETURN;
  END IF;

  -- Ensure existing English batch students are explicitly marked ENGLISH
  UPDATE "Student" SET medium = 'ENGLISH' WHERE medium IS NULL;

  -- Create Hindi Medium Demo Student (Class 12)
  INSERT INTO "User" (id, "instituteId", email, "passwordHash", "fullName", phone, role, state, "isActive", "phoneVerified", "updatedAt")
  VALUES (
    v_user_hi_id, v_inst_id, 'rohan.hindi@vidyacore.in', v_pwd_hash,
    'रोहन कुमार', '9829012399', 'STUDENT', 'Rajasthan', true, true, CURRENT_TIMESTAMP
  )
  ON CONFLICT (email) DO NOTHING;

  SELECT id INTO v_user_hi_id FROM "User" WHERE email = 'rohan.hindi@vidyacore.in' LIMIT 1;

  INSERT INTO "Student" (id, "userId", "rollNumber", "classLevelId", "targetExam", medium, state)
  VALUES (v_stud_hi_id, v_user_hi_id, 'VC27-HI1201', v_c12_id, 'CBSE', 'HINDI', 'Rajasthan')
  ON CONFLICT ("userId") DO UPDATE SET medium = 'HINDI';

  SELECT id INTO v_stud_hi_id FROM "Student" WHERE "userId" = v_user_hi_id LIMIT 1;

  -- Enroll Rohan in Class 12 Hindi batch
  IF v_b12_hi_id IS NOT NULL THEN
    INSERT INTO "BatchEnrollment" (id, "batchId", "studentId", "isActive")
    VALUES ('enr_hi_12_01', v_b12_hi_id, v_stud_hi_id, true)
    ON CONFLICT ("batchId", "studentId") DO NOTHING;
  END IF;

  -- Hindi Timetable slots for Class 12 Hindi batch
  IF v_b12_hi_id IS NOT NULL AND v_phy_id IS NOT NULL AND v_t_phy_id IS NOT NULL THEN
    INSERT INTO "Timetable" (id, "batchId", "subjectId", "teacherId", "dayOfWeek", "startTime", "endTime", room, "isOnline")
    VALUES
      ('tt_hi_12_mon', v_b12_hi_id, v_phy_id, v_t_phy_id, 1, '16:00', '17:00', 'हिंदी स्टूडियो 1', true),
      ('tt_hi_12_wed', v_b12_hi_id, COALESCE(v_mth_id, v_phy_id), v_t_mth_id, 3, '16:00', '17:00', 'हिंदी स्टूडियो 1', true),
      ('tt_hi_12_fri', v_b12_hi_id, COALESCE(v_che_id, v_phy_id), v_t_che_id, 5, '16:00', '17:00', 'हिंदी स्टूडियो 1', true)
    ON CONFLICT (id) DO NOTHING;
  END IF;

  -- Hindi Study Material
  IF v_phy_id IS NOT NULL AND v_t_phy_id IS NOT NULL THEN
    INSERT INTO "StudyMaterial" (id, "subjectId", "chapterId", "batchId", "uploadedById", title, description, "materialType", medium, "fileUrl", "fileSizeKb", "classLabel")
    VALUES (
      'mat_hi_12_notes', v_phy_id, v_ch_phy_id, v_b12_hi_id, v_t_phy_id,
      'कक्षा 12 भौतिक विज्ञान — स्थिरवैद्युतिकी सूत्र पत्रक (हिंदी)',
      'गाउस का नियम, कूलॉम नियम और विद्युत विभव के सभी महत्वपूर्ण सूत्र हिंदी माध्यम में।',
      'FORMULA_SHEET', 'HINDI', '/images/sample-physics-sheet.jpg', 142, 'Class 12'
    )
    ON CONFLICT (id) DO NOTHING;
  END IF;

  -- Hindi AI Recommendation for Rohan
  INSERT INTO "AIRecommendation" (id, "studentId", category, priority, title, summary, "actionItems", status, "generatedBy")
  VALUES (
    'airec_hi_01', v_stud_hi_id, 'REVISION_PLAN', 'MEDIUM',
    'कक्षा 12 बोर्ड — 7-दिवसीय हिंदी माध्यम पुनरावलोकन योजना',
    'भौतिक विज्ञान के गाउस नियम एवं जड़त्व आघूर्ण पर विशेष ध्यान दें। प्रतिदिन 15 अभ्यास प्रश्न हल करने से बोर्ड परीक्षा में 90%+ अंक प्राप्त करने में मदद मिलेगी।',
    '["कक्षा 12 हिंदी ऑनलाइन मॉक टेस्ट दें","हस्तलिखित उत्तर-पुस्तिका अपलोड कर शिक्षक जाँच कराएँ","सूत्र पत्रक प्रतिदिन 15 मिनट दोहराएँ"]'::jsonb,
    'ACTIVE', 'VIDYACORE_AI_ENGINE'
  )
  ON CONFLICT (id) DO NOTHING;

  -- Sample Hindi Attendance so dashboard percentage renders cleanly
  IF v_b12_hi_id IS NOT NULL THEN
    INSERT INTO "Attendance" (id, "batchId", "studentId", date, status, "sessionTag")
    VALUES
      ('att_hi_01', v_b12_hi_id, v_stud_hi_id, CURRENT_DATE - 3, 'PRESENT', 'हिंदी भौतिकी कक्षा'),
      ('att_hi_02', v_b12_hi_id, v_stud_hi_id, CURRENT_DATE - 2, 'PRESENT', 'हिंदी गणित कक्षा'),
      ('att_hi_03', v_b12_hi_id, v_stud_hi_id, CURRENT_DATE - 1, 'PRESENT', 'हिंदी रसायन कक्षा')
    ON CONFLICT (id) DO NOTHING;
  END IF;

  -- Sample Combined Multi-Teacher Test Paper (PCM — English Medium)
  INSERT INTO "Test" (
    id, "instituteId", "academicSessionId", "createdById", title, code, description, instructions,
    "examTrack", category, medium, "durationMinutes", "totalMarks", "isAllIndia", "isCombined",
    "resultsPublished", "showSolutions", "rankingsVisible", "approvalStatus",
    "scheduledStartAt", "scheduledEndAt", "updatedAt"
  )
  VALUES (
    'test_cmb_pcm_01', v_inst_id, v_sess_id, v_t_phy_id,
    'Combined PCM Mock Test #01 (Multi-Teacher Collaborative)', 'CMB-PCM-01',
    'Collaborative paper where Physics, Chemistry, and Mathematics faculty each add questions inside their own assigned section.',
    '+4 for correct answer, -1 for incorrect MCQ.',
    'JEE_MAIN', 'MOCK', 'ENGLISH', 180, 8, false, true,
    true, true, true, 'DRAFT',
    CURRENT_TIMESTAMP + INTERVAL '2 days', CURRENT_TIMESTAMP + INTERVAL '14 days', CURRENT_TIMESTAMP
  )
  ON CONFLICT (code) DO NOTHING;

  INSERT INTO "TestSection" (id, "testId", "subjectId", "assignedTeacherId", name, "targetQuestions", status, "positiveMarks", "negativeMarks", "orderIndex", "updatedAt")
  VALUES
    ('sec_cmb_phy', 'test_cmb_pcm_01', v_phy_id, v_t_phy_id, 'Section A — Physics', 5, 'OPEN', 4, 1, 0, CURRENT_TIMESTAMP),
    ('sec_cmb_che', 'test_cmb_pcm_01', v_che_id, v_t_che_id, 'Section B — Chemistry', 5, 'OPEN', 4, 1, 1, CURRENT_TIMESTAMP),
    ('sec_cmb_mth', 'test_cmb_pcm_01', v_mth_id, v_t_mth_id, 'Section C — Mathematics', 5, 'OPEN', 4, 1, 2, CURRENT_TIMESTAMP)
  ON CONFLICT (id) DO NOTHING;

  IF v_b_en_id IS NOT NULL THEN
    INSERT INTO "TestBatch" (id, "testId", "batchId")
    VALUES ('tb_cmb_pcm_01', 'test_cmb_pcm_01', v_b_en_id)
    ON CONFLICT ("testId", "batchId") DO NOTHING;
  END IF;

  -- Seed 1 existing English question into Physics & Maths sections so teachers immediately see how it looks
  SELECT id INTO v_q_phy_id FROM "Question" WHERE "subjectId" = v_phy_id AND medium = 'ENGLISH' LIMIT 1;
  SELECT id INTO v_q_mth_id FROM "Question" WHERE "subjectId" = v_mth_id AND medium = 'ENGLISH' LIMIT 1;

  IF v_q_phy_id IS NOT NULL THEN
    INSERT INTO "TestQuestion" (id, "sectionId", "questionId", "addedByTeacherId", "orderIndex", "positiveMarks", "negativeMarks")
    VALUES ('tq_cmb_phy_1', 'sec_cmb_phy', v_q_phy_id, v_t_phy_id, 0, 4, 1)
    ON CONFLICT ("sectionId", "questionId") DO NOTHING;
  END IF;
  IF v_q_mth_id IS NOT NULL THEN
    INSERT INTO "TestQuestion" (id, "sectionId", "questionId", "addedByTeacherId", "orderIndex", "positiveMarks", "negativeMarks")
    VALUES ('tq_cmb_mth_1', 'sec_cmb_mth', v_q_mth_id, v_t_mth_id, 0, 4, 1)
    ON CONFLICT ("sectionId", "questionId") DO NOTHING;
  END IF;

  -- Recalculate sample combined paper totalMarks
  UPDATE "Test"
  SET "totalMarks" = COALESCE((
    SELECT SUM(tq."positiveMarks")
    FROM "TestQuestion" tq
    JOIN "TestSection" ts ON ts.id = tq."sectionId"
    WHERE ts."testId" = 'test_cmb_pcm_01'
  ), 0)
  WHERE id = 'test_cmb_pcm_01';

END $$;
