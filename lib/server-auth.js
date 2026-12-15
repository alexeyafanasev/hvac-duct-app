import { getAdminAuth, getAdminDb } from "./firebase-admin";

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "HttpError";
    this.status = status;
  }
}

export async function requireAdmin(request) {
  const authHeader = request.headers.get("authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";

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
    throw new HttpError(403, "Access denied.");
  }

  const profile = snapshot.data();
  if (profile.active === false) {
    throw new HttpError(403, "Your account has been disabled.");
  }
  if (profile.role !== "admin") {
    throw new HttpError(403, "Administrator access required.");
  }

  return { id: decoded.uid, ...profile };
}

export function handleApiError(error) {
  if (error instanceof HttpError) {
    return Response.json({ error: error.message }, { status: error.status });
  }

  if (error?.code === "auth/email-already-exists") {
    return Response.json(
      { error: "A user with this email already exists." },
      { status: 409 }
    );
  }
  if (error?.code === "auth/invalid-email") {
    return Response.json({ error: "Invalid email address." }, { status: 400 });
  }
  if (error?.code === "auth/invalid-password") {
    return Response.json(
      { error: "Password must be at least 6 characters." },
      { status: 400 }
    );
  }
  if (error?.code === "auth/user-not-found") {
    return Response.json({ error: "User not found." }, { status: 404 });
  }

  console.error("API error:", error);
  const rawMessage = typeof error?.message === "string" ? error.message : "";
  const isConfigError =
    rawMessage.startsWith("Firebase Admin") ||
    rawMessage.startsWith("FIREBASE_SERVICE_ACCOUNT");
  return Response.json(
    { error: isConfigError ? rawMessage : "Internal server error." },
    { status: 500 }
  );
}

export function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

export function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function serializeUser(doc) {
  const data = doc.data() || {};
  return {
    id: doc.id,
    email: data.email || "",
    name: data.name || "",
    role: data.role === "admin" ? "admin" : "user",
    active: data.active !== false,
    createdAt: data.createdAt?.toDate?.().toISOString?.() || null,
    updatedAt: data.updatedAt?.toDate?.().toISOString?.() || null,
  };
}
