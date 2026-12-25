# VidyaCore — Complete EdTech, CBT Test Series & Institute Management Platform

A production-ready full-stack EdTech SaaS platform designed for coaching institutes specializing in **JEE Main, JEE Advanced, NEET UG, and CBSE (Classes 6–12)**, featuring **four interconnected role-based dashboards** backed by **PostgreSQL + Prisma ORM** with real-time synchronization.

---

## Architecture & Tech Stack

- **Frontend:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Recharts, Lucide Icons
- **Backend:** Next.js REST API Route Handlers with Zod validation & server-side authorization
- **Database:** PostgreSQL 16 + Prisma ORM (`prisma/schema.prisma`, 45+ normalized models)
- **Authentication & RBAC:** `bcryptjs` password hashing, `jose` signed HS256 HTTP-only JWT cookies backed by DB `Session` table (instant revocation) for all 6 roles (`SUPER_ADMIN`, `INSTITUTE_ADMIN`, `ACADEMIC_COORDINATOR`, `TEACHER`, `STUDENT`, `PARENT`)
- **Storage:** Abstracted file storage adapter (`src/lib/storage.ts`) saving safely to `./storage/uploads` with MIME/size validation & storage quota accounting (ready to swap for Supabase Storage / S3)
- **AI Intelligence Engine:** Built-in statistical academic analyzer (`src/lib/ai-engine.ts`) with optional live `GEMINI_API_KEY` augmentation for teacher question drafting
- **Reports & Imports:** Real Excel (`.xlsx`) & CSV export/import powered by `xlsx`
- **Live Classroom:** Interactive HTML5 stylus whiteboard + Jitsi Meet room integration + live doubt chat + recorded lecture library

---

## Quick Start

### 1. Start PostgreSQL
```bash
docker compose up -d
```

### 2. Configure Environment
```bash
cp .env.example .env
# Update JWT_SECRET and DATABASE_URL for production
```

### 3. Install, Push Schema & Seed
```bash
npm install
npm run db:generate
npm run db:setup
```

### 4. Run Development or Production Server
```bash
npm run dev
# Or production:
npm run build && npm start
```

---

## Seeded Demo Accounts (Password: `Password@123`)

| Role | Name | Email | Dashboard |
| --- | --- | --- | --- |
| **Student** | Aarav Sharma | `aarav@vidyacore.in` | `/student` |
| **Teacher** | Dr. Rajesh Verma | `physics@vidyacore.in` | `/teacher` |
| **Institute Admin** | Sunita Deshmukh | `admin@vidyacore.in` | `/admin` |
| **Super Admin** | Arjun Malhotra | `superadmin@vidyacore.in` | `/admin` |
| **Coordinator** | Karan Johar Singh | `coordinator@vidyacore.in` | `/admin` |
| **Parent** | Manoj Sharma (linked to Aarav & Diya) | `parent.sharma@vidyacore.in` | `/parent` |

---

## Key Implemented Modules

1. **Authentication & Security (`src/lib/auth.ts`, `/login`)**: Role-based sign-in, student/parent self-registration, password reset token flow, DB session revocation, strict parent-child data isolation, and answer-key protection during active CBT exams.
2. **Student Dashboard (`/student`)**: AIR & batch rank, average/high score, accuracy, attendance, homework completion, Recharts improvement trends, subject mastery, chapter diagnostics, AI personalized study plan, upcoming live classes & tests, announcements, and teacher remarks.
3. **Online Test Series & CBT Exam Engine (`/student/tests`, `/student/exam/[testId]`, `/student/results`)**: Supports all 7 question types (`SINGLE_CHOICE`, `MULTIPLE_CHOICE`, `INTEGER`, `NUMERICAL`, `ASSERTION_REASON`, `MATCH_FOLLOWING`, `PARAGRAPH`), countdown timer with auto-submit, question palette, mark-for-review, auto-save, fullscreen toggle, negative & partial marking, instant AIR/Batch/Institute/State ranking recalculation, peer benchmark charts, and detailed solutions.
4. **Teacher Workspace & Digital Answer-Sheet Grader (`/teacher`, `/teacher/grading`, `/teacher/manage`)**: Pending correction queue, interactive zoom/click-to-annotate handwritten sheet grader with step-wise partial marks & auto total, resubmission requests, homework & test builders, student monitoring table with at-risk flags.
5. **Admin Control Panel (`/admin`, `/admin/users`, `/admin/exams`)**: Institute KPIs, batch performance charts, test approval queue, multi-institute storage & billing summary, audit logs, user directory with activate/deactivate & parent-child linking, ranking visibility controls, AIR recalculation, and downloadable `.xlsx` / `.csv` reports.
6. **Parent Dashboard (`/parent`)**: Multi-child switcher strictly isolated to linked children, score trend charts, subject progress bars, attendance history chips, homework marks, teacher remarks, direct teacher messaging, and downloadable Excel progress reports.
7. **All India Rankings (`/rankings`)**: Nationwide, Institute, Batch, and State leaderboards with configurable tie-breaking (`ACCURACY_THEN_TIME` / `TIME_THEN_ACCURACY`).
8. **Live Classroom & Recorded Library (`/classroom`)**: Interactive stylus whiteboard, Jitsi video room launcher, live chat & doubt flagging, and recorded lecture player.
9. **Chapter-wise Question Bank, Bulk Import & AI Assistant (`/practice`)**: Instant answer checking & solution reveal, bookmarks, duplicate-protected Excel/CSV import, and AI question draft generator flagged for teacher verification.
10. **Timetable, Attendance & Study Library (`/timetable`)**: Weekly schedule grid, DPPs/formula sheets/PYQs library, and attendance marking with automatic parent absence notifications.

---

## Database Migrations & Production Deployment

For production PostgreSQL (e.g., Supabase, Neon, RDS):
1. Set `DATABASE_URL` and a strong random 64-char `JWT_SECRET` in your hosting environment.
2. Run `npx prisma migrate deploy` (or `npx prisma db push` for initial bootstrap).
3. Run `npm run db:seed` once for demo/starter curriculum data if desired.
4. Set `STORAGE_DRIVER` to Supabase Storage/S3 credentials inside `src/lib/storage.ts` for stateless multi-instance deployments.
5. Build with `npm run build` and deploy via `npm start`, Docker, or Vercel/Railway/Render.
