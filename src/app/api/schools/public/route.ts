import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const schools = await prisma.institute.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        code: true,
        city: true,
        state: true,
      },
    });
    return NextResponse.json({ schools });
  } catch (err) {
    console.error("Public schools list error:", err);
    return NextResponse.json({ schools: [] });
  }
}
