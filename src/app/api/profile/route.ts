import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { normalizeIndianPhone } from "@/lib/phone";
import { writeAuditLog } from "@/lib/audit";
import { verifyDualOtpChallenge } from "@/lib/verification";

const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2, "Full name must be at least 2 characters.").max(100).optional(),
  phone: z.string().trim().min(10, "Enter a valid 10-digit mobile number.").max(16).optional(),
  phoneVerificationToken: z.string().optional(),
  phoneOtp: z.string().optional(),
  state: z.string().trim().max(60).optional(),
});

export async function PATCH(req: NextRequest) {
  const { user, error } = await requireApiUser();
  if (error) return error;

  try {
    const body = await req.json();
    const parsed = updateProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid profile details." },
        { status: 400 }
      );
    }

    const updateData: { fullName?: string; phone?: string; phoneVerified?: boolean; state?: string } = {};

    if (parsed.data.fullName !== undefined) {
      updateData.fullName = parsed.data.fullName;
    }

    if (parsed.data.phone !== undefined) {
      const normalized = normalizeIndianPhone(parsed.data.phone);
      if (!normalized) {
        return NextResponse.json(
          { error: "Please enter a valid 10-digit Indian mobile number (e.g. 9876543210)." },
          { status: 400 }
        );
      }
      if (normalized !== user.phone) {
        if (!parsed.data.phoneVerificationToken || !parsed.data.phoneOtp) {
          return NextResponse.json(
            { error: "Mobile OTP verification is required to change your mobile number." },
            { status: 400 }
          );
        }
        const check = await verifyDualOtpChallenge({
          token: parsed.data.phoneVerificationToken,
          purpose: "CHANGE_PHONE",
          email: user.email,
          phone: normalized,
          phoneOtp: parsed.data.phoneOtp,
        });
        if (!check.ok) {
          return NextResponse.json({ error: check.error }, { status: 400 });
        }
        updateData.phone = normalized;
        updateData.phoneVerified = true;
      }
    }

    if (parsed.data.state !== undefined && parsed.data.state.length > 0) {
      updateData.state = parsed.data.state;
    }

    if (Object.keys(updateData).length === 0) {
      return NextResponse.json({ error: "No changes provided." }, { status: 400 });
    }

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: updateData,
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        phoneVerified: true,
        state: true,
        role: true,
        avatarUrl: true,
        institute: { select: { name: true } },
        studentProfile: { select: { medium: true } },
      },
    });

    await writeAuditLog({
      instituteId: user.instituteId,
      userId: user.id,
      action: updateData.phone ? "PHONE_CHANGED_VERIFIED" : "PROFILE_UPDATED",
      entityType: "User",
      entityId: user.id,
      details: {
        updatedFields: Object.keys(updateData),
      },
    });

    const res = NextResponse.json({
      ok: true,
      user: {
        id: updated.id,
        fullName: updated.fullName,
        email: updated.email,
        phone: updated.phone,
        state: updated.state,
        role: updated.role,
        avatarUrl: updated.avatarUrl,
        instituteName: updated.institute.name,
        medium: updated.studentProfile?.medium || user.medium || "ENGLISH",
        emailVerified: user.emailVerified,
        phoneVerified: updated.phoneVerified,
      },
    });
    if (updateData.phone) {
      const { attachTrustedDeviceCookie } = await import("@/lib/verification");
      await attachTrustedDeviceCookie(res, req, user.id, updateData.phone);
    }
    return res;
  } catch (err) {
    console.error("Profile update error:", err);
    return NextResponse.json(
      { error: "Failed to update profile. Please try again." },
      { status: 500 }
    );
  }
}
