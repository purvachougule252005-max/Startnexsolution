import * as functions from "firebase-functions";
import * as path from "path";
import {
  db,
  storage,
  Timestamp,
  REGION,
  runtimeOpts,
  createError,
  verifyAdmin,
  verifyModerator,
  logger,
} from "../config";

// ─────────────────────────────────────────────
//  Trigger: onFileUploaded — validates & processes new uploads
// ─────────────────────────────────────────────
export const onFileUploaded = functions
  .region(REGION)
  .runWith({ ...runtimeOpts, memory: "512MB" })
  .storage.object()
  .onFinalize(async (object) => {
    const filePath = object.name ?? "";
    const contentType = object.contentType ?? "";
    const size = parseInt(object.size ?? "0", 10);

    logger.info(`📦 File uploaded: ${filePath} (${contentType}, ${size} bytes)`);

    // ── Validate content type ──
    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/gif",
      "application/pdf",
      "video/mp4",
    ];

    if (!allowedTypes.includes(contentType)) {
      logger.warn(`🚫 Invalid file type: ${contentType} — deleting ${filePath}`);
      await storage.bucket().file(filePath).delete();
      return;
    }

    // ── Auto-tag in Firestore if it's a portfolio image ──
    if (filePath.startsWith("portfolio/")) {
      const parts = filePath.split("/");
      const projectId = parts[1];

      if (projectId) {
        await db
          .collection("projects")
          .doc(projectId)
          .set(
            {
              mediaFiles: {
                [path.basename(filePath)]: {
                  path: filePath,
                  contentType,
                  size,
                  uploadedAt: Timestamp.now(),
                },
              },
              updatedAt: Timestamp.now(),
            },
            { merge: true }
          );
      }
    }

    // ── Log to storage analytics ──
    await db
      .collection("analytics")
      .doc("storage")
      .set(
        {
          totalUploads: functions.firestore !== undefined ? 0 : 0, // placeholder
          lastUpload: Timestamp.now(),
        },
        { merge: true }
      );
  });

// ─────────────────────────────────────────────
//  Trigger: onFileDeleted — clean up Firestore refs
// ─────────────────────────────────────────────
export const onFileDeleted = functions
  .region(REGION)
  .runWith(runtimeOpts)
  .storage.object()
  .onDelete(async (object) => {
    const filePath = object.name ?? "";
    logger.info(`🗑️  File deleted: ${filePath}`);

    if (filePath.startsWith("avatars/")) {
      const userId = filePath.split("/")[1];
      if (userId) {
        await db
          .collection("users")
          .doc(userId)
          .update({ photoURL: null, updatedAt: Timestamp.now() });
      }
    }
  });

// ─────────────────────────────────────────────
//  Callable: getUploadUrl — Generate signed upload URL for direct client upload
// ─────────────────────────────────────────────
export const getUploadUrl = functions
  .region(REGION)
  .runWith(runtimeOpts)
  .https.onCall(
    async (
      data: {
        fileName: string;
        contentType: string;
        folder: "avatars" | "portfolio" | "blog" | "documents" | "temp";
        projectId?: string;
      },
      context
    ) => {
      if (!context.auth) {
        throw createError("unauthenticated", "Authentication required.");
      }

      const { fileName, contentType, folder, projectId } = data;

      // Validate content types per folder
      const folderContentTypes: Record<string, string[]> = {
        avatars: ["image/jpeg", "image/png", "image/webp"],
        portfolio: ["image/jpeg", "image/png", "image/webp", "image/gif", "video/mp4"],
        blog: ["image/jpeg", "image/png", "image/webp"],
        documents: ["application/pdf"],
        temp: ["image/jpeg", "image/png", "image/webp", "application/pdf"],
      };

      if (!folderContentTypes[folder]?.includes(contentType)) {
        throw createError(
          "invalid-argument",
          `Content type '${contentType}' not allowed in '${folder}'.`
        );
      }

      // Permission check per folder
      if (["portfolio", "documents"].includes(folder)) {
        await verifyAdmin({ auth: context.auth } as functions.https.CallableContext);
      }

      if (folder === "blog") {
        await verifyModerator({
          auth: context.auth,
        } as functions.https.CallableContext);
      }

      // Build storage path
      const sanitizedFileName = fileName
        .replace(/[^a-zA-Z0-9._-]/g, "_")
        .substring(0, 100);

      let storagePath: string;
      if (folder === "avatars") {
        storagePath = `avatars/${context.auth.uid}/${sanitizedFileName}`;
      } else if (folder === "portfolio" && projectId) {
        storagePath = `portfolio/${projectId}/${sanitizedFileName}`;
      } else {
        storagePath = `${folder}/${Date.now()}_${sanitizedFileName}`;
      }

      const bucket = storage.bucket();
      const file = bucket.file(storagePath);

      const [signedUrl] = await file.getSignedUrl({
        version: "v4",
        action: "write",
        expires: Date.now() + 15 * 60 * 1000, // 15 minutes
        contentType,
      });

      logger.info(
        `🔗 Signed URL generated for ${storagePath} by ${context.auth.uid}`
      );

      return {
        uploadUrl: signedUrl,
        storagePath,
        expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      };
    }
  );

// ─────────────────────────────────────────────
//  Scheduled: cleanTempFiles — runs daily, removes files older than 24h
// ─────────────────────────────────────────────
export const cleanTempFiles = functions
  .region(REGION)
  .runWith({ ...runtimeOpts, timeoutSeconds: 120 })
  .pubsub.schedule("every 24 hours")
  .onRun(async () => {
    const bucket = storage.bucket();
    const [files] = await bucket.getFiles({ prefix: "temp/" });

    const cutoff = Date.now() - 24 * 60 * 60 * 1000; // 24h ago
    let deleted = 0;

    for (const file of files) {
      const [metadata] = await file.getMetadata();
      const created = new Date(metadata.timeCreated as string).getTime();

      if (created < cutoff) {
        await file.delete();
        deleted++;
      }
    }

    logger.info(`🧹 Cleaned ${deleted} temp files.`);
    return null;
  });
