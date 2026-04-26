import * as functions from "firebase-functions";
import {
  db,
  auth,
  FieldValue,
  Timestamp,
  REGION,
  ROLES,
  UserRole,
  runtimeOpts,
  createError,
  verifyAdmin,
  logger,
} from "../config";

// ─────────────────────────────────────────────
//  Trigger: onCreate — fires when a new Firebase Auth user is created
//  Creates the Firestore user document with default 'user' role
// ─────────────────────────────────────────────
export const onUserCreated = functions
  .region(REGION)
  .runWith(runtimeOpts)
  .auth.user()
  .onCreate(async (user) => {
    try {
      const { uid, email, displayName, photoURL, providerData } = user;

      // Determine sign-in provider
      const provider = providerData[0]?.providerId ?? "password";

      const userRecord = {
        uid,
        email: email ?? "",
        displayName: displayName ?? email?.split("@")[0] ?? "User",
        photoURL: photoURL ?? null,
        role: ROLES.USER as UserRole,
        provider,
        isActive: true,
        isEmailVerified: user.emailVerified,
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
        lastLoginAt: Timestamp.now(),
        // Profile fields (editable by user)
        phone: null,
        company: null,
        bio: null,
        // Stats
        contactSubmissions: 0,
        loginCount: 1,
      };

      await db.collection("users").doc(uid).set(userRecord);

      // Set custom claims for role-based access in client SDK
      await auth.setCustomUserClaims(uid, { role: ROLES.USER });

      // Send welcome notification
      await db.collection("notifications").add({
        userId: uid,
        type: "welcome",
        title: "Welcome to StartNex Solutions! 🎉",
        message: `Hi ${userRecord.displayName}, welcome aboard! Our team will reach out shortly.`,
        isRead: false,
        createdAt: Timestamp.now(),
      });

      logger.info(`✅ User created: ${uid} (${email})`);
    } catch (error) {
      logger.error("❌ onUserCreated error:", error);
    }
  });

// ─────────────────────────────────────────────
//  Trigger: onDelete — clean up user data when auth account is deleted
// ─────────────────────────────────────────────
export const onUserDeleted = functions
  .region(REGION)
  .runWith(runtimeOpts)
  .auth.user()
  .onDelete(async (user) => {
    const { uid } = user;
    try {
      const batch = db.batch();

      // Delete user document
      batch.delete(db.collection("users").doc(uid));

      // Delete user notifications
      const notifSnap = await db
        .collection("notifications")
        .where("userId", "==", uid)
        .get();
      notifSnap.docs.forEach((doc) => batch.delete(doc.ref));

      // Delete user activity logs
      const logsSnap = await db
        .collection("users")
        .doc(uid)
        .collection("activityLogs")
        .get();
      logsSnap.docs.forEach((doc) => batch.delete(doc.ref));

      await batch.commit();
      logger.info(`🗑️  Cleaned up data for deleted user: ${uid}`);
    } catch (error) {
      logger.error("❌ onUserDeleted error:", error);
    }
  });

// ─────────────────────────────────────────────
//  Callable: setUserRole — Admin-only role assignment
// ─────────────────────────────────────────────
export const setUserRole = functions
  .region(REGION)
  .runWith(runtimeOpts)
  .https.onCall(async (data: { targetUid: string; role: UserRole }, context) => {
    await verifyAdmin(context);

    const { targetUid, role } = data;

    if (!targetUid || !role) {
      throw createError("invalid-argument", "targetUid and role are required.");
    }

    const validRoles: UserRole[] = ["admin", "moderator", "user"];
    if (!validRoles.includes(role)) {
      throw createError(
        "invalid-argument",
        `Invalid role. Must be one of: ${validRoles.join(", ")}`
      );
    }

    // Prevent demoting yourself
    if (context.auth!.uid === targetUid) {
      throw createError("failed-precondition", "Cannot change your own role.");
    }

    // Update Firestore document
    await db.collection("users").doc(targetUid).update({
      role,
      updatedAt: Timestamp.now(),
    });

    // Update Firebase Auth custom claims (used by SDKs & Security Rules)
    await auth.setCustomUserClaims(targetUid, { role });

    // Log action
    await db.collection("users").doc(targetUid).collection("activityLogs").add({
      action: "role_changed",
      by: context.auth!.uid,
      from: (await db.collection("users").doc(targetUid).get()).data()?.role,
      to: role,
      timestamp: Timestamp.now(),
    });

    logger.info(`🔐 Role set: ${targetUid} → ${role} by ${context.auth!.uid}`);
    return { success: true, message: `Role updated to '${role}'.` };
  });

// ─────────────────────────────────────────────
//  Callable: updateUserProfile — authenticated user updates own profile
// ─────────────────────────────────────────────
export const updateUserProfile = functions
  .region(REGION)
  .runWith(runtimeOpts)
  .https.onCall(
    async (
      data: {
        displayName?: string;
        phone?: string;
        company?: string;
        bio?: string;
      },
      context
    ) => {
      if (!context.auth) {
        throw createError("unauthenticated", "Authentication required.");
      }

      const { displayName, phone, company, bio } = data;
      const allowedUpdates: Record<string, unknown> = { updatedAt: Timestamp.now() };

      if (displayName !== undefined) {
        if (typeof displayName !== "string" || displayName.length > 100) {
          throw createError("invalid-argument", "displayName must be ≤ 100 chars.");
        }
        allowedUpdates.displayName = displayName.trim();
      }

      if (phone !== undefined) {
        if (!/^[+\d\s\-()]{7,20}$/.test(phone)) {
          throw createError("invalid-argument", "Invalid phone number format.");
        }
        allowedUpdates.phone = phone.trim();
      }

      if (company !== undefined) {
        if (company.length > 200) {
          throw createError("invalid-argument", "company must be ≤ 200 chars.");
        }
        allowedUpdates.company = company.trim();
      }

      if (bio !== undefined) {
        if (bio.length > 500) {
          throw createError("invalid-argument", "bio must be ≤ 500 chars.");
        }
        allowedUpdates.bio = bio.trim();
      }

      await db.collection("users").doc(context.auth.uid).update(allowedUpdates);

      // Sync displayName in Firebase Auth
      if (allowedUpdates.displayName) {
        await auth.updateUser(context.auth.uid, {
          displayName: allowedUpdates.displayName as string,
        });
      }

      return { success: true };
    }
  );

// ─────────────────────────────────────────────
//  Callable: getUsers — Admin list all users (paginated)
// ─────────────────────────────────────────────
export const getUsers = functions
  .region(REGION)
  .runWith(runtimeOpts)
  .https.onCall(
    async (
      data: { pageSize?: number; startAfter?: string; role?: UserRole },
      context
    ) => {
      await verifyAdmin(context);

      const pageSize = Math.min(data.pageSize ?? 20, 100);
      let query = db
        .collection("users")
        .orderBy("createdAt", "desc")
        .limit(pageSize);

      if (data.role) {
        query = query.where("role", "==", data.role) as typeof query;
      }

      if (data.startAfter) {
        const startDoc = await db.collection("users").doc(data.startAfter).get();
        if (startDoc.exists) {
          query = query.startAfter(startDoc) as typeof query;
        }
      }

      const snapshot = await query.get();
      const users = snapshot.docs.map((doc) => ({
        id: doc.id,
        ...doc.data(),
        // Mask sensitive fields
        createdAt: doc.data().createdAt?.toDate().toISOString(),
        updatedAt: doc.data().updatedAt?.toDate().toISOString(),
      }));

      return {
        users,
        count: users.length,
        hasMore: users.length === pageSize,
        lastId: users[users.length - 1]?.id ?? null,
      };
    }
  );

// ─────────────────────────────────────────────
//  Scheduled: refreshLastLoginAt — keep login timestamps fresh
//  (This is a lightweight example; Firebase Auth has lastSignInTime natively)
// ─────────────────────────────────────────────
export const trackUserLogin = functions
  .region(REGION)
  .runWith(runtimeOpts)
  .https.onCall(async (_data, context) => {
    if (!context.auth) {
      throw createError("unauthenticated", "Authentication required.");
    }

    await db.collection("users").doc(context.auth.uid).update({
      lastLoginAt: Timestamp.now(),
      loginCount: FieldValue.increment(1),
    });

    return { success: true };
  });
