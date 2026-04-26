import * as admin from "firebase-admin";
import * as functions from "firebase-functions";

// Initialize Firebase Admin (runs once per cold start)
if (!admin.apps.length) {
  admin.initializeApp();
}

export const db = admin.firestore();
export const auth = admin.auth();
export const storage = admin.storage();
export const FieldValue = admin.firestore.FieldValue;
export const Timestamp = admin.firestore.Timestamp;

// ─────────────────────────────────────────────
//  Shared Logger
// ─────────────────────────────────────────────
export const logger = functions.logger;

// ─────────────────────────────────────────────
//  Region config — Mumbai for India traffic
// ─────────────────────────────────────────────
export const REGION = "asia-south1";

// ─────────────────────────────────────────────
//  Runtime options
// ─────────────────────────────────────────────
export const runtimeOpts: functions.RuntimeOptions = {
  timeoutSeconds: 60,
  memory: "256MB",
};

export const heavyRuntimeOpts: functions.RuntimeOptions = {
  timeoutSeconds: 120,
  memory: "512MB",
};

// ─────────────────────────────────────────────
//  Roles
// ─────────────────────────────────────────────
export type UserRole = "admin" | "moderator" | "user";

export const ROLES: Record<string, UserRole> = {
  ADMIN: "admin",
  MODERATOR: "moderator",
  USER: "user",
};

// ─────────────────────────────────────────────
//  Error helper
// ─────────────────────────────────────────────
export function createError(
  code: functions.https.FunctionsErrorCode,
  message: string,
  details?: unknown
): functions.https.HttpsError {
  return new functions.https.HttpsError(code, message, details);
}

// ─────────────────────────────────────────────
//  Verify admin middleware (for callable functions)
// ─────────────────────────────────────────────
export async function verifyAdmin(
  context: functions.https.CallableContext
): Promise<void> {
  if (!context.auth) {
    throw createError("unauthenticated", "Authentication required.");
  }
  const userDoc = await db.collection("users").doc(context.auth.uid).get();
  if (!userDoc.exists || userDoc.data()?.role !== ROLES.ADMIN) {
    throw createError("permission-denied", "Admin access required.");
  }
}

export async function verifyModerator(
  context: functions.https.CallableContext
): Promise<void> {
  if (!context.auth) {
    throw createError("unauthenticated", "Authentication required.");
  }
  const userDoc = await db.collection("users").doc(context.auth.uid).get();
  const role = userDoc.data()?.role;
  if (!userDoc.exists || !["admin", "moderator"].includes(role)) {
    throw createError("permission-denied", "Moderator access required.");
  }
}
