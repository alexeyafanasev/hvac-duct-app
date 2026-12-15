import { FieldValue } from "firebase-admin/firestore";
import { getAdminAuth, getAdminDb } from "@/lib/firebase-admin";
import {
  handleApiError,
  HttpError,
  isValidEmail,
  normalizeEmail,
} from "@/lib/server-auth";

export const runtime = "nodejs";

export async function GET() {
  try {
    const snapshot = await getAdminDb().collection("users").limit(1).get();
    return Response.json({ needsSetup: snapshot.empty });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const name = String(body?.name || "").trim();
    const email = normalizeEmail(body?.email);
    const password = String(body?.password || "");

    const db = getAdminDb();
    const existingUsers = await db.collection("users").limit(1).get();
    if (!existingUsers.empty) {
      throw new HttpError(409, "Initial setup has already been completed.");
    }

    if (!isValidEmail(email)) {
      throw new HttpError(400, "Enter a valid email address.");
    }
    if (password.length < 6) {
      throw new HttpError(400, "Password must be at least 6 characters.");
    }

    const adminAuth = getAdminAuth();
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
      // Reuse an existing Firebase Auth account as the first admin.
      userRecord = await adminAuth.getUserByEmail(email);
      await adminAuth.updateUser(userRecord.uid, {
        password,
        displayName: name || userRecord.displayName || undefined,
      });
    }

    try {
      await db.collection("users").doc(userRecord.uid).set({
        email,
        name,
        role: "admin",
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

    return Response.json({ ok: true }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
