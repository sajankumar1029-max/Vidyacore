-- =====================================================================
-- VidyaCore Feature Upgrade Migration (Safe & Idempotent — Zero Data Loss)
-- Run ONCE in Supabase SQL Editor (Project fqxbubasjwtuubltvuzs)
-- Covers:
--   1. Teacher Attendance & Class Duration Monitoring (LiveClass columns)
--   2. Hindi Medium Support (medium column for Class 10 & 12)
--   3. Scheduled Parent-Teacher Meetings (ParentTeacherMeeting table)
--   4. Sample Hindi Medium Class 10 & 12 content + Sample PTM
-- =====================================================================

-- 1. Teacher Attendance & Duration columns on LiveClass
ALTER TABLE "LiveClass"
  ADD COLUMN IF NOT EXISTS "teacherJoinedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "teacherEndedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "actualDurationMin" INTEGER,
  ADD COLUMN IF NOT EXISTS "joinLog" JSONB;

-- 2. Medium column ('ENGLISH' | 'HINDI' | 'BILINGUAL')
ALTER TABLE "Batch"         ADD COLUMN IF NOT EXISTS "medium" TEXT NOT NULL DEFAULT 'ENGLISH';
ALTER TABLE "Question"      ADD COLUMN IF NOT EXISTS "medium" TEXT NOT NULL DEFAULT 'ENGLISH';
ALTER TABLE "Test"          ADD COLUMN IF NOT EXISTS "medium" TEXT NOT NULL DEFAULT 'ENGLISH';
ALTER TABLE "Homework"      ADD COLUMN IF NOT EXISTS "medium" TEXT NOT NULL DEFAULT 'ENGLISH';
ALTER TABLE "LiveClass"     ADD COLUMN IF NOT EXISTS "medium" TEXT NOT NULL DEFAULT 'ENGLISH';
ALTER TABLE "RecordedClass" ADD COLUMN IF NOT EXISTS "medium" TEXT NOT NULL DEFAULT 'ENGLISH';
ALTER TABLE "StudyMaterial" ADD COLUMN IF NOT EXISTS "medium" TEXT NOT NULL DEFAULT 'ENGLISH';

-- 2b. Mandatory Mobile Number + OTP Verification columns on User
ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "phoneVerified" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "otpCodeHash"   TEXT,
  ADD COLUMN IF NOT EXISTS "otpExpiry"     TIMESTAMP(3);

-- 3. ParentTeacherMeeting table
CREATE TABLE IF NOT EXISTS "ParentTeacherMeeting" (
  "id"          TEXT NOT NULL,
  "instituteId" TEXT NOT NULL,
  "teacherId"   TEXT NOT NULL,
  "parentId"    TEXT,
  "studentId"   TEXT,
  "batchId"     TEXT,
  "title"       TEXT NOT NULL,
  "agenda"      TEXT,
  "meetingUrl"  TEXT NOT NULL,
  "roomCode"    TEXT NOT NULL,
  "scheduledAt" TIMESTAMP(3) NOT NULL,
  "durationMin" INTEGER NOT NULL DEFAULT 30,
  "status"      TEXT NOT NULL DEFAULT 'SCHEDULED',
  "notes"       TEXT,
  "createdById" TEXT,
  "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ParentTeacherMeeting_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ParentTeacherMeeting_roomCode_key" ON "ParentTeacherMeeting"("roomCode");
CREATE INDEX IF NOT EXISTS "ParentTeacherMeeting_instituteId_scheduledAt_idx" ON "ParentTeacherMeeting"("instituteId", "scheduledAt");
CREATE INDEX IF NOT EXISTS "ParentTeacherMeeting_teacherId_scheduledAt_idx" ON "ParentTeacherMeeting"("teacherId", "scheduledAt");
CREATE INDEX IF NOT EXISTS "ParentTeacherMeeting_parentId_scheduledAt_idx" ON "ParentTeacherMeeting"("parentId", "scheduledAt");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ParentTeacherMeeting_teacherId_fkey') THEN
    ALTER TABLE "ParentTeacherMeeting"
      ADD CONSTRAINT "ParentTeacherMeeting_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "Teacher"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ParentTeacherMeeting_parentId_fkey') THEN
    ALTER TABLE "ParentTeacherMeeting"
      ADD CONSTRAINT "ParentTeacherMeeting_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Parent"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ParentTeacherMeeting_studentId_fkey') THEN
    ALTER TABLE "ParentTeacherMeeting"
      ADD CONSTRAINT "ParentTeacherMeeting_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ParentTeacherMeeting_batchId_fkey') THEN
    ALTER TABLE "ParentTeacherMeeting"
      ADD CONSTRAINT "ParentTeacherMeeting_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "Batch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- 4. Seed Sample Hindi Medium (Class 10 & Class 12) + Sample PTM + Teacher Join Log
DO $$
DECLARE
  v_inst_id   TEXT;
  v_sess_id   TEXT;
  v_course_id TEXT;
  v_c10_id    TEXT;
  v_c12_id    TEXT;
  v_phy_id    TEXT;
  v_chem_id   TEXT;
  v_math_id   TEXT;
  v_ch_phy_id TEXT;
  v_ch_mth_id TEXT;
  v_t_phy_id  TEXT;
  v_t_mth_id  TEXT;
  v_parent_id TEXT;
  v_stud_id   TEXT;
  v_b10_id    TEXT;
  v_b12_id    TEXT;
  v_q10_1     TEXT := 'q_hi_10_phy_1';
  v_q10_2     TEXT := 'q_hi_10_mth_1';
  v_q12_1     TEXT := 'q_hi_12_phy_1';
  v_q12_2     TEXT := 'q_hi_12_phy_2';
BEGIN
  SELECT id INTO v_inst_id FROM "Institute" WHERE code = 'VC-KOTA' LIMIT 1;
  IF v_inst_id IS NULL THEN RETURN; END IF;

  SELECT id INTO v_sess_id FROM "AcademicSession" WHERE "instituteId" = v_inst_id LIMIT 1;
  SELECT id INTO v_course_id FROM "Course" WHERE "instituteId" = v_inst_id AND code = 'CBSE-12' LIMIT 1;
  IF v_course_id IS NULL THEN SELECT id INTO v_course_id FROM "Course" WHERE "instituteId" = v_inst_id LIMIT 1; END IF;
  SELECT id INTO v_c10_id FROM "ClassLevel" WHERE "instituteId" = v_inst_id AND level = 10 LIMIT 1;
  SELECT id INTO v_c12_id FROM "ClassLevel" WHERE "instituteId" = v_inst_id AND level = 12 LIMIT 1;
  SELECT id INTO v_phy_id FROM "Subject" WHERE "instituteId" = v_inst_id AND code = 'PHY' LIMIT 1;
  SELECT id INTO v_chem_id FROM "Subject" WHERE "instituteId" = v_inst_id AND code = 'CHEM' LIMIT 1;
  SELECT id INTO v_math_id FROM "Subject" WHERE "instituteId" = v_inst_id AND code = 'MATH' LIMIT 1;
  SELECT id INTO v_ch_phy_id FROM "Chapter" WHERE "subjectId" = v_phy_id LIMIT 1;
  SELECT id INTO v_ch_mth_id FROM "Chapter" WHERE "subjectId" = v_math_id LIMIT 1;
  SELECT id INTO v_t_phy_id FROM "Teacher" WHERE "employeeCode" = 'FAC-PHY-01' LIMIT 1;
  SELECT id INTO v_t_mth_id FROM "Teacher" WHERE "employeeCode" = 'FAC-MTH-03' LIMIT 1;
  SELECT p.id INTO v_parent_id FROM "Parent" p JOIN "User" u ON u.id = p."userId" WHERE u.email = 'parent.sharma@vidyacore.in' LIMIT 1;
  SELECT s.id INTO v_stud_id FROM "Student" s JOIN "User" u ON u.id = s."userId" WHERE u.email = 'aarav@vidyacore.in' LIMIT 1;

  -- Hindi Medium Batches (Class 10 & Class 12)
  INSERT INTO "Batch" (id, "instituteId", "academicSessionId", "courseId", "classLevelId", name, code, medium, capacity)
  VALUES ('batch_hi_10', v_inst_id, v_sess_id, v_course_id, v_c10_id, 'कक्षा 10 हिंदी माध्यम (बोर्ड 2027)', 'CBSE10-HINDI', 'HINDI', 60)
  ON CONFLICT (code, "instituteId") DO NOTHING;

  INSERT INTO "Batch" (id, "instituteId", "academicSessionId", "courseId", "classLevelId", name, code, medium, capacity)
  VALUES ('batch_hi_12', v_inst_id, v_sess_id, v_course_id, v_c12_id, 'कक्षा 12 हिंदी माध्यम (बोर्ड 2027)', 'CBSE12-HINDI', 'HINDI', 60)
  ON CONFLICT (code, "instituteId") DO NOTHING;

  SELECT id INTO v_b10_id FROM "Batch" WHERE code = 'CBSE10-HINDI' LIMIT 1;
  SELECT id INTO v_b12_id FROM "Batch" WHERE code = 'CBSE12-HINDI' LIMIT 1;

  -- Hindi Medium Questions (Class 10)
  INSERT INTO "Question" (id, "subjectId", "chapterId", "createdById", "examTrack", "classLabel", medium, type, difficulty, prompt, "positiveMarks", "negativeMarks", "approvalStatus", tags, "updatedAt")
  VALUES (v_q10_1, v_phy_id, v_ch_phy_id, v_t_phy_id, 'CBSE', 'Class 10', 'HINDI', 'SINGLE_CHOICE', 'EASY',
    'ओम के नियम (Ohm''s Law) के अनुसार किसी चालक के सिरों के बीच विभवांतर (V) और प्रवाहित विद्युत धारा (I) में क्या संबंध होता है?',
    4, 0, 'APPROVED', ARRAY['CBSE','HINDI','CLASS_10'], CURRENT_TIMESTAMP)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO "QuestionOption" (id, "questionId", label, text, "isCorrect", "orderIndex") VALUES
    ('opt_hi_10_1a', v_q10_1, 'A', 'V = I × R (नियत ताप पर)', true, 0),
    ('opt_hi_10_1b', v_q10_1, 'B', 'V = I / R', false, 1),
    ('opt_hi_10_1c', v_q10_1, 'C', 'V = R / I', false, 2),
    ('opt_hi_10_1d', v_q10_1, 'D', 'V = I² × R', false, 3)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO "QuestionSolution" (id, "questionId", "solutionText", "keyConcept", "updatedAt")
  VALUES ('sol_hi_10_1', v_q10_1, 'स्थिर ताप पर किसी चालक में प्रवाहित धारा (I) उसके सिरों के बीच विभवांतर (V) के समानुपाती होती है। अतः V = I × R, जहाँ R प्रतिरोध है।', 'ओम का नियम', CURRENT_TIMESTAMP)
  ON CONFLICT ("questionId") DO NOTHING;

  INSERT INTO "Question" (id, "subjectId", "chapterId", "createdById", "examTrack", "classLabel", medium, type, difficulty, prompt, "numericalAnswer", "positiveMarks", "negativeMarks", "approvalStatus", tags, "updatedAt")
  VALUES (v_q10_2, v_math_id, v_ch_mth_id, v_t_mth_id, 'CBSE', 'Class 10', 'HINDI', 'INTEGER', 'MEDIUM',
    'यदि द्विघात समीकरण x² - 5x + 6 = 0 के मूल α और β हैं, तो α + β का मान ज्ञात कीजिए।',
    5, 4, 0, 'APPROVED', ARRAY['CBSE','HINDI','CLASS_10'], CURRENT_TIMESTAMP)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO "QuestionSolution" (id, "questionId", "solutionText", "keyConcept", "updatedAt")
  VALUES ('sol_hi_10_2', v_q10_2, 'द्विघात समीकरण ax² + bx + c = 0 में मूलों का योगफल α + β = -b/a = -(-5)/1 = 5।', 'द्विघात समीकरण के मूल', CURRENT_TIMESTAMP)
  ON CONFLICT ("questionId") DO NOTHING;

  -- Hindi Medium Questions (Class 12)
  INSERT INTO "Question" (id, "subjectId", "chapterId", "createdById", "examTrack", "classLabel", medium, type, difficulty, prompt, "positiveMarks", "negativeMarks", "approvalStatus", tags, "updatedAt")
  VALUES (v_q12_1, v_phy_id, v_ch_phy_id, v_t_phy_id, 'CBSE', 'Class 12', 'HINDI', 'SINGLE_CHOICE', 'MEDIUM',
    'समान द्रव्यमान M तथा त्रिज्या R वाली एकसमान वृत्ताकार चकती का उसके केंद्र से होकर जाने वाली लंबवत अक्ष के परितः जड़त्व आघूर्ण (Moment of Inertia) क्या होगा?',
    4, 1, 'APPROVED', ARRAY['CBSE','HINDI','CLASS_12'], CURRENT_TIMESTAMP)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO "QuestionOption" (id, "questionId", label, text, "isCorrect", "orderIndex") VALUES
    ('opt_hi_12_1a', v_q12_1, 'A', '½ MR²', true, 0),
    ('opt_hi_12_1b', v_q12_1, 'B', 'MR²', false, 1),
    ('opt_hi_12_1c', v_q12_1, 'C', '⅖ MR²', false, 2),
    ('opt_hi_12_1d', v_q12_1, 'D', '¼ MR²', false, 3)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO "QuestionSolution" (id, "questionId", "solutionText", "keyConcept", "updatedAt")
  VALUES ('sol_hi_12_1', v_q12_1, 'समाकलन I = ∫₀ᴿ r² dm द्वारा, जहाँ dm = (2M/R²) r dr है, हल करने पर I = ½ MR² प्राप्त होता है।', 'जड़त्व आघूर्ण', CURRENT_TIMESTAMP)
  ON CONFLICT ("questionId") DO NOTHING;

  INSERT INTO "Question" (id, "subjectId", "chapterId", "createdById", "examTrack", "classLabel", medium, type, difficulty, prompt, "positiveMarks", "negativeMarks", "approvalStatus", tags, "updatedAt")
  VALUES (v_q12_2, v_phy_id, v_ch_phy_id, v_t_phy_id, 'CBSE', 'Class 12', 'HINDI', 'ASSERTION_REASON', 'MEDIUM',
    'अभिकथन (A): एक खोखले आवेशित गोलीय कोश के भीतर प्रत्येक बिंदु पर विद्युत क्षेत्र शून्य होता है।\nकारण (R): गाउस के नियम से, कोश के भीतर स्थित किसी भी गाउसीय पृष्ठ के भीतर कुल आवेश शून्य होता है।',
    4, 1, 'APPROVED', ARRAY['CBSE','HINDI','CLASS_12'], CURRENT_TIMESTAMP)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO "QuestionOption" (id, "questionId", label, text, "isCorrect", "orderIndex") VALUES
    ('opt_hi_12_2a', v_q12_2, 'A', 'A और R दोनों सत्य हैं तथा R, A की सही व्याख्या करता है।', true, 0),
    ('opt_hi_12_2b', v_q12_2, 'B', 'A और R दोनों सत्य हैं परंतु R, A की सही व्याख्या नहीं है।', false, 1),
    ('opt_hi_12_2c', v_q12_2, 'C', 'A सत्य है परंतु R असत्य है।', false, 2),
    ('opt_hi_12_2d', v_q12_2, 'D', 'A असत्य है परंतु R सत्य है।', false, 3)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO "QuestionSolution" (id, "questionId", "solutionText", "keyConcept", "updatedAt")
  VALUES ('sol_hi_12_2', v_q12_2, 'गोलीय सममिति व गाउस नियम के अनुसार q_in = 0 होने से अंदर विद्युत क्षेत्र E = 0 होता है।', 'गाउस का नियम', CURRENT_TIMESTAMP)
  ON CONFLICT ("questionId") DO NOTHING;

  -- Hindi Medium Tests (Class 10 & Class 12)
  INSERT INTO "Test" (id, "instituteId", "academicSessionId", "createdById", title, code, description, instructions, "examTrack", category, medium, "durationMinutes", "totalMarks", "isAllIndia", "resultsPublished", "showSolutions", "rankingsVisible", "approvalStatus", "scheduledStartAt", "scheduledEndAt", "updatedAt")
  VALUES ('test_hi_10_board', v_inst_id, v_sess_id, v_t_phy_id,
    'कक्षा 10 हिंदी माध्यम — विज्ञान व गणित बोर्ड मॉक टेस्ट', 'CBSE10-HI-01',
    'बोर्ड परीक्षा 2027 के लिए हिंदी माध्यम के महत्वपूर्ण वस्तुनिष्ठ एवं संख्यात्मक प्रश्न।',
    'सही उत्तर के लिए +4 अंक। नकारात्मक अंकन नहीं है।',
    'CBSE', 'MOCK', 'HINDI', 30, 8, true, true, true, true, 'PUBLISHED',
    CURRENT_TIMESTAMP - INTERVAL '1 day', CURRENT_TIMESTAMP + INTERVAL '30 days', CURRENT_TIMESTAMP)
  ON CONFLICT (code) DO NOTHING;

  INSERT INTO "TestSection" (id, "testId", "subjectId", name, "positiveMarks", "negativeMarks", "orderIndex")
  VALUES ('sec_hi_10_a', 'test_hi_10_board', v_phy_id, 'खंड अ — विज्ञान व गणित', 4, 0, 0)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO "TestQuestion" (id, "sectionId", "questionId", "orderIndex", "positiveMarks", "negativeMarks") VALUES
    ('tq_hi_10_1', 'sec_hi_10_a', v_q10_1, 0, 4, 0),
    ('tq_hi_10_2', 'sec_hi_10_a', v_q10_2, 1, 4, 0)
  ON CONFLICT ("sectionId", "questionId") DO NOTHING;

  INSERT INTO "Test" (id, "instituteId", "academicSessionId", "createdById", title, code, description, instructions, "examTrack", category, medium, "durationMinutes", "totalMarks", "isAllIndia", "resultsPublished", "showSolutions", "rankingsVisible", "approvalStatus", "scheduledStartAt", "scheduledEndAt", "updatedAt")
  VALUES ('test_hi_12_board', v_inst_id, v_sess_id, v_t_phy_id,
    'कक्षा 12 हिंदी माध्यम — भौतिक विज्ञान बोर्ड अभ्यास परीक्षा', 'CBSE12-HI-01',
    'जड़त्व आघूर्ण व गाउस नियम पर आधारित हिंदी माध्यम परीक्षा।',
    'सही उत्तर +4, गलत MCQ -1।',
    'CBSE', 'MOCK', 'HINDI', 30, 8, true, true, true, true, 'PUBLISHED',
    CURRENT_TIMESTAMP - INTERVAL '1 day', CURRENT_TIMESTAMP + INTERVAL '30 days', CURRENT_TIMESTAMP)
  ON CONFLICT (code) DO NOTHING;

  INSERT INTO "TestSection" (id, "testId", "subjectId", name, "positiveMarks", "negativeMarks", "orderIndex")
  VALUES ('sec_hi_12_a', 'test_hi_12_board', v_phy_id, 'खंड अ — भौतिक विज्ञान', 4, 1, 0)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO "TestQuestion" (id, "sectionId", "questionId", "orderIndex", "positiveMarks", "negativeMarks") VALUES
    ('tq_hi_12_1', 'sec_hi_12_a', v_q12_1, 0, 4, 1),
    ('tq_hi_12_2', 'sec_hi_12_a', v_q12_2, 1, 4, 1)
  ON CONFLICT ("sectionId", "questionId") DO NOTHING;

  -- Hindi Medium Live Classes (including one completed with real teacher join & duration for Admin monitoring!)
  INSERT INTO "LiveClass" (id, "batchId", "subjectId", "teacherId", title, description, "roomCode", "meetingUrl", "scheduledAt", "durationMin", medium, status, "teacherJoinedAt", "teacherEndedAt", "actualDurationMin", "joinLog")
  VALUES ('live_hi_10_phy', v_b10_id, v_phy_id, v_t_phy_id,
    'कक्षा 10 हिंदी माध्यम: विद्युत धारा एवं ओम का नियम',
    'सरल हिंदी में चित्र सहित संपूर्ण व्याख्या एवं बोर्ड प्रश्न।',
    'vc-hi10-ohm-2027', 'https://meet.jit.si/vc-hi10-ohm-2027',
    CURRENT_TIMESTAMP + INTERVAL '2 hours', 60, 'HINDI', 'SCHEDULED',
    NULL, NULL, NULL, NULL)
  ON CONFLICT ("roomCode") DO NOTHING;

  INSERT INTO "LiveClass" (id, "batchId", "subjectId", "teacherId", title, description, "roomCode", "meetingUrl", "scheduledAt", "durationMin", medium, status, "teacherJoinedAt", "teacherEndedAt", "actualDurationMin", "joinLog")
  VALUES ('live_hi_12_phy', v_b12_id, v_phy_id, v_t_phy_id,
    'कक्षा 12 हिंदी माध्यम: घूर्णी गति एवं जड़त्व आघूर्ण',
    'हस्तलिखित उत्तर-पुस्तिका मार्गदर्शन के साथ लाइव कक्षा।',
    'vc-hi12-rot-2027', 'https://meet.jit.si/vc-hi12-rot-2027',
    CURRENT_TIMESTAMP - INTERVAL '1 day', 60, 'HINDI', 'ENDED',
    CURRENT_TIMESTAMP - INTERVAL '1 day' + INTERVAL '7 minutes',
    CURRENT_TIMESTAMP - INTERVAL '1 day' + INTERVAL '65 minutes',
    58,
    jsonb_build_array(jsonb_build_object(
      'joinedAt', to_char(CURRENT_TIMESTAMP - INTERVAL '1 day' + INTERVAL '7 minutes', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      'leftAt', to_char(CURRENT_TIMESTAMP - INTERVAL '1 day' + INTERVAL '65 minutes', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      'durationMin', 58
    )))
  ON CONFLICT ("roomCode") DO NOTHING;

  -- Hindi Medium Homework (with submission for Answer-Sheet Correction!)
  INSERT INTO "Homework" (id, "batchId", "subjectId", "chapterId", "teacherId", title, description, instructions, "homeworkType", medium, "maxMarks", "dueDate", "modelSolutionText", "updatedAt")
  VALUES ('hw_hi_12_phy', v_b12_id, v_phy_id, v_ch_phy_id, v_t_phy_id,
    'हिंदी माध्यम गृहकार्य: जड़त्व आघूर्ण एवं प्रक्षेप्य गति का निगमन',
    'वृत्ताकार चकती का जड़त्व आघूर्ण (I = ½MR²) और प्रक्षेप्य के परास का सूत्र स्पष्ट चित्र सहित हिंदी में हल करके अपलोड करें।',
    'सभी चरण एवं मात्रक साफ़ लिखें। प्रत्येक प्रश्न 10 अंक का है।',
    'DESCRIPTIVE', 'HINDI', 20, CURRENT_TIMESTAMP + INTERVAL '5 days',
    'प्रश्न 1: रिंग तत्व dr का द्रव्यमान dm = (2M/R²)r dr लें तथा 0 से R तक समाकलन करें: I = ½MR²।\nप्रश्न 2: क्षैतिज परास R = u² sin(2θ)/g।',
    CURRENT_TIMESTAMP)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO "HomeworkQuestion" (id, "homeworkId", label, prompt, "maxMarks", "orderIndex") VALUES
    ('hwq_hi_1', 'hw_hi_12_phy', 'प्र. 1', 'एकसमान वृत्ताकार चकती के जड़त्व आघूर्ण का निगमन कीजिए।', 10, 0),
    ('hwq_hi_2', 'hw_hi_12_phy', 'प्र. 2', 'प्रक्षेप्य गति का पथ समीकरण एवं क्षैतिज परास प्राप्त कीजिए।', 10, 1)
  ON CONFLICT (id) DO NOTHING;

  IF v_stud_id IS NOT NULL THEN
    INSERT INTO "HomeworkSubmission" (id, "homeworkId", "studentId", status, "textAnswer", "fileUrls", "submittedAt", "updatedAt")
    VALUES ('sub_hi_12_1', 'hw_hi_12_phy', v_stud_id, 'SUBMITTED',
      'दोनों निगमन हिंदी में हस्तलिखित उत्तर-पुस्तिका पर हल करके अपलोड किए हैं।',
      ARRAY['/images/sample-physics-sheet.jpg'],
      CURRENT_TIMESTAMP - INTERVAL '6 hours', CURRENT_TIMESTAMP)
    ON CONFLICT ("homeworkId", "studentId") DO NOTHING;
  END IF;

  -- Sample Scheduled Parent-Teacher Meeting (PTM)
  IF v_t_phy_id IS NOT NULL THEN
    INSERT INTO "ParentTeacherMeeting" (id, "instituteId", "teacherId", "parentId", "studentId", "batchId", title, agenda, "meetingUrl", "roomCode", "scheduledAt", "durationMin", status, "updatedAt")
    VALUES ('ptm_sample_01', v_inst_id, v_t_phy_id, v_parent_id, v_stud_id, v_b12_id,
      'Monthly Progress Review — Aarav Sharma & Dr. Rajesh Verma',
      'Review AITS Mock Test 01 performance, rotational motion preparation, and upcoming board exam strategy.',
      'https://meet.jit.si/vc-ptm-sharma-2027', 'vc-ptm-sharma-2027',
      CURRENT_TIMESTAMP + INTERVAL '1 day', 30, 'SCHEDULED', CURRENT_TIMESTAMP)
    ON CONFLICT ("roomCode") DO NOTHING;
  END IF;
END $$;
