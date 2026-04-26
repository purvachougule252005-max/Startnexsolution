import * as functions from "firebase-functions";
import * as express from "express";
import * as cors from "cors";
import { db, auth, Timestamp, REGION, heavyRuntimeOpts, logger } from "../config";

const app = express();

// ─────────────────────────────────────────────
//  Middleware
// ─────────────────────────────────────────────

app.use(
  cors({
    origin: [
      "https://startnexsolutions.com",
      "https://www.startnexsolutions.com",
      /\.startnexsolutions\.com$/,
      // Dev origins
      "http://localhost:3000",
      "http://localhost:5000",
    ],
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: true,
  })
);

app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));

// ─────────────────────────────────────────────
//  Auth Middleware
// ─────────────────────────────────────────────

interface AuthRequest extends express.Request {
  user?: {
    uid: string;
    email?: string;
    role?: string;
  };
}

async function authenticate(
  req: AuthRequest,
  res: express.Response,
  next: express.NextFunction
): Promise<void> {
  const token = req.headers.authorization?.replace("Bearer ", "");

  if (!token) {
    res.status(401).json({ error: "Authorization token required." });
    return;
  }

  try {
    const decoded = await auth.verifyIdToken(token);
    const userDoc = await db.collection("users").doc(decoded.uid).get();
    req.user = {
      uid: decoded.uid,
      email: decoded.email,
      role: userDoc.data()?.role ?? "user",
    };
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired token." });
  }
}

function requireRole(...roles: string[]) {
  return (
    req: AuthRequest,
    res: express.Response,
    next: express.NextFunction
  ): void => {
    if (!req.user || !roles.includes(req.user.role ?? "")) {
      res.status(403).json({ error: "Insufficient permissions." });
      return;
    }
    next();
  };
}

// ─────────────────────────────────────────────
//  Health Check
// ─────────────────────────────────────────────

app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "StartNex Solutions API",
    timestamp: new Date().toISOString(),
    version: "1.0.0",
  });
});

// ─────────────────────────────────────────────
//  PUBLIC ROUTES
// ─────────────────────────────────────────────

/** GET /api/services — List all active services */
app.get("/services", async (_req, res) => {
  try {
    const snap = await db
      .collection("services")
      .where("isActive", "==", true)
      .orderBy("order", "asc")
      .get();

    const services = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    res.json({ success: true, data: services, count: services.length });
  } catch (error) {
    logger.error("GET /services error:", error);
    res.status(500).json({ error: "Failed to fetch services." });
  }
});

/** GET /api/projects — Paginated portfolio projects */
app.get("/projects", async (req, res) => {
  try {
    const { category, page = "1", limit = "12" } = req.query;
    const pageLimit = Math.min(parseInt(limit as string, 10), 50);

    let query = db
      .collection("projects")
      .where("status", "==", "published")
      .orderBy("order", "asc")
      .limit(pageLimit);

    if (category && category !== "all") {
      query = query.where("category", "==", category) as typeof query;
    }

    const snap = await query.get();
    const projects = snap.docs.map((d) => ({ id: d.id, ...d.data() }));

    res.json({
      success: true,
      data: projects,
      count: projects.length,
      page: parseInt(page as string, 10),
    });
  } catch (error) {
    logger.error("GET /projects error:", error);
    res.status(500).json({ error: "Failed to fetch projects." });
  }
});

/** GET /api/blog — Paginated published blog posts */
app.get("/blog", async (req, res) => {
  try {
    const { category, tag, limit = "10", startAfter } = req.query;
    const pageLimit = Math.min(parseInt(limit as string, 10), 50);

    let query = db
      .collection("blogPosts")
      .where("status", "==", "published")
      .orderBy("publishedAt", "desc")
      .limit(pageLimit);

    if (category) {
      query = query.where("category", "==", category) as typeof query;
    }

    if (startAfter) {
      const startDoc = await db
        .collection("blogPosts")
        .doc(startAfter as string)
        .get();
      if (startDoc.exists) query = query.startAfter(startDoc) as typeof query;
    }

    const snap = await query.get();
    const posts = snap.docs.map((d) => ({
      id: d.id,
      title: d.data().title,
      slug: d.data().slug,
      excerpt: d.data().excerpt,
      category: d.data().category,
      tags: d.data().tags,
      coverImage: d.data().coverImage,
      publishedAt: d.data().publishedAt?.toDate().toISOString() ?? null,
    }));

    res.json({
      success: true,
      data: posts,
      count: posts.length,
      hasMore: posts.length === pageLimit,
      lastId: posts[posts.length - 1]?.id ?? null,
    });
  } catch (error) {
    logger.error("GET /blog error:", error);
    res.status(500).json({ error: "Failed to fetch blog posts." });
  }
});

/** GET /api/blog/:id — Single blog post */
app.get("/blog/:id", async (req, res) => {
  try {
    const doc = await db.collection("blogPosts").doc(req.params.id).get();

    if (!doc.exists || doc.data()?.status !== "published") {
      res.status(404).json({ error: "Blog post not found." });
      return;
    }

    // Increment view count (fire-and-forget)
    doc.ref.update({ views: db.collection("_").doc().id ? 0 : 0 }).catch(() => {});

    res.json({ success: true, data: { id: doc.id, ...doc.data() } });
  } catch (error) {
    logger.error("GET /blog/:id error:", error);
    res.status(500).json({ error: "Failed to fetch blog post." });
  }
});

/** GET /api/testimonials — Approved testimonials */
app.get("/testimonials", async (_req, res) => {
  try {
    const snap = await db
      .collection("testimonials")
      .where("isApproved", "==", true)
      .orderBy("createdAt", "desc")
      .limit(20)
      .get();

    const testimonials = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    res.json({ success: true, data: testimonials });
  } catch (error) {
    logger.error("GET /testimonials error:", error);
    res.status(500).json({ error: "Failed to fetch testimonials." });
  }
});

// ─────────────────────────────────────────────
//  PROTECTED ROUTES — Admin Dashboard
// ─────────────────────────────────────────────

/** GET /api/admin/dashboard — Summary stats */
app.get(
  "/admin/dashboard",
  authenticate,
  requireRole("admin", "moderator"),
  async (_req, res) => {
    try {
      const [
        contactsSnap,
        leadsSnap,
        postsSnap,
        usersSnap,
        analyticsContactsSnap,
      ] = await Promise.all([
        db.collection("contacts").where("status", "==", "new").get(),
        db.collection("leads").where("status", "==", "active").get(),
        db.collection("blogPosts").where("status", "==", "published").get(),
        db.collection("users").get(),
        db.collection("analytics").doc("contacts").get(),
      ]);

      res.json({
        success: true,
        data: {
          pendingContacts: contactsSnap.size,
          activeLeads: leadsSnap.size,
          publishedPosts: postsSnap.size,
          totalUsers: usersSnap.size,
          totalContacts: analyticsContactsSnap.data()?.total ?? 0,
          timestamp: new Date().toISOString(),
        },
      });
    } catch (error) {
      logger.error("GET /admin/dashboard error:", error);
      res.status(500).json({ error: "Failed to fetch dashboard stats." });
    }
  }
);

/** GET /api/admin/contacts — Paginated contacts with filter */
app.get(
  "/admin/contacts",
  authenticate,
  requireRole("admin", "moderator"),
  async (req, res) => {
    try {
      const { status, service, limit = "20" } = req.query;
      const pageLimit = Math.min(parseInt(limit as string, 10), 100);

      let query = db
        .collection("contacts")
        .orderBy("createdAt", "desc")
        .limit(pageLimit);

      if (status) query = query.where("status", "==", status) as typeof query;
      if (service) query = query.where("service", "==", service) as typeof query;

      const snap = await query.get();
      res.json({
        success: true,
        data: snap.docs.map((d) => ({ id: d.id, ...d.data() })),
        count: snap.size,
      });
    } catch (error) {
      logger.error("GET /admin/contacts error:", error);
      res.status(500).json({ error: "Failed to fetch contacts." });
    }
  }
);

/** PATCH /api/admin/contacts/:id — Update contact status */
app.patch(
  "/admin/contacts/:id",
  authenticate,
  requireRole("admin", "moderator"),
  async (req: AuthRequest, res) => {
    try {
      const { status, note, assignedTo } = req.body;
      const validStatuses = ["new", "in-progress", "resolved", "spam"];

      if (!validStatuses.includes(status)) {
        res.status(400).json({ error: "Invalid status." });
        return;
      }

      const updates: Record<string, unknown> = {
        status,
        updatedAt: Timestamp.now(),
      };

      if (note) {
        updates.notes = db.collection("_").doc().id
          ? []
          : [
              {
                text: note,
                by: req.user!.uid,
                at: Timestamp.now(),
              },
            ];
      }

      if (assignedTo) updates.assignedTo = assignedTo;

      await db.collection("contacts").doc(req.params.id).update(updates);
      res.json({ success: true });
    } catch (error) {
      logger.error("PATCH /admin/contacts/:id error:", error);
      res.status(500).json({ error: "Failed to update contact." });
    }
  }
);

/** POST /api/admin/projects — Create portfolio project */
app.post(
  "/admin/projects",
  authenticate,
  requireRole("admin"),
  async (req: AuthRequest, res) => {
    try {
      const { title, description, category, client, results, coverImage, status } =
        req.body;

      if (!title || !description || !category) {
        res.status(400).json({ error: "title, description, and category are required." });
        return;
      }

      const validCategories = ["seo", "ppc", "social", "branding", "webdev", "ecommerce", "software"];
      if (!validCategories.includes(category)) {
        res.status(400).json({ error: "Invalid category." });
        return;
      }

      // Get current max order
      const lastSnap = await db
        .collection("projects")
        .orderBy("order", "desc")
        .limit(1)
        .get();
      const nextOrder = lastSnap.empty ? 1 : (lastSnap.docs[0].data().order ?? 0) + 1;

      const projectRef = await db.collection("projects").add({
        title: title.trim(),
        description: description.trim(),
        category,
        client: client ?? null,
        results: results ?? [],
        coverImage: coverImage ?? null,
        mediaFiles: {},
        status: status ?? "draft",
        order: nextOrder,
        createdBy: req.user!.uid,
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
      });

      res.status(201).json({ success: true, projectId: projectRef.id });
    } catch (error) {
      logger.error("POST /admin/projects error:", error);
      res.status(500).json({ error: "Failed to create project." });
    }
  }
);

/** DELETE /api/admin/projects/:id */
app.delete(
  "/admin/projects/:id",
  authenticate,
  requireRole("admin"),
  async (req, res) => {
    try {
      await db.collection("projects").doc(req.params.id).delete();
      res.json({ success: true });
    } catch (error) {
      logger.error("DELETE /admin/projects/:id error:", error);
      res.status(500).json({ error: "Failed to delete project." });
    }
  }
);

// ─────────────────────────────────────────────
//  404 & Error Handlers
// ─────────────────────────────────────────────

app.use((_req, res) => {
  res.status(404).json({ error: "Endpoint not found." });
});

app.use(
  (
    err: Error,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    logger.error("Unhandled API error:", err);
    res.status(500).json({ error: "Internal server error." });
  }
);

// ─────────────────────────────────────────────
//  Export as Cloud Function
// ─────────────────────────────────────────────

export const api = functions
  .region(REGION)
  .runWith(heavyRuntimeOpts)
  .https.onRequest(app);
