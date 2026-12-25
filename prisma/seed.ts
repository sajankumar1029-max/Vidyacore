import {
  PrismaClient,
  ExamTrack,
  QuestionType,
  Difficulty,
  ApprovalStatus,
  TestCategory,
  HomeworkType,
  SubmissionStatus,
  AttendanceStatus,
  MaterialType,
  NotificationType,
  UserRole,
} from "@prisma/client";
import bcrypt from "bcryptjs";
import { recalculateTestRankings } from "../src/lib/grading";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding VidyaCore EdTech Platform...");

  const existingInst = await prisma.institute.findUnique({ where: { code: "VC-KOTA" } });
  if (existingInst) {
    console.log("Seed data already exists. Skipping duplicate seed.");
    return;
  }

  const pwdHash = await bcrypt.hash("Password@123", 10);

  // 1. Institutes (multi-institute support for All India ranking)
  const kota = await prisma.institute.create({
    data: {
      name: "VidyaCore Kota Flagship",
      code: "VC-KOTA",
      city: "Kota",
      state: "Rajasthan",
      address: "Plot 42, Indraprastha Industrial Area, Kota, RJ 324005",
      phone: "+91 744 240 8800",
      email: "kota@vidyacore.in",
      maxStudents: 2500,
      storageLimitMb: 51200,
      storageUsedMb: 1240,
      settings: { allowParentMessaging: true, publicAirRankings: true, negativeMarkingDefault: true },
    },
  });

  const blr = await prisma.institute.create({
    data: {
      name: "VidyaCore Bengaluru Centre",
      code: "VC-BLR",
      city: "Bengaluru",
      state: "Karnataka",
      address: "18, 80 Feet Road, Indiranagar, Bengaluru, KA 560038",
      phone: "+91 80 4123 7700",
      email: "bengaluru@vidyacore.in",
      maxStudents: 1500,
      storageLimitMb: 25600,
      storageUsedMb: 680,
      settings: { allowParentMessaging: true, publicAirRankings: true, negativeMarkingDefault: true },
    },
  });

  // 2. Academic Sessions
  const session26 = await prisma.academicSession.create({
    data: {
      instituteId: kota.id,
      name: "2026-27",
      startDate: new Date("2026-04-01"),
      endDate: new Date("2027-03-31"),
      isCurrent: true,
    },
  });

  await prisma.academicSession.create({
    data: {
      instituteId: blr.id,
      name: "2026-27",
      startDate: new Date("2026-04-01"),
      endDate: new Date("2027-03-31"),
      isCurrent: true,
    },
  });

  // 3. Class Levels (6-12)
  const classes: Record<string, string> = {};
  for (let lvl = 6; lvl <= 12; lvl++) {
    const c = await prisma.classLevel.create({
      data: { instituteId: kota.id, name: `Class ${lvl}`, level: lvl },
    });
    classes[`${lvl}`] = c.id;
  }

  // 4. Courses
  const jeeMainCourse = await prisma.course.create({
    data: {
      instituteId: kota.id,
      name: "JEE Main 2027 Target",
      code: "JEE-M-27",
      examTrack: ExamTrack.JEE_MAIN,
      description: "Comprehensive 2-year & target batch covering Physics, Chemistry & Mathematics.",
    },
  });
  const jeeAdvCourse = await prisma.course.create({
    data: {
      instituteId: kota.id,
      name: "JEE Advanced 2027 Rankers",
      code: "JEE-A-27",
      examTrack: ExamTrack.JEE_ADVANCED,
      description: "Intensive problem-solving, multi-correct & comprehension mastery for IIT-JEE.",
    },
  });
  const neetCourse = await prisma.course.create({
    data: {
      instituteId: kota.id,
      name: "NEET UG 2027 Medical",
      code: "NEET-27",
      examTrack: ExamTrack.NEET,
      description: "NCERT-first rigorous preparation for Biology, Chemistry & Physics.",
    },
  });
  const cbseCourse = await prisma.course.create({
    data: {
      instituteId: kota.id,
      name: "CBSE Class 12 Boards",
      code: "CBSE-12",
      examTrack: ExamTrack.CBSE,
      description: "Structured board preparation with step-wise handwritten answer sheet grading.",
    },
  });

  // 5. Subjects
  const physics = await prisma.subject.create({
    data: { instituteId: kota.id, courseId: jeeMainCourse.id, name: "Physics", code: "PHY", color: "#2563EB" },
  });
  const chemistry = await prisma.subject.create({
    data: { instituteId: kota.id, courseId: jeeMainCourse.id, name: "Chemistry", code: "CHEM", color: "#0D9488" },
  });
  const maths = await prisma.subject.create({
    data: { instituteId: kota.id, courseId: jeeMainCourse.id, name: "Mathematics", code: "MATH", color: "#D97706" },
  });
  const biology = await prisma.subject.create({
    data: { instituteId: kota.id, courseId: neetCourse.id, name: "Biology", code: "BIO", color: "#059669" },
  });

  // 6. Chapters & Topics
  const chRotational = await prisma.chapter.create({
    data: { subjectId: physics.id, name: "Rotational Motion", orderIndex: 1, classLabel: "Class 11" },
  });
  const chKinematics = await prisma.chapter.create({
    data: { subjectId: physics.id, name: "Kinematics", orderIndex: 2, classLabel: "Class 11" },
  });
  const chElectro = await prisma.chapter.create({
    data: { subjectId: physics.id, name: "Electrostatics", orderIndex: 3, classLabel: "Class 12" },
  });
  const chOptics = await prisma.chapter.create({
    data: { subjectId: physics.id, name: "Ray Optics", orderIndex: 4, classLabel: "Class 12" },
  });

  const chThermo = await prisma.chapter.create({
    data: { subjectId: chemistry.id, name: "Chemical Thermodynamics", orderIndex: 1, classLabel: "Class 11" },
  });
  const chOrganic = await prisma.chapter.create({
    data: { subjectId: chemistry.id, name: "Organic Reaction Mechanisms", orderIndex: 2, classLabel: "Class 12" },
  });
  const chCoord = await prisma.chapter.create({
    data: { subjectId: chemistry.id, name: "Coordination Compounds", orderIndex: 3, classLabel: "Class 12" },
  });

  const chCalculus = await prisma.chapter.create({
    data: { subjectId: maths.id, name: "Definite Integration", orderIndex: 1, classLabel: "Class 12" },
  });
  const chMatrices = await prisma.chapter.create({
    data: { subjectId: maths.id, name: "Matrices & Determinants", orderIndex: 2, classLabel: "Class 12" },
  });
  const chConic = await prisma.chapter.create({
    data: { subjectId: maths.id, name: "Conic Sections", orderIndex: 3, classLabel: "Class 11" },
  });

  const chGenetics = await prisma.chapter.create({
    data: { subjectId: biology.id, name: "Molecular Basis of Inheritance", orderIndex: 1, classLabel: "Class 12" },
  });
  const chHumanPhys = await prisma.chapter.create({
    data: { subjectId: biology.id, name: "Human Physiology", orderIndex: 2, classLabel: "Class 11" },
  });

  const topicMOI = await prisma.topic.create({
    data: { chapterId: chRotational.id, name: "Moment of Inertia", subtopic: "Continuous Bodies & Parallel Axis" },
  });
  const topicProj = await prisma.topic.create({
    data: { chapterId: chKinematics.id, name: "Projectile Motion", subtopic: "Trajectory & Range" },
  });

  // 7. Batches
  const batchAlpha = await prisma.batch.create({
    data: {
      instituteId: kota.id,
      academicSessionId: session26.id,
      courseId: jeeMainCourse.id,
      classLevelId: classes["12"],
      name: "JEE-2027 Alpha",
      code: "JEE27-ALPHA",
      capacity: 60,
    },
  });
  const batchRankers = await prisma.batch.create({
    data: {
      instituteId: kota.id,
      academicSessionId: session26.id,
      courseId: jeeAdvCourse.id,
      classLevelId: classes["12"],
      name: "JEE-Adv Rankers",
      code: "JEEADV-RNK",
      capacity: 40,
    },
  });
  const batchNeet = await prisma.batch.create({
    data: {
      instituteId: kota.id,
      academicSessionId: session26.id,
      courseId: neetCourse.id,
      classLevelId: classes["12"],
      name: "NEET-2027 MedA",
      code: "NEET27-MEDA",
      capacity: 55,
    },
  });
  await prisma.batch.create({
    data: {
      instituteId: kota.id,
      academicSessionId: session26.id,
      courseId: cbseCourse.id,
      classLevelId: classes["12"],
      name: "CBSE-12 Science",
      code: "CBSE12-SCI",
      capacity: 45,
    },
  });

  // 8. Admin & Coordinator Users
  await prisma.user.create({
    data: {
      instituteId: kota.id,
      email: "superadmin@vidyacore.in",
      passwordHash: pwdHash,
      fullName: "Arjun Malhotra",
      role: UserRole.SUPER_ADMIN,
      phone: "+91 98290 11001",
      state: "Rajasthan",
    },
  });
  const adminUser = await prisma.user.create({
    data: {
      instituteId: kota.id,
      email: "admin@vidyacore.in",
      passwordHash: pwdHash,
      fullName: "Sunita Deshmukh",
      role: UserRole.INSTITUTE_ADMIN,
      phone: "+91 98290 11002",
      state: "Rajasthan",
    },
  });
  await prisma.user.create({
    data: {
      instituteId: kota.id,
      email: "coordinator@vidyacore.in",
      passwordHash: pwdHash,
      fullName: "Karan Johar Singh",
      role: UserRole.ACADEMIC_COORDINATOR,
      phone: "+91 98290 11003",
      state: "Rajasthan",
    },
  });

  // 9. Teachers
  const tPhyUser = await prisma.user.create({
    data: {
      instituteId: kota.id,
      email: "physics@vidyacore.in",
      passwordHash: pwdHash,
      fullName: "Dr. Rajesh Verma",
      role: UserRole.TEACHER,
      phone: "+91 98290 22001",
      state: "Rajasthan",
    },
  });
  const tPhy = await prisma.teacher.create({
    data: {
      userId: tPhyUser.id,
      employeeCode: "FAC-PHY-01",
      specialization: "Mechanics & Electrodynamics",
      qualification: "Ph.D. Physics, IIT Delhi",
      experienceYrs: 14,
      bio: "Former IIT Delhi research fellow mentoring AIR Top-500 JEE Advanced rankers.",
    },
  });

  const tChemUser = await prisma.user.create({
    data: {
      instituteId: kota.id,
      email: "chemistry@vidyacore.in",
      passwordHash: pwdHash,
      fullName: "Prof. Ananya Nair",
      role: UserRole.TEACHER,
      phone: "+91 98290 22002",
      state: "Kerala",
    },
  });
  const tChem = await prisma.teacher.create({
    data: {
      userId: tChemUser.id,
      employeeCode: "FAC-CHM-02",
      specialization: "Organic Mechanisms & Thermodynamics",
      qualification: "M.Sc. Chemistry, IISc Bengaluru",
      experienceYrs: 11,
      bio: "Known for crystal-clear reaction mechanism trees and NCERT-to-Advanced bridges.",
    },
  });

  const tMathUser = await prisma.user.create({
    data: {
      instituteId: kota.id,
      email: "maths@vidyacore.in",
      passwordHash: pwdHash,
      fullName: "Prof. Vikram Kulkarni",
      role: UserRole.TEACHER,
      phone: "+91 98290 22003",
      state: "Maharashtra",
    },
  });
  const tMath = await prisma.teacher.create({
    data: {
      userId: tMathUser.id,
      employeeCode: "FAC-MTH-03",
      specialization: "Calculus & Coordinate Geometry",
      qualification: "B.Tech, IIT Bombay",
      experienceYrs: 12,
      bio: "Specialist in visual calculus intuition and fast elimination strategies for JEE.",
    },
  });

  // Assign teachers to batches
  await prisma.teacherAssignment.createMany({
    data: [
      { teacherId: tPhy.id, batchId: batchAlpha.id, subjectId: physics.id },
      { teacherId: tPhy.id, batchId: batchRankers.id, subjectId: physics.id },
      { teacherId: tChem.id, batchId: batchAlpha.id, subjectId: chemistry.id },
      { teacherId: tChem.id, batchId: batchNeet.id, subjectId: chemistry.id },
      { teacherId: tMath.id, batchId: batchAlpha.id, subjectId: maths.id },
      { teacherId: tMath.id, batchId: batchRankers.id, subjectId: maths.id },
    ],
  });

  // 10. Students (across 2 institutes & states)
  const studentDefs = [
    { email: "aarav@vidyacore.in", name: "Aarav Sharma", roll: "VC27-1001", inst: kota.id, state: "Rajasthan", city: "Kota", batch: batchAlpha.id, track: ExamTrack.JEE_MAIN },
    { email: "diya@vidyacore.in", name: "Diya Sharma", roll: "VC27-1002", inst: kota.id, state: "Rajasthan", city: "Kota", batch: batchNeet.id, track: ExamTrack.NEET },
    { email: "rohan@vidyacore.in", name: "Rohan Patel", roll: "VC27-1003", inst: kota.id, state: "Gujarat", city: "Ahmedabad", batch: batchAlpha.id, track: ExamTrack.JEE_MAIN },
    { email: "anika@vidyacore.in", name: "Anika Reddy", roll: "VC27-1004", inst: blr.id, state: "Karnataka", city: "Bengaluru", batch: batchRankers.id, track: ExamTrack.JEE_ADVANCED },
    { email: "kabir@vidyacore.in", name: "Kabir Verma", roll: "VC27-1005", inst: kota.id, state: "Uttar Pradesh", city: "Lucknow", batch: batchAlpha.id, track: ExamTrack.JEE_MAIN },
    { email: "meera@vidyacore.in", name: "Meera Iyer", roll: "VC27-1006", inst: blr.id, state: "Tamil Nadu", city: "Chennai", batch: batchRankers.id, track: ExamTrack.JEE_ADVANCED },
    { email: "siddharth@vidyacore.in", name: "Siddharth Rao", roll: "VC27-1007", inst: blr.id, state: "Karnataka", city: "Bengaluru", batch: batchAlpha.id, track: ExamTrack.JEE_MAIN },
    { email: "tanya@vidyacore.in", name: "Tanya Mehta", roll: "VC27-1008", inst: kota.id, state: "Maharashtra", city: "Pune", batch: batchNeet.id, track: ExamTrack.NEET },
  ];

  const students: Record<string, { id: string; userId: string; name: string }> = {};
  for (const sd of studentDefs) {
    const u = await prisma.user.create({
      data: {
        instituteId: sd.inst,
        email: sd.email,
        passwordHash: pwdHash,
        fullName: sd.name,
        role: UserRole.STUDENT,
        state: sd.state,
        phone: "+91 98" + Math.floor(10000000 + Math.random() * 89999999),
      },
    });
    const st = await prisma.student.create({
      data: {
        userId: u.id,
        rollNumber: sd.roll,
        classLevelId: classes["12"],
        targetExam: sd.track,
        state: sd.state,
        city: sd.city,
      },
    });
    await prisma.batchEnrollment.create({
      data: { batchId: sd.batch, studentId: st.id, isActive: true },
    });
    students[sd.email] = { id: st.id, userId: u.id, name: sd.name };
  }

  // 11. Parents
  const parentSharmaUser = await prisma.user.create({
    data: {
      instituteId: kota.id,
      email: "parent.sharma@vidyacore.in",
      passwordHash: pwdHash,
      fullName: "Manoj Sharma",
      role: UserRole.PARENT,
      phone: "+91 98290 33001",
      state: "Rajasthan",
    },
  });
  const parentSharma = await prisma.parent.create({
    data: { userId: parentSharmaUser.id, occupation: "Senior Civil Engineer", altPhone: "+91 98290 33002" },
  });
  await prisma.parentStudentRelation.createMany({
    data: [
      { parentId: parentSharma.id, studentId: students["aarav@vidyacore.in"].id, relationship: "Father", isPrimary: true },
      { parentId: parentSharma.id, studentId: students["diya@vidyacore.in"].id, relationship: "Father", isPrimary: true },
    ],
  });

  const parentPatelUser = await prisma.user.create({
    data: {
      instituteId: kota.id,
      email: "parent.patel@vidyacore.in",
      passwordHash: pwdHash,
      fullName: "Kavita Patel",
      role: UserRole.PARENT,
      phone: "+91 98290 33009",
      state: "Gujarat",
    },
  });
  const parentPatel = await prisma.parent.create({
    data: { userId: parentPatelUser.id, occupation: "Chartered Accountant" },
  });
  await prisma.parentStudentRelation.create({
    data: { parentId: parentPatel.id, studentId: students["rohan@vidyacore.in"].id, relationship: "Mother", isPrimary: true },
  });

  // 12. Question Bank (all 7 question types!)
  const qSeed = [
    // PHYSICS
    {
      subjectId: physics.id, chapterId: chRotational.id, topicId: topicMOI.id, createdById: tPhy.id,
      examTrack: ExamTrack.JEE_MAIN, type: QuestionType.SINGLE_CHOICE, difficulty: Difficulty.MEDIUM,
      prompt: "A uniform circular disc of mass M and radius R has a concentric circular hole of radius R/2 cut out. What is the moment of inertia of the remaining portion about an axis passing through its centre and perpendicular to its plane?",
      options: [
        { label: "A", text: "(15/32) MR²", isCorrect: true },
        { label: "B", text: "(1/4) MR²", isCorrect: false },
        { label: "C", text: "(3/8) MR²", isCorrect: false },
        { label: "D", text: "(7/16) MR²", isCorrect: false },
      ],
      sol: "Mass of full disc = M, mass of removed disc = M/4 (area ratio 1/4). I = (1/2)MR² - (1/2)(M/4)(R/2)² = (1/2 - 1/32)MR² = (15/32)MR².",
      concept: "Superposition of Moment of Inertia",
      isPyq: true, yearAsked: 2024,
    },
    {
      subjectId: physics.id, chapterId: chRotational.id, topicId: topicMOI.id, createdById: tPhy.id,
      examTrack: ExamTrack.JEE_ADVANCED, type: QuestionType.MULTIPLE_CHOICE, difficulty: Difficulty.HARD,
      prompt: "A solid sphere rolls without slipping down a rough inclined plane of inclination θ. Which of the following statements are CORRECT?",
      options: [
        { label: "A", text: "Acceleration of centre of mass is (5/7) g sinθ", isCorrect: true },
        { label: "B", text: "Friction force acts up the incline", isCorrect: true },
        { label: "C", text: "Work done by static friction on the sphere is zero", isCorrect: true },
        { label: "D", text: "Kinetic energy is equally split between translation and rotation", isCorrect: false },
      ],
      sol: "For solid sphere, I = (2/5)mR². a = g sinθ / (1 + 2/5) = (5/7)g sinθ. Static friction acts up the incline and its contact point is instantaneously at rest so net work done is zero. Ratio K_rot/K_trans = 2/5.",
      concept: "Pure Rolling Dynamics",
      isPyq: true, yearAsked: 2023,
    },
    {
      subjectId: physics.id, chapterId: chKinematics.id, topicId: topicProj.id, createdById: tPhy.id,
      examTrack: ExamTrack.JEE_MAIN, type: QuestionType.INTEGER, difficulty: Difficulty.EASY,
      prompt: "A projectile is fired at an angle of 45° with speed 20 m/s. Taking g = 10 m/s², find its horizontal range (in metres).",
      numericalAnswer: 40,
      sol: "R = u² sin(2θ)/g = (400 × sin90°)/10 = 40 m.",
      concept: "Horizontal Range of Projectile",
      isPyq: false,
    },
    {
      subjectId: physics.id, chapterId: chElectro.id, createdById: tPhy.id,
      examTrack: ExamTrack.JEE_MAIN, type: QuestionType.ASSERTION_REASON, difficulty: Difficulty.MEDIUM,
      prompt: "Assertion (A): The electric field inside a hollow uniformly charged spherical shell is zero everywhere.\nReason (R): By Gauss's Law, the net electric flux through any Gaussian surface concentric and inside the shell is zero.",
      options: [
        { label: "A", text: "Both A and R are true and R is the correct explanation of A", isCorrect: true },
        { label: "B", text: "Both A and R are true but R is NOT the correct explanation of A", isCorrect: false },
        { label: "C", text: "A is true but R is false", isCorrect: false },
        { label: "D", text: "A is false but R is true", isCorrect: false },
      ],
      sol: "No charge is enclosed inside a hollow conducting or uniformly charged spherical shell, so by spherical symmetry and Gauss's law E = 0 inside.",
      concept: "Gauss's Law — Spherical Shell",
      isPyq: true, yearAsked: 2025,
    },
    {
      subjectId: physics.id, chapterId: chOptics.id, createdById: tPhy.id,
      examTrack: ExamTrack.JEE_MAIN, type: QuestionType.NUMERICAL, difficulty: Difficulty.MEDIUM,
      prompt: "An object is placed 30 cm in front of a convex lens of focal length 10 cm. Find the distance of the image from the lens (in cm).",
      numericalAnswer: 15,
      sol: "1/v - 1/u = 1/f => 1/v = 1/10 + 1/(-30) = 2/30 = 1/15 => v = +15 cm.",
      concept: "Thin Lens Formula",
      isPyq: false,
    },
    // CHEMISTRY
    {
      subjectId: chemistry.id, chapterId: chThermo.id, createdById: tChem.id,
      examTrack: ExamTrack.JEE_MAIN, type: QuestionType.SINGLE_CHOICE, difficulty: Difficulty.EASY,
      prompt: "For an isothermal reversible expansion of 1 mole of an ideal gas from volume V₁ to V₂ at temperature T, the work done by the gas is:",
      options: [
        { label: "A", text: "RT ln(V₂ / V₁)", isCorrect: true },
        { label: "B", text: "RT (V₂ − V₁)", isCorrect: false },
        { label: "C", text: "−Cv ΔT", isCorrect: false },
        { label: "D", text: "Zero", isCorrect: false },
      ],
      sol: "W = ∫P dV = ∫(nRT/V) dV = nRT ln(V₂/V₁). For n = 1, W = RT ln(V₂/V₁).",
      concept: "Isothermal Reversible Work",
      isPyq: true, yearAsked: 2024,
    },
    {
      subjectId: chemistry.id, chapterId: chThermo.id, createdById: tChem.id,
      examTrack: ExamTrack.JEE_MAIN, type: QuestionType.INTEGER, difficulty: Difficulty.MEDIUM,
      prompt: "A system absorbs 500 J of heat and performs 220 J of work on its surroundings. Calculate the change in internal energy ΔU (in Joules).",
      numericalAnswer: 280,
      sol: "By First Law of Thermodynamics: ΔU = q − W = 500 − 220 = 280 J.",
      concept: "First Law of Thermodynamics",
      isPyq: false,
    },
    {
      subjectId: chemistry.id, chapterId: chOrganic.id, createdById: tChem.id,
      examTrack: ExamTrack.JEE_MAIN, type: QuestionType.MATCH_FOLLOWING, difficulty: Difficulty.MEDIUM,
      prompt: "Match the reaction in Column I with its primary reactive intermediate / characteristic in Column II:\n(P) SN1 hydrolysis of tert-butyl chloride  (Q) E2 elimination  (R) Free radical halogenation  (S) Electrophilic aromatic substitution",
      matchPairs: [
        { left: "P. SN1 Hydrolysis", right: "1. Carbocation intermediate" },
        { left: "Q. E2 Elimination", right: "2. Anti-periplanar transition state" },
        { left: "R. Radical Halogenation", right: "3. Free radical chain" },
        { left: "S. Friedel-Crafts", right: "4. Arenium ion (sigma complex)" },
      ],
      options: [
        { label: "A", text: "P-1, Q-2, R-3, S-4", isCorrect: true },
        { label: "B", text: "P-2, Q-1, R-3, S-4", isCorrect: false },
        { label: "C", text: "P-1, Q-3, R-2, S-4", isCorrect: false },
        { label: "D", text: "P-4, Q-2, R-1, S-3", isCorrect: false },
      ],
      sol: "SN1 proceeds via planar carbocation; E2 requires anti-periplanar geometry in one concerted step; halogenation uses radicals; EAS passes through Wheland/arenium intermediate.",
      concept: "Organic Reaction Intermediates",
      isPyq: true, yearAsked: 2023,
    },
    {
      subjectId: chemistry.id, chapterId: chCoord.id, createdById: tChem.id,
      examTrack: ExamTrack.JEE_ADVANCED, type: QuestionType.SINGLE_CHOICE, difficulty: Difficulty.HARD,
      prompt: "The spin-only magnetic moment (in BM) of [Fe(CN)₆]³⁻ complex ion is closest to:",
      options: [
        { label: "A", text: "1.73 BM", isCorrect: true },
        { label: "B", text: "5.92 BM", isCorrect: false },
        { label: "C", text: "4.90 BM", isCorrect: false },
        { label: "D", text: "0.00 BM", isCorrect: false },
      ],
      sol: "Fe³⁺ is 3d⁵. CN⁻ is a strong-field ligand causing pairing → t₂g⁵ e_g⁰ → 1 unpaired electron. μ = √(1×3) = 1.73 BM.",
      concept: "Crystal Field Theory & Magnetism",
      isPyq: true, yearAsked: 2022,
    },
    // MATHEMATICS
    {
      subjectId: maths.id, chapterId: chCalculus.id, createdById: tMath.id,
      examTrack: ExamTrack.JEE_MAIN, type: QuestionType.SINGLE_CHOICE, difficulty: Difficulty.MEDIUM,
      prompt: "Evaluate the definite integral: ∫₀^(π/2) [ sin(x) / (sin(x) + cos(x)) ] dx.",
      options: [
        { label: "A", text: "π / 4", isCorrect: true },
        { label: "B", text: "π / 2", isCorrect: false },
        { label: "C", text: "1", isCorrect: false },
        { label: "D", text: "0", isCorrect: false },
      ],
      sol: "Using King's property I = ∫₀^(π/2) cos(x)/(sin x + cos x) dx. Adding both gives 2I = ∫₀^(π/2) 1 dx = π/2 ⇒ I = π/4.",
      concept: "King's Property in Definite Integrals",
      isPyq: true, yearAsked: 2025,
    },
    {
      subjectId: maths.id, chapterId: chMatrices.id, createdById: tMath.id,
      examTrack: ExamTrack.JEE_MAIN, type: QuestionType.INTEGER, difficulty: Difficulty.EASY,
      prompt: "If A is a 3×3 matrix such that |A| = 4, find the value of |2A|.",
      numericalAnswer: 32,
      sol: "For an n×n matrix, |kA| = kⁿ|A|. Here n = 3, k = 2 ⇒ |2A| = 2³ × 4 = 32.",
      concept: "Determinant Scaling Property",
      isPyq: false,
    },
    {
      subjectId: maths.id, chapterId: chConic.id, createdById: tMath.id,
      examTrack: ExamTrack.JEE_MAIN, type: QuestionType.PARAGRAPH, difficulty: Difficulty.HARD,
      paragraphText: "A standard ellipse E is given by x²/25 + y²/9 = 1. Its foci lie on the major axis at (±ae, 0), and the sum of focal distances of any point P(x,y) on the ellipse is constant.",
      prompt: "Based on the passage above, what is the eccentricity (e) of ellipse E?",
      options: [
        { label: "A", text: "4 / 5", isCorrect: true },
        { label: "B", text: "3 / 5", isCorrect: false },
        { label: "C", text: "3 / 4", isCorrect: false },
        { label: "D", text: "5 / 3", isCorrect: false },
      ],
      sol: "a² = 25, b² = 9. e = √(1 − b²/a²) = √(1 − 9/25) = √(16/25) = 4/5.",
      concept: "Ellipse Eccentricity",
      isPyq: true, yearAsked: 2024,
    },
    {
      subjectId: maths.id, chapterId: chCalculus.id, createdById: tMath.id,
      examTrack: ExamTrack.JEE_ADVANCED, type: QuestionType.SINGLE_CHOICE, difficulty: Difficulty.HARD,
      prompt: "What is the value of ∫₋₁¹ |x| dx?",
      options: [
        { label: "A", text: "1", isCorrect: true },
        { label: "B", text: "2", isCorrect: false },
        { label: "C", text: "0", isCorrect: false },
        { label: "D", text: "1/2", isCorrect: false },
      ],
      sol: "|x| is an even function, so ∫₋₁¹ |x| dx = 2 ∫₀¹ x dx = 2[x²/2]₀¹ = 1.",
      concept: "Even Function Integral Property",
      isPyq: false,
    },
    // BIOLOGY (NEET)
    {
      subjectId: biology.id, chapterId: chGenetics.id, createdById: tChem.id,
      examTrack: ExamTrack.NEET, type: QuestionType.SINGLE_CHOICE, difficulty: Difficulty.EASY,
      prompt: "In DNA replication, the enzyme responsible for synthesizing the new strand in the 5' → 3' direction is:",
      options: [
        { label: "A", text: "DNA-dependent DNA polymerase", isCorrect: true },
        { label: "B", text: "RNA helicase", isCorrect: false },
        { label: "C", text: "DNA ligase", isCorrect: false },
        { label: "D", text: "Topoisomerase II", isCorrect: false },
      ],
      sol: "DNA-dependent DNA polymerase catalyzes polymerization strictly in the 5'→3' direction using a DNA template.",
      concept: "DNA Replication Machinery",
      isPyq: true, yearAsked: 2024,
    },
    {
      subjectId: biology.id, chapterId: chHumanPhys.id, createdById: tChem.id,
      examTrack: ExamTrack.NEET, type: QuestionType.SINGLE_CHOICE, difficulty: Difficulty.MEDIUM,
      prompt: "Which structure acts as the natural pacemaker of the human heart?",
      options: [
        { label: "A", text: "Sino-atrial node (SA Node)", isCorrect: true },
        { label: "B", text: "Atrio-ventricular node (AV Node)", isCorrect: false },
        { label: "C", text: "Purkinje fibres", isCorrect: false },
        { label: "D", text: "Bundle of His", isCorrect: false },
      ],
      sol: "The SA node located in the right upper corner of the right atrium generates the maximum action potentials (70–75/min) and sets the rhythm.",
      concept: "Cardiac Conduction System",
      isPyq: true, yearAsked: 2023,
    },
  ];

  const createdQs: Array<{ id: string; subjectId: string; type: QuestionType; options: { label: string; isCorrect: boolean }[]; numericalAnswer: number | null }> = [];
  for (const q of qSeed) {
    const created = await prisma.question.create({
      data: {
        subjectId: q.subjectId,
        chapterId: q.chapterId,
        topicId: q.topicId,
        createdById: q.createdById,
        examTrack: q.examTrack,
        classLabel: "Class 12",
        type: q.type,
        difficulty: q.difficulty,
        prompt: q.prompt,
        paragraphText: q.paragraphText,
        matchPairs: q.matchPairs,
        numericalAnswer: q.numericalAnswer,
        positiveMarks: 4,
        negativeMarks: q.type === QuestionType.INTEGER || q.type === QuestionType.NUMERICAL ? 0 : 1,
        isPyq: q.isPyq ?? false,
        yearAsked: q.yearAsked,
        approvalStatus: ApprovalStatus.APPROVED,
        tags: [q.examTrack, q.difficulty],
        options: q.options
          ? { create: q.options.map((o, idx) => ({ ...o, orderIndex: idx })) }
          : undefined,
        solution: {
          create: {
            solutionText: q.sol,
            keyConcept: q.concept,
          },
        },
      },
      include: { options: true },
    });
    createdQs.push({
      id: created.id,
      subjectId: created.subjectId,
      type: created.type,
      options: created.options,
      numericalAnswer: created.numericalAnswer,
    });
  }

  // 13. Test Series & Tests
  const seriesAllIndia = await prisma.testSeries.create({
    data: {
      instituteId: kota.id,
      courseId: jeeMainCourse.id,
      title: "All India JEE Main Test Series 2027",
      description: "National-level CBT mocks benchmarked across all VidyaCore centres with live AIR & state percentiles.",
      examTrack: ExamTrack.JEE_MAIN,
      isAllIndia: true,
    },
  });

  const phyQs = createdQs.filter((q) => q.subjectId === physics.id);
  const chemQs = createdQs.filter((q) => q.subjectId === chemistry.id);
  const mathQs = createdQs.filter((q) => q.subjectId === maths.id);
  const bioQs = createdQs.filter((q) => q.subjectId === biology.id);

  const testAIR1 = await prisma.test.create({
    data: {
      instituteId: kota.id,
      academicSessionId: session26.id,
      testSeriesId: seriesAllIndia.id,
      createdById: tPhy.id,
      title: "AITS Mock Test 01 — JEE Main Full Pattern",
      code: "AITS-JM-2701",
      description: "Covers Rotational Motion, Kinematics, Thermodynamics, Organic Mechanisms, Calculus & Conics.",
      instructions: "Read every question carefully. +4 for correct answer, -1 for wrong MCQ. No negative marks for Integer/Numerical questions.",
      examTrack: ExamTrack.JEE_MAIN,
      category: TestCategory.ALL_INDIA,
      durationMinutes: 45,
      totalMarks: 48,
      isAllIndia: true,
      resultsPublished: true,
      showSolutions: true,
      rankingsVisible: true,
      approvalStatus: ApprovalStatus.PUBLISHED,
      scheduledStartAt: new Date(Date.now() - 6 * 86400000),
      scheduledEndAt: new Date(Date.now() + 7 * 86400000),
      batchLinks: { create: [{ batchId: batchAlpha.id }, { batchId: batchRankers.id }] },
      sections: {
        create: [
          {
            subjectId: physics.id,
            name: "Section A — Physics",
            positiveMarks: 4,
            negativeMarks: 1,
            orderIndex: 0,
            questions: {
              create: phyQs.slice(0, 4).map((q, i) => ({
                questionId: q.id,
                orderIndex: i,
                positiveMarks: 4,
                negativeMarks: q.type === "INTEGER" || q.type === "NUMERICAL" ? 0 : 1,
              })),
            },
          },
          {
            subjectId: chemistry.id,
            name: "Section B — Chemistry",
            positiveMarks: 4,
            negativeMarks: 1,
            orderIndex: 1,
            questions: {
              create: chemQs.slice(0, 4).map((q, i) => ({
                questionId: q.id,
                orderIndex: i,
                positiveMarks: 4,
                negativeMarks: q.type === "INTEGER" || q.type === "NUMERICAL" ? 0 : 1,
              })),
            },
          },
          {
            subjectId: maths.id,
            name: "Section C — Mathematics",
            positiveMarks: 4,
            negativeMarks: 1,
            orderIndex: 2,
            questions: {
              create: mathQs.slice(0, 4).map((q, i) => ({
                questionId: q.id,
                orderIndex: i,
                positiveMarks: 4,
                negativeMarks: q.type === "INTEGER" || q.type === "NUMERICAL" ? 0 : 1,
              })),
            },
          },
        ],
      },
    },
  });

  // Second live upcoming test (students can take immediately!)
  const testLive = await prisma.test.create({
    data: {
      instituteId: kota.id,
      academicSessionId: session26.id,
      testSeriesId: seriesAllIndia.id,
      createdById: tMath.id,
      title: "Weekly Sprint Test 02 — Physics & Calculus",
      code: "WS-PC-2702",
      description: "Live interactive CBT test open for attempt. Supports auto-save, countdown timer, and instant AIR calculation.",
      instructions: "Complete all sections before the countdown reaches 00:00. Auto-save runs after every selection.",
      examTrack: ExamTrack.JEE_MAIN,
      category: TestCategory.WEEKLY,
      durationMinutes: 30,
      totalMarks: 32,
      isAllIndia: true,
      resultsPublished: true,
      showSolutions: true,
      rankingsVisible: true,
      approvalStatus: ApprovalStatus.PUBLISHED,
      scheduledStartAt: new Date(Date.now() - 86400000),
      scheduledEndAt: new Date(Date.now() + 14 * 86400000),
      batchLinks: { create: [{ batchId: batchAlpha.id }, { batchId: batchRankers.id }] },
      sections: {
        create: [
          {
            subjectId: physics.id,
            name: "Physics",
            positiveMarks: 4,
            negativeMarks: 1,
            orderIndex: 0,
            questions: {
              create: phyQs.slice(0, 4).map((q, i) => ({
                questionId: q.id,
                orderIndex: i,
                positiveMarks: 4,
                negativeMarks: q.type === "INTEGER" || q.type === "NUMERICAL" ? 0 : 1,
              })),
            },
          },
          {
            subjectId: maths.id,
            name: "Mathematics",
            positiveMarks: 4,
            negativeMarks: 1,
            orderIndex: 1,
            questions: {
              create: mathQs.slice(0, 4).map((q, i) => ({
                questionId: q.id,
                orderIndex: i,
                positiveMarks: 4,
                negativeMarks: q.type === "INTEGER" || q.type === "NUMERICAL" ? 0 : 1,
              })),
            },
          },
        ],
      },
    },
  });

  // NEET Test (and pending approval test for Admin!)
  await prisma.test.create({
    data: {
      instituteId: kota.id,
      academicSessionId: session26.id,
      createdById: tChem.id,
      title: "NEET UG Unit Test — Genetics & Physiology",
      code: "NEET-UT-01",
      description: "NCERT-aligned unit test for NEET-2027 MedA batch.",
      examTrack: ExamTrack.NEET,
      category: TestCategory.CHAPTER_WISE,
      durationMinutes: 25,
      totalMarks: 16,
      resultsPublished: false,
      approvalStatus: ApprovalStatus.PENDING_APPROVAL,
      scheduledStartAt: new Date(Date.now() + 3 * 86400000),
      batchLinks: { create: [{ batchId: batchNeet.id }] },
      sections: {
        create: [
          {
            subjectId: biology.id,
            name: "Biology",
            positiveMarks: 4,
            negativeMarks: 1,
            orderIndex: 0,
            questions: {
              create: bioQs.map((q, i) => ({
                questionId: q.id,
                orderIndex: i,
                positiveMarks: 4,
                negativeMarks: 1,
              })),
            },
          },
          {
            subjectId: chemistry.id,
            name: "Chemistry",
            positiveMarks: 4,
            negativeMarks: 1,
            orderIndex: 1,
            questions: {
              create: chemQs.slice(0, 2).map((q, i) => ({
                questionId: q.id,
                orderIndex: i,
                positiveMarks: 4,
                negativeMarks: 1,
              })),
            },
          },
        ],
      },
    },
  });

  // Seed realistic test attempts & evaluate via real grading engine
  const allTestQs = [...phyQs.slice(0, 4), ...chemQs.slice(0, 4), ...mathQs.slice(0, 4)];
  const perfProfiles: Record<string, { accuracyRate: number; timeSec: number }> = {
    "anika@vidyacore.in": { accuracyRate: 0.92, timeSec: 1740 },
    "aarav@vidyacore.in": { accuracyRate: 0.78, timeSec: 1920 },
    "meera@vidyacore.in": { accuracyRate: 0.85, timeSec: 1850 },
    "rohan@vidyacore.in": { accuracyRate: 0.68, timeSec: 2100 },
    "kabir@vidyacore.in": { accuracyRate: 0.58, timeSec: 2240 },
    "siddharth@vidyacore.in": { accuracyRate: 0.74, timeSec: 2010 },
  };

  for (const [email, prof] of Object.entries(perfProfiles)) {
    const st = students[email];
    const att = await prisma.testAttempt.create({
      data: {
        testId: testAIR1.id,
        studentId: st.id,
        status: "SUBMITTED",
        startedAt: new Date(Date.now() - 5 * 86400000),
        submittedAt: new Date(Date.now() - 5 * 86400000 + prof.timeSec * 1000),
        expiresAt: new Date(Date.now() - 5 * 86400000 + 2700 * 1000),
        totalTimeSec: prof.timeSec,
      },
    });

    for (let i = 0; i < allTestQs.length; i++) {
      const q = allTestQs[i];
      const shouldBeRight = (i + email.length) % 10 < Math.round(prof.accuracyRate * 10);
      const isNum = q.type === "INTEGER" || q.type === "NUMERICAL";
      const rightLabels = q.options.filter((o) => o.isCorrect).map((o) => o.label);
      const wrongLabels = q.options.filter((o) => !o.isCorrect).map((o) => o.label);

      await prisma.studentAnswer.create({
        data: {
          attemptId: att.id,
          questionId: q.id,
          selectedOptions: isNum ? [] : shouldBeRight ? rightLabels : [wrongLabels[0] ?? "B"],
          numericAnswer: isNum ? (shouldBeRight ? q.numericalAnswer : (q.numericalAnswer ?? 0) + 5) : null,
          timeSpentSec: Math.round(prof.timeSec / allTestQs.length),
        },
      });
    }

    // Evaluate inline
    const { evaluateTestAttempt } = await import("../src/lib/grading");
    await evaluateTestAttempt(att.id);
  }

  // Also add an older history result for Aarav so trend graphs show clear progression
  const prevTest = await prisma.test.create({
    data: {
      instituteId: kota.id,
      academicSessionId: session26.id,
      testSeriesId: seriesAllIndia.id,
      createdById: tPhy.id,
      title: "Diagnostic Test 00 — Foundation Recall",
      code: "DIAG-00-27",
      examTrack: ExamTrack.JEE_MAIN,
      category: TestCategory.MOCK,
      durationMinutes: 30,
      totalMarks: 24,
      isAllIndia: true,
      resultsPublished: true,
      approvalStatus: ApprovalStatus.PUBLISHED,
      scheduledStartAt: new Date(Date.now() - 20 * 86400000),
      batchLinks: { create: [{ batchId: batchAlpha.id }] },
      sections: {
        create: [
          {
            subjectId: physics.id,
            name: "Mixed Diagnostic",
            positiveMarks: 4,
            negativeMarks: 1,
            questions: {
              create: allTestQs.slice(0, 6).map((q, i) => ({ questionId: q.id, orderIndex: i, positiveMarks: 4, negativeMarks: 1 })),
            },
          },
        ],
      },
    },
  });
  const aaravPrevAtt = await prisma.testAttempt.create({
    data: {
      testId: prevTest.id,
      studentId: students["aarav@vidyacore.in"].id,
      status: "SUBMITTED",
      startedAt: new Date(Date.now() - 18 * 86400000),
      submittedAt: new Date(Date.now() - 18 * 86400000 + 1500 * 1000),
      expiresAt: new Date(Date.now() - 18 * 86400000 + 1800 * 1000),
      totalTimeSec: 1500,
    },
  });
  for (let i = 0; i < 6; i++) {
    const q = allTestQs[i];
    const isNum = q.type === "INTEGER" || q.type === "NUMERICAL";
    const rightLabels = q.options.filter((o) => o.isCorrect).map((o) => o.label);
    const wrongLabels = q.options.filter((o) => !o.isCorrect).map((o) => o.label);
    const ok = i < 4;
    await prisma.studentAnswer.create({
      data: {
        attemptId: aaravPrevAtt.id,
        questionId: q.id,
        selectedOptions: isNum ? [] : ok ? rightLabels : [wrongLabels[0] ?? "C"],
        numericAnswer: isNum ? (ok ? q.numericalAnswer : 0) : null,
        timeSpentSec: 220,
      },
    });
  }
  const { evaluateTestAttempt } = await import("../src/lib/grading");
  await evaluateTestAttempt(aaravPrevAtt.id);
  await recalculateTestRankings(testAIR1.id);

  // 14. Homework & Digital Answer Sheet Correction (with our generated handwritten physics sheet!)
  const hw1 = await prisma.homework.create({
    data: {
      batchId: batchAlpha.id,
      subjectId: physics.id,
      chapterId: chRotational.id,
      topicId: topicMOI.id,
      teacherId: tPhy.id,
      title: "Derivations: Moment of Inertia & Projectile Range",
      description: "Write neat step-by-step derivations with labeled diagrams for Q1 (uniform disc MOI) and Q2 (projectile trajectory & range). Upload clear scanned photos.",
      instructions: "Show every integration limit and box final equations. Carry 10 marks per question.",
      homeworkType: HomeworkType.DESCRIPTIVE,
      maxMarks: 20,
      dueDate: new Date(Date.now() + 2 * 86400000),
      modelSolutionText: "Q1: Consider elemental ring of radius r, thickness dr: dA = 2πr dr, dm = (2M/R²)r dr, I = ∫₀ᴿ r² dm = (1/2)MR².\nQ2: Eliminate t = x/(u cosθ) in y = u sinθ t − ½gt² to obtain y = x tanθ − gx²/(2u² cos²θ), Range R = u² sin2θ/g.",
      questions: {
        create: [
          { label: "Q1", prompt: "Derive the moment of inertia of a uniform circular disc about its central perpendicular axis.", maxMarks: 10, orderIndex: 0 },
          { label: "Q2", prompt: "Derive the trajectory equation and horizontal range for an oblique projectile.", maxMarks: 10, orderIndex: 1 },
        ],
      },
    },
  });

  const subAarav = await prisma.homeworkSubmission.create({
    data: {
      homeworkId: hw1.id,
      studentId: students["aarav@vidyacore.in"].id,
      status: SubmissionStatus.SUBMITTED,
      textAnswer: "Completed both derivations with labeled diagrams on ruled sheet page 18.",
      fileUrls: ["/images/sample-physics-sheet.jpg"],
      submittedAt: new Date(Date.now() - 12 * 3600000),
    },
  });

  await prisma.homeworkSubmission.create({
    data: {
      homeworkId: hw1.id,
      studentId: students["rohan@vidyacore.in"].id,
      status: SubmissionStatus.EVALUATED,
      textAnswer: "Attached scanned sheet.",
      fileUrls: ["/images/sample-physics-sheet.jpg"],
      submittedAt: new Date(Date.now() - 28 * 3600000),
      marksAwarded: 18,
      corrections: {
        create: {
          teacherId: tPhy.id,
          version: 1,
          totalMarks: 18,
          maxMarks: 20,
          generalFeedback: "Clean integration steps! Label the angle θ clearly in the vector diagram on Q2.",
          questionMarks: [
            { label: "Q1", maxMarks: 10, awarded: 10, comment: "Perfect ring element setup and limits." },
            { label: "Q2", maxMarks: 10, awarded: 8, comment: "Good final result; minor label omission on trajectory." },
          ],
          annotationsJson: [
            { id: "ann1", x: 0.72, y: 0.43, type: "check", text: "Correct limit 0→R (+10)", color: "#059669" },
            { id: "ann2", x: 0.34, y: 0.69, type: "comment", text: "Mark H_max arrow cleanly (-2)", color: "#DC2626" },
          ],
          returnedToStudent: true,
        },
      },
    },
  });

  await prisma.homework.create({
    data: {
      batchId: batchAlpha.id,
      subjectId: chemistry.id,
      chapterId: chThermo.id,
      teacherId: tChem.id,
      title: "DPP-07: Enthalpy & Entropy Practice Sheet",
      description: "Complete 10 numerical problems on Hess's law and Gibbs free energy spontaneity.",
      homeworkType: HomeworkType.MIXED,
      maxMarks: 25,
      dueDate: new Date(Date.now() + 4 * 86400000),
    },
  });

  // 15. Timetable (Weekly)
  const ttEntries = [
    { batchId: batchAlpha.id, subjectId: physics.id, teacherId: tPhy.id, dayOfWeek: 1, startTime: "09:00", endTime: "10:30", room: "Hall A · Online" },
    { batchId: batchAlpha.id, subjectId: chemistry.id, teacherId: tChem.id, dayOfWeek: 1, startTime: "11:00", endTime: "12:30", room: "Hall B · Online" },
    { batchId: batchAlpha.id, subjectId: maths.id, teacherId: tMath.id, dayOfWeek: 2, startTime: "09:00", endTime: "10:30", room: "Hall A · Online" },
    { batchId: batchAlpha.id, subjectId: physics.id, teacherId: tPhy.id, dayOfWeek: 3, startTime: "10:00", endTime: "11:30", room: "Studio 2 · Live" },
    { batchId: batchAlpha.id, subjectId: maths.id, teacherId: tMath.id, dayOfWeek: 4, startTime: "09:00", endTime: "10:30", room: "Hall A · Online" },
    { batchId: batchAlpha.id, subjectId: chemistry.id, teacherId: tChem.id, dayOfWeek: 5, startTime: "11:00", endTime: "12:30", room: "Hall B · Online" },
    { batchId: batchAlpha.id, subjectId: physics.id, teacherId: tPhy.id, dayOfWeek: 6, startTime: "09:30", endTime: "11:00", room: "Mock Lab" },
  ];
  await prisma.timetable.createMany({ data: ttEntries });

  // 16. Attendance (last 10 days for Aarav, Rohan, Kabir)
  for (let d = 1; d <= 10; d++) {
    const dt = new Date(Date.now() - d * 86400000);
    await prisma.attendance.createMany({
      data: [
        { batchId: batchAlpha.id, studentId: students["aarav@vidyacore.in"].id, markedById: tPhy.id, date: dt, status: d === 4 ? AttendanceStatus.ABSENT : AttendanceStatus.PRESENT, sessionTag: "Morning Batch" },
        { batchId: batchAlpha.id, studentId: students["rohan@vidyacore.in"].id, markedById: tPhy.id, date: dt, status: d % 3 === 0 ? AttendanceStatus.LATE : AttendanceStatus.PRESENT, sessionTag: "Morning Batch" },
        { batchId: batchAlpha.id, studentId: students["kabir@vidyacore.in"].id, markedById: tPhy.id, date: dt, status: d === 2 || d === 7 ? AttendanceStatus.ABSENT : AttendanceStatus.PRESENT, sessionTag: "Morning Batch" },
      ],
    });
  }

  // 17. Live Classes & Recorded Library
  const liveNow = await prisma.liveClass.create({
    data: {
      batchId: batchAlpha.id,
      subjectId: physics.id,
      chapterId: chRotational.id,
      teacherId: tPhy.id,
      title: "Live Masterclass: Parallel & Perpendicular Axis Theorems",
      description: "Interactive stylus derivation session with JEE Advanced rolling problems and live Q&A.",
      roomCode: "vc-phy-rot-2027",
      meetingUrl: "https://meet.jit.si/vc-phy-rot-2027",
      scheduledAt: new Date(Date.now() + 15 * 60000),
      durationMin: 75,
      status: "LIVE",
      attendeeIds: [students["aarav@vidyacore.in"].id, students["rohan@vidyacore.in"].id],
    },
  });
  await prisma.liveChatMessage.createMany({
    data: [
      { liveClassId: liveNow.id, userId: tPhyUser.id, content: "Welcome everyone! Keep your formula sheets ready for angular momentum problems.", isDoubt: false },
      { liveClassId: liveNow.id, userId: students["aarav@vidyacore.in"].userId, content: "Sir, when does torque equal dL/dt in non-inertial frames?", isDoubt: true },
    ],
  });

  await prisma.liveClass.create({
    data: {
      batchId: batchAlpha.id,
      subjectId: maths.id,
      chapterId: chCalculus.id,
      teacherId: tMath.id,
      title: "Definite Integration: King & Queen Property Tricks",
      roomCode: "vc-math-calc-2027",
      meetingUrl: "https://meet.jit.si/vc-math-calc-2027",
      scheduledAt: new Date(Date.now() + 26 * 3600000),
      durationMin: 60,
      status: "SCHEDULED",
    },
  });

  const rec1 = await prisma.recordedClass.create({
    data: {
      batchId: batchAlpha.id,
      subjectId: physics.id,
      chapterId: chKinematics.id,
      teacherId: tPhy.id,
      title: "Kinematics Lecture 04 — Oblique Projectile & Inclined Plane",
      description: "Full board derivation with 12 solved JEE Main PYQs.",
      videoUrl: "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4",
      durationMin: 58,
      notesUrl: "/images/sample-physics-sheet.jpg",
    },
  });
  await prisma.recordedClass.create({
    data: {
      batchId: batchAlpha.id,
      subjectId: chemistry.id,
      chapterId: chThermo.id,
      teacherId: tChem.id,
      title: "Thermodynamics — Entropy & Second Law Visualized",
      description: "Carnot cycle efficiency and spontaneity criteria.",
      videoUrl: "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4",
      durationMin: 52,
    },
  });
  await prisma.recordedLessonProgress.create({
    data: {
      recordedClassId: rec1.id,
      studentId: students["aarav@vidyacore.in"].id,
      progressPercent: 72,
      lastPositionSec: 2500,
      completed: false,
    },
  });

  // 18. Study Materials
  await prisma.studyMaterial.createMany({
    data: [
      { courseId: jeeMainCourse.id, batchId: batchAlpha.id, subjectId: physics.id, chapterId: chRotational.id, uploadedById: tPhy.id, title: "Rotational Motion Formula Sheet & Shortcuts", materialType: MaterialType.FORMULA_SHEET, fileUrl: "/images/sample-physics-sheet.jpg", fileSizeKb: 420, classLabel: "Class 12" },
      { courseId: jeeMainCourse.id, batchId: batchAlpha.id, subjectId: chemistry.id, chapterId: chOrganic.id, uploadedById: tChem.id, title: "Organic Mechanisms Master Mind-Map DPP", materialType: MaterialType.DPP, fileUrl: "/images/sample-physics-sheet.jpg", fileSizeKb: 680, classLabel: "Class 12" },
      { courseId: jeeMainCourse.id, batchId: batchAlpha.id, subjectId: maths.id, chapterId: chCalculus.id, uploadedById: tMath.id, title: "JEE Main 2020–2026 Calculus PYQ Compilation", materialType: MaterialType.PYQ, fileUrl: "/images/sample-physics-sheet.jpg", fileSizeKb: 1120, classLabel: "Class 12" },
      { courseId: neetCourse.id, batchId: batchNeet.id, subjectId: biology.id, chapterId: chGenetics.id, uploadedById: tChem.id, title: "NCERT Genetics High-Yield Revision Notes", materialType: MaterialType.REVISION, fileUrl: "/images/sample-physics-sheet.jpg", fileSizeKb: 530, classLabel: "Class 12" },
    ],
  });

  // 19. Announcements, Teacher Remarks, Messages & Notifications
  await prisma.announcement.createMany({
    data: [
      {
        instituteId: kota.id,
        authorId: adminUser.id,
        title: "All India Mock Test 02 Schedule Announced",
        content: "Weekly Sprint Test 02 is now open in CBT mode. Ensure stable internet and complete before Sunday 8:00 PM IST for AIR ranking eligibility.",
        priority: "HIGH",
        targetRoles: [UserRole.STUDENT, UserRole.PARENT, UserRole.TEACHER],
      },
      {
        instituteId: kota.id,
        batchId: batchAlpha.id,
        authorId: tPhyUser.id,
        title: "Handwritten Rotational Motion Sheets Ready for Review",
        content: "Please upload page scans in the Homework portal under JPG/PNG/PDF format. Step-wise marks are awarded for neat diagrams.",
        priority: "NORMAL",
        targetRoles: [UserRole.STUDENT, UserRole.PARENT],
      },
    ],
  });

  await prisma.teacherRemark.createMany({
    data: [
      { studentId: students["aarav@vidyacore.in"].id, authorId: tPhyUser.id, subject: "Physics", remark: "Aarav demonstrates strong analytical intuition in mechanics derivations. Focus on reducing negative marks in multi-concept MCQs.", sentiment: "POSITIVE", visibleToParent: true },
      { studentId: students["aarav@vidyacore.in"].id, authorId: tMathUser.id, subject: "Mathematics", remark: "Consistent in class participation. Recommend 20 min daily drill on Definite Integration properties.", sentiment: "NEUTRAL", visibleToParent: true },
    ],
  });

  await prisma.message.createMany({
    data: [
      { senderId: parentSharmaUser.id, receiverId: tPhyUser.id, subject: "Aarav's rotational motion preparation", body: "Hello Dr. Verma, thank you for the detailed feedback on Aarav's mock test. Should he attempt extra PYQs this weekend?", isRead: false },
      { senderId: tPhyUser.id, receiverId: parentSharmaUser.id, subject: "Re: Aarav's rotational motion preparation", body: "Yes Mr. Sharma, 15 medium-level problems from the Question Bank will solidify his confidence.", isRead: true },
    ],
  });

  await prisma.notification.createMany({
    data: [
      { userId: students["aarav@vidyacore.in"].userId, type: NotificationType.TEST_RESULT, title: "AITS Mock Test 01 Result Published", message: "Your AIR rank and subject breakdown are ready to inspect.", linkUrl: "/student/results" },
      { userId: students["aarav@vidyacore.in"].userId, type: NotificationType.LIVE_CLASS, title: "Live Class Starting Shortly", message: "Dr. Rajesh Verma · Parallel & Perpendicular Axis Theorems", linkUrl: "/classroom" },
      { userId: tPhyUser.id, type: NotificationType.HOMEWORK_NEW, title: "Pending Answer Sheet Evaluation", message: "Aarav Sharma submitted Derivations: Moment of Inertia & Projectile Range.", linkUrl: "/teacher/grading" },
      { userId: parentSharmaUser.id, type: NotificationType.TEST_RESULT, title: "Aarav's AITS Mock Result Available", message: "View Aarav's AIR, accuracy, and teacher remarks.", linkUrl: "/parent" },
    ],
  });

  // 20. AI Recommendations for Aarav
  const { generateStudentAIRecommendations } = await import("../src/lib/ai-engine");
  await generateStudentAIRecommendations(students["aarav@vidyacore.in"].id);

  // 21. Subscription Plans, Subscriptions & Payments (Commercial Readiness)
  const planInst = await prisma.subscriptionPlan.create({
    data: {
      name: "Institute Pro",
      tier: "INSTITUTE_PRO",
      priceMonthly: 19999,
      priceYearly: 199990,
      maxStudents: 2500,
      storageGb: 50,
      features: ["Unlimited CBT Tests", "All India Ranking Engine", "Digital Answer Sheet Grader", "AI Intelligence", "White-label Reports"],
    },
  });
  await prisma.subscriptionPlan.create({
    data: {
      name: "Test Series Pass",
      tier: "STUDENT_PASS",
      priceMonthly: 499,
      priceYearly: 3999,
      maxStudents: 1,
      storageGb: 2,
      features: ["JEE & NEET Test Series", "Chapter Practice Bank", "AI Revision Plans"],
    },
  });
  const sub = await prisma.subscription.create({
    data: {
      instituteId: kota.id,
      planId: planInst.id,
      status: "ACTIVE",
      startDate: new Date("2026-04-01"),
      endDate: new Date("2027-03-31"),
      autoRenew: true,
    },
  });
  await prisma.payment.create({
    data: {
      subscriptionId: sub.id,
      invoiceNumber: "INV-VC-2026-0001",
      amount: 199990,
      currency: "INR",
      method: "INTERNAL",
      status: "COMPLETED",
      paidAt: new Date("2026-04-01"),
      notes: "Annual license settled via institutional PO.",
    },
  });

  // 22. Initial Audit Logs
  await prisma.auditLog.createMany({
    data: [
      { instituteId: kota.id, userId: adminUser.id, action: "INSTITUTE_INITIALIZED", entityType: "Institute", entityId: kota.id, details: { session: "2026-27", mode: "production-seed" } },
      { instituteId: kota.id, userId: tPhyUser.id, action: "TEST_PUBLISHED", entityType: "Test", entityId: testAIR1.id, details: { code: testAIR1.code } },
      { instituteId: kota.id, userId: students["aarav@vidyacore.in"].userId, action: "HOMEWORK_SUBMITTED", entityType: "HomeworkSubmission", entityId: subAarav.id },
    ],
  });

  console.log("VidyaCore seed completed successfully!");
  console.log("Demo accounts (password: Password@123):");
  console.log("  Admin:    admin@vidyacore.in");
  console.log("  Teacher:  physics@vidyacore.in");
  console.log("  Student:  aarav@vidyacore.in");
  console.log("  Parent:   parent.sharma@vidyacore.in");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
