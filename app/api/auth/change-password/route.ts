import { isFixtureDemoAuthEnabled } from "@/features/identity/infrastructure/demo-auth.server";
import { NextResponse } from "next/server";
import { getCurrentUser, hashPassword, verifyPassword } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isKnownFixturePassword } from "@/shared/validation/staff-password";
import { assertSameOriginMutation } from "@/shared/http/origin-check";

export async function POST(req: Request) {
  try {
    assertSameOriginMutation(req);
  } catch {
    return NextResponse.json({ error: "Cross-origin mutation rejected" }, { status: 403 });
  }
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (
    user.role === "STUDENT" &&
    !(await isFixtureDemoAuthEnabled())
  ) {
    return NextResponse.json(
      { error: "Students manage sign-in through their institutional Google account." },
      { status: 403 },
    );
  }

  try {
    const { currentPassword, newPassword } = await req.json();

    if (typeof currentPassword !== "string" || !currentPassword || typeof newPassword !== "string" || !newPassword) {
      return NextResponse.json({ error: "All fields are required." }, { status: 400 });
    }

    if (newPassword.length < 8) {
      return NextResponse.json({ error: "New password must be at least 8 characters." }, { status: 400 });
    }

    if (Buffer.byteLength(newPassword, "utf8") > 72 || isKnownFixturePassword(newPassword)) {
      return NextResponse.json({ error: "Use a different password of at most 72 UTF-8 bytes." }, { status: 400 });
    }

    // Verify the current password
    const isValid = await verifyPassword(currentPassword, user.passwordHash);
    if (!isValid) {
      return NextResponse.json({ error: "Current password is incorrect." }, { status: 400 });
    }

    // Hash the new password
    const newHash = await hashPassword(newPassword);
    await prisma.user.update({
      where: { id: user.id },
      data: { 
        passwordHash: newHash,
        sessionVersion: { increment: 1 },
      },
    });

    return NextResponse.json({ success: true, message: "Password changed successfully." });
  } catch {
    return NextResponse.json({ error: "Failed to change password." }, { status: 500 });
  }
}
