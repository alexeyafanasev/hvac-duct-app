import { FieldValue } from "firebase-admin/firestore";
import { getAdminAuth, getAdminDb } from "@/lib/firebase-admin";
import {
  handleApiError,
  HttpError,
  isValidEmail,
  normalizeEmail,
  requireAdmin,
  serializeUser,
} from "@/lib/server-auth";

export const runtime = "nodejs";

export async function GET(request) {
  try {
    await requireAdmin(request);
    const snapshot = await getAdminDb().collection("users").get();
    const users = snapshot.docs
      .map(serializeUser)
      .sort((a, b) => {
        if (a.role !== b.role) return a.role === "admin" ? -1 : 1;
        return a.email.localeCompare(b.email);
      });
    return Response.json({ users });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request) {
  try {
    await requireAdmin(request);
    const body = await request.json();
    const name = String(body?.name || "").trim();
    const email = normalizeEmail(body?.email);
    const password = String(body?.password || "");
    const role = body?.role === "admin" ? "admin" : "user";

    if (!isValidEmail(email)) {
      throw new HttpError(400, "Enter a valid email address.");
    }
    if (password.length < 6) {
      throw new HttpError(400, "Password must be at least 6 characters.");
    }

    const adminAuth = getAdminAuth();
    const db = getAdminDb();
    let userRecord;
    let createdNewAccount = false;

    try {
      userRecord = await adminAuth.createUser({
        email,
        password,
        displayName: name || undefined,
      });
      createdNewAccount = true;
    } catch (error) {
      if (error?.code !== "auth/email-already-exists") throw error;

      // An existing Firebase Auth account (e.g. from before allowlist mode)
      // can be added to the allowed users list; the admin sets its password.
      userRecord = await adminAuth.getUserByEmail(email);
      const existingProfile = await db
        .collection("users")
        .doc(userRecord.uid)
        .get();
      if (existingProfile.exists) {
        throw new HttpError(409, "A user with this email already exists.");
      }

      await adminAuth.updateUser(userRecord.uid, {
        password,
        displayName: name || userRecord.displayName || undefined,
        disabled: false,
      });
    }

    try {
      await db.collection("users").doc(userRecord.uid).set({
        email,
        name,
        role,
        active: true,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    } catch (error) {
      if (createdNewAccount) {
        await adminAuth.deleteUser(userRecord.uid).catch(() => {});
      }
      throw error;
    }

    const snapshot = await db.collection("users").doc(userRecord.uid).get();
    return Response.json({ user: serializeUser(snapshot) }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
