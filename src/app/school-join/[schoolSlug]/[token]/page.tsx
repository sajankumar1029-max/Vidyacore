import type { Metadata } from "next";
import { SchoolStudentJoinClient } from "@/components/SchoolStudentJoinClient";
import { findSchoolInviteByToken } from "@/lib/school-student-invites";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ schoolSlug: string; token: string }>;
}): Promise<Metadata> {
  const { schoolSlug, token } = await params;
  try {
    const found = await findSchoolInviteByToken(token);
    if (found) {
      return {
        title: `Join ${found.institute.name} — Student Admission | VidyaCore`,
        description: `Student registration link for ${found.institute.name} (${found.institute.code}). Verify email & mobile OTP to request school admin approval.`,
      };
    }
  } catch {
    // Fallback to readable slug title
  }
  const readable = schoolSlug
    .split("-")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
  return {
    title: `Join ${readable || "School"} — Student Admission | VidyaCore`,
  };
}

export default async function SchoolSlugJoinPage({
  params,
}: {
  params: Promise<{ schoolSlug: string; token: string }>;
}) {
  const { token } = await params;
  return <SchoolStudentJoinClient token={token} />;
}
