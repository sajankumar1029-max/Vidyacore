import { SchoolStudentJoinClient } from "@/components/SchoolStudentJoinClient";

export default async function SchoolStudentJoinLegacyPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <SchoolStudentJoinClient token={token} />;
}
