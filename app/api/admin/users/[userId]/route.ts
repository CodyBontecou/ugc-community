import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import { isAdmin, type UserStatus } from "@/lib/admin";
import { authDb as db } from "@/lib/auth/db";
import { users } from "@/lib/auth/schema";
import { eq } from "drizzle-orm";
import * as z from "zod";
import { boardBindings } from "@/lib/job-board/access";
import { revokeAccountAccess } from "@/lib/job-board/active-account";

const updateUserStatusSchema = z.object({
  status: z.enum(["active", "suspended", "banned"]),
});

async function adminTarget(params: Promise<{ userId: string }>) {
  const session = await requireAuth();
  if (!isAdmin(session.user.email)) return { error: NextResponse.json({ error: "Admin access required" }, { status: 403 }) };
  const { userId } = await params;
  const user = await db.query.users.findFirst({ where: eq(users.id, userId), columns: { id: true, email: true, name: true } });
  if (!user) return { error: NextResponse.json({ error: "User not found" }, { status: 404 }) };
  if (userId === session.user.id) return { error: NextResponse.json({ error: "Cannot change your own account" }, { status: 400 }) };
  if (isAdmin(user.email)) return { error: NextResponse.json({ error: "Cannot change admin users" }, { status: 400 }) };
  return { session, user };
}

function failure(error: unknown, action: string) {
  if (error instanceof z.ZodError) return NextResponse.json({ error: error.issues[0]?.message || "Invalid input" }, { status: 400 });
  if (error instanceof Error && error.message === "Unauthorized") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  console.error(`Error ${action} user:`, error);
  return NextResponse.json({ error: `Failed to ${action === "updating" ? "update" : "delete"} user` }, { status: 500 });
}

// PATCH /api/admin/users/[userId] - Change a user's account status
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ userId: string }> }) {
  try {
    const target = await adminTarget(params);
    if ("error" in target) return target.error;
    const { status } = updateUserStatusSchema.parse(await request.json());
    const now = new Date();
    await db.update(users)
      .set({ status: status as UserStatus, statusChangedAt: now, statusChangedBy: target.session.user.id, updatedAt: now })
      .where(eq(users.id, target.user.id));
    if (status !== "active") await revokeAccountAccess((await boardBindings()).JOB_BOARD, target.user.id);
    return NextResponse.json({ user: { ...target.user, status, statusChangedAt: now } });
  } catch (error) {
    return failure(error, "updating");
  }
}

// DELETE /api/admin/users/[userId] - Permanently delete a user (sessions and accounts cascade)
export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ userId: string }> }) {
  try {
    const target = await adminTarget(params);
    if ("error" in target) return target.error;
    await db.delete(users).where(eq(users.id, target.user.id));
    return NextResponse.json({ success: true, deletedUser: target.user });
  } catch (error) {
    return failure(error, "deleting");
  }
}
