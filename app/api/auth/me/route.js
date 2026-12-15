import { getAdminAuth, getAdminDb } from "@/lib/firebase-admin";
import { handleApiError, HttpError, serializeUser } from "@/lib/server-auth";

export const runtime = "nodejs";

export async function GET(request) {
  try {
    const authHeader = request.headers.get("authorization") || "";
    const token = authHeader.startsWith("Bearer ")
      ? authHeader.slice(7).trim()
      : "";

    if (!token) {
      throw new HttpError(401, "Authentication required.");
    }

    let decoded;
    try {
      decoded = await getAdminAuth().verifyIdToken(token);
    } catch {
      throw new HttpError(401, "Invalid or expired authentication token.");
    }

    const snapshot = await getAdminDb().collection("users").doc(decoded.uid).get();
    if (!snapshot.exists) {
      throw new HttpError(403, "Access denied. Your account is not in the allowed users list.");
    }

    const profile = serializeUser(snapshot);
    if (!profile.active) {
      throw new HttpError(403, "Your account has been disabled.");
    }

    return Response.json({ user: profile });
  } catch (error) {
    return handleApiError(error);
  }
}
