import { FieldValue } from "firebase-admin/firestore";
import { getAdminAuth, getAdminDb } from "@/lib/firebase-admin";
import {
  handleApiError,
  HttpError,
  requireAdmin,
  serializeUser,
} from "@/lib/server-auth";

export const runtime = "nodejs";

async function countActiveAdmins(db) {
  const snapshot = await db
    .collection("users")
    .where("role", "==", "admin")
    .get();
  return snapshot.docs.filter((doc) => doc.data()?.active !== false).length;
}

export async function PATCH(request, { params }) {
  try {
    const admin = await requireAdmin(request);
    const { uid } = await params;
    const body = await request.json();

    const adminAuth = getAdminAuth();
    const db = getAdminDb();
    const userRef = db.collection("users").doc(uid);
    const snapshot = await userRef.get();

    if (!snapshot.exists) {
      throw new HttpError(404, "User not found.");
    }

    const current = snapshot.data();
    const updates = {};

    if (body.name !== undefined) {
      updates.name = String(body.name || "").trim();
    }
    if (body.role !== undefined) {
      updates.role = body.role === "admin" ? "admin" : "user";
    }
    if (body.active !== undefined) {
      updates.active = Boolean(body.active);
    }

    const nextRole = updates.role ?? current.role;
    const nextActive = updates.active ?? (current.active !== false);

    if (uid === admin.id) {
      if (nextRole !== "admin" || !nextActive) {
        throw new HttpError(
          400,
          "You cannot remove your own administrator access or disable your own account."
        );
      }
    }

    const wasActiveAdmin = current.role === "admin" && current.active !== false;
    const willBeActiveAdmin = nextRole === "admin" && nextActive;
    if (wasActiveAdmin && !willBeActiveAdmin) {
      const activeAdmins = await countActiveAdmins(db);
      if (activeAdmins <= 1) {
        throw new HttpError(400, "At least one active administrator is required.");
      }
    }

    const newPassword = body.password !== undefined ? String(body.password) : "";
    if (newPassword && newPassword.length < 6) {
      throw new HttpError(400, "Password must be at least 6 characters.");
    }

    const authUpdates = {};
    if (newPassword) authUpdates.password = newPassword;
    if (updates.name !== undefined) authUpdates.displayName = updates.name || undefined;
    if (updates.active !== undefined) authUpdates.disabled = !updates.active;

    if (Object.keys(authUpdates).length > 0) {
      await adminAuth.updateUser(uid, authUpdates);
    }

    updates.updatedAt = FieldValue.serverTimestamp();
    await userRef.update(updates);

    const updated = await userRef.get();
    return Response.json({ user: serializeUser(updated) });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request, { params }) {
  try {
    const admin = await requireAdmin(request);
    const { uid } = await params;

    if (uid === admin.id) {
      throw new HttpError(400, "You cannot delete your own account.");
    }

    const adminAuth = getAdminAuth();
    const db = getAdminDb();
    const userRef = db.collection("users").doc(uid);
    const snapshot = await userRef.get();

    if (!snapshot.exists) {
      throw new HttpError(404, "User not found.");
    }

    const current = snapshot.data();
    if (current.role === "admin" && current.active !== false) {
      const activeAdmins = await countActiveAdmins(db);
      if (activeAdmins <= 1) {
        throw new HttpError(400, "At least one active administrator is required.");
      }
    }

    try {
      await adminAuth.deleteUser(uid);
    } catch (error) {
      if (error?.code !== "auth/user-not-found") throw error;
    }

    await userRef.delete();
    return Response.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
