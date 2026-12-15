/**
 * Server-only Firebase Admin SDK setup.
 *
 * Requires a service account key in .env.local (see README.md):
 *   FIREBASE_SERVICE_ACCOUNT_KEY='{"type":"service_account",...}'
 * or the same JSON encoded as base64:
 *   FIREBASE_SERVICE_ACCOUNT_BASE64=...
 * or separate variables:
 *   FIREBASE_PROJECT_ID=...
 *   FIREBASE_CLIENT_EMAIL=...
 *   FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
 */

import { getApps, initializeApp, cert } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const ADMIN_APP_NAME = "hvac-duct-admin";

function parseServiceAccount() {
  const rawKey = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
  const base64Key = process.env.FIREBASE_SERVICE_ACCOUNT_BASE64;

  if (rawKey) {
    let trimmed = rawKey.trim();
    if (
      (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
      (trimmed.startsWith('"') && trimmed.endsWith('"'))
    ) {
      trimmed = trimmed.slice(1, -1).trim();
    }
    const json = trimmed.startsWith("{")
      ? trimmed
      : Buffer.from(trimmed, "base64").toString("utf8");
    try {
      return JSON.parse(json);
    } catch {
      throw new Error(
        "FIREBASE_SERVICE_ACCOUNT_KEY is not valid JSON. Paste the service account JSON key into the environment variables."
      );
    }
  }

  if (base64Key) {
    try {
      return JSON.parse(Buffer.from(base64Key.trim(), "base64").toString("utf8"));
    } catch {
      throw new Error(
        "FIREBASE_SERVICE_ACCOUNT_BASE64 is not valid base64-encoded JSON."
      );
    }
  }

  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY;

  if (projectId && clientEmail && privateKey) {
    return {
      project_id: projectId,
      client_email: clientEmail,
      private_key: privateKey.replace(/\\n/g, "\n"),
    };
  }

  throw new Error(
    "Firebase Admin is not configured. Add FIREBASE_SERVICE_ACCOUNT_KEY (service account JSON) to the environment variables and restart/redeploy the server."
  );
}

function getAdminApp() {
  const existing = getApps().find((app) => app.name === ADMIN_APP_NAME);
  if (existing) return existing;

  const serviceAccount = parseServiceAccount();
  if (serviceAccount.private_key) {
    serviceAccount.private_key = serviceAccount.private_key.replace(/\\n/g, "\n");
  }

  return initializeApp(
    {
      credential: cert(serviceAccount),
      projectId: serviceAccount.project_id,
    },
    ADMIN_APP_NAME
  );
}

export function getAdminAuth() {
  return getAuth(getAdminApp());
}

export function getAdminDb() {
  return getFirestore(getAdminApp());
}
