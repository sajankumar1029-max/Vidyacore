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
        title: `${found.institute.name} × VidyaCore — Official Academic Partner`,
        description: `Official student admission link for the ${found.institute.name} & VidyaCore tie-up (${found.institute.code}). Verify email & mobile OTP to join your class.`,
      };
    }
  } catch {
    // Fallback to readable slug title
  }
  const readable = schoolSlug
    .replace(/^vidyacore-x-/i, "")
    .split("-")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
  return {
    title: `${readable || "School"} × VidyaCore — Official Academic Partner`,
    description: "Official student admission portal powered by VidyaCore.",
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
