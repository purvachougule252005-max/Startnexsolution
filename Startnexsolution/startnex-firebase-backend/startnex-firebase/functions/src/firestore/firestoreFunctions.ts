import * as functions from "firebase-functions";
import {
  db,
  FieldValue,
  Timestamp,
  REGION,
  runtimeOpts,
  heavyRuntimeOpts,
  createError,
  verifyAdmin,
  verifyModerator,
  logger,
} from "../config";

// ─────────────────────────────────────────────
//  CONTACT FORM
// ─────────────────────────────────────────────

/**
 * Callable: submitContact
 * Validates & saves a contact form submission, then sends email notification.
 */
export const submitContact = functions
  .region(REGION)
  .runWith(runtimeOpts)
  .https.onCall(
    async (data: {
      name: string;
      email: string;
      phone: string;
      service: string;
      message: string;
      budget?: string;
    }) => {
      // ── Validation ──
      const { name, email, phone, service, message, budget } = data;

      if (!name || name.trim().length < 2 || name.length > 100) {
        throw createError("invalid-argument", "Valid name is required (2–100 chars).");
      }

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw createError("invalid-argument", "Valid email is required.");
      }

      if (!phone || !/^[+\d\s\-()]{7,20}$/.test(phone)) {
        throw createError("invalid-argument", "Valid phone number is required.");
      }

      const validServices = [
        "seo",
        "social-media",
        "ppc",
        "web-development",
        "content-marketing",
        "branding",
        "other",
      ];
      if (!service || !validServices.includes(service)) {
        throw createError("invalid-argument", "Valid service selection is required.");
      }

      if (!message || message.trim().length < 10 || message.length > 2000) {
        throw createError("invalid-argument", "Message must be 10–2000 characters.");
      }

      // ── Save to Firestore ──
      const contactRef = await db.collection("contacts").add({
        name: name.trim(),
        email: email.toLowerCase().trim(),
        phone: phone.trim(),
        service,
        message: message.trim(),
        budget: budget ?? null,
        status: "new",           // new | in-progress | resolved | spam
        assignedTo: null,
        notes: [],
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
        ipAddress: null,          // set by HTTP trigger if needed
        source: "website",
      });

      // ── Create admin notification ──
      await db.collection("notifications").add({
        type: "new_contact",
        title: "📬 New Contact Submission",
        message: `${name} is enquiring about ${service}.`,
        contactId: contactRef.id,
        userId: "admin",          // sent to admin dashboard
        isRead: false,
        createdAt: Timestamp.now(),
      });

      // ── Update analytics counter ──
      await db
        .collection("analytics")
        .doc("contacts")
        .set({ total: FieldValue.increment(1) }, { merge: true });

      logger.info(`📬 New contact from ${email} (id: ${contactRef.id})`);

      return {
        success: true,
        contactId: contactRef.id,
        message: "Thank you! We will get back to you within 24 hours.",
      };
    }
  );

/**
 * Callable: updateContactStatus — Moderator updates lead status
 */
export const updateContactStatus = functions
  .region(REGION)
  .runWith(runtimeOpts)
  .https.onCall(
    async (
      data: {
        contactId: string;
        status: "new" | "in-progress" | "resolved" | "spam";
        note?: string;
        assignedTo?: string;
      },
      context
    ) => {
      await verifyModerator(context);

      const { contactId, status, note, assignedTo } = data;
      const validStatuses = ["new", "in-progress", "resolved", "spam"];

      if (!validStatuses.includes(status)) {
        throw createError("invalid-argument", "Invalid status value.");
      }

      const updates: Record<string, unknown> = {
        status,
        updatedAt: Timestamp.now(),
      };

      if (note) {
        updates.notes = FieldValue.arrayUnion({
          text: note,
          by: context.auth!.uid,
          at: Timestamp.now(),
        });
      }

      if (assignedTo) {
        updates.assignedTo = assignedTo;
      }

      await db.collection("contacts").doc(contactId).update(updates);

      return { success: true };
    }
  );

/**
 * Callable: getContacts — Moderator fetches paginated contact list
 */
export const getContacts = functions
  .region(REGION)
  .runWith(runtimeOpts)
  .https.onCall(
    async (
      data: {
        status?: string;
        service?: string;
        pageSize?: number;
        startAfter?: string;
      },
      context
    ) => {
      await verifyModerator(context);

      const pageSize = Math.min(data.pageSize ?? 20, 100);
      let query = db
        .collection("contacts")
        .orderBy("createdAt", "desc")
        .limit(pageSize);

      if (data.status) {
        query = query.where("status", "==", data.status) as typeof query;
      }

      if (data.service) {
        query = query.where("service", "==", data.service) as typeof query;
      }

      if (data.startAfter) {
        const snap = await db.collection("contacts").doc(data.startAfter).get();
        if (snap.exists) query = query.startAfter(snap) as typeof query;
      }

      const snapshot = await query.get();
      return {
        contacts: snapshot.docs.map((d) => ({ id: d.id, ...d.data() })),
        hasMore: snapshot.docs.length === pageSize,
        lastId: snapshot.docs[snapshot.docs.length - 1]?.id ?? null,
      };
    }
  );

// ─────────────────────────────────────────────
//  BLOG POSTS
// ─────────────────────────────────────────────

/**
 * Callable: createBlogPost
 */
export const createBlogPost = functions
  .region(REGION)
  .runWith(heavyRuntimeOpts)
  .https.onCall(
    async (
      data: {
        title: string;
        content: string;
        excerpt: string;
        category: string;
        tags?: string[];
        coverImage?: string;
        status?: "draft" | "published";
      },
      context
    ) => {
      await verifyModerator(context);

      const { title, content, excerpt, category, tags, coverImage, status } = data;

      if (!title || title.trim().length < 3 || title.length > 200) {
        throw createError("invalid-argument", "Title must be 3–200 chars.");
      }

      if (!content || content.trim().length < 100) {
        throw createError("invalid-argument", "Content must be at least 100 chars.");
      }

      const validCategories = [
        "seo",
        "social-media",
        "ppc",
        "web-development",
        "content-marketing",
        "branding",
        "digital-marketing",
        "case-study",
      ];

      if (!validCategories.includes(category)) {
        throw createError("invalid-argument", "Invalid category.");
      }

      // Generate slug from title
      const slug = title
        .toLowerCase()
        .replace(/[^a-z0-9\s-]/g, "")
        .replace(/\s+/g, "-")
        .replace(/-+/g, "-")
        .substring(0, 100);

      const postRef = await db.collection("blogPosts").add({
        title: title.trim(),
        slug: `${slug}-${Date.now()}`,
        content: content.trim(),
        excerpt: excerpt?.trim() ?? content.substring(0, 160),
        category,
        tags: tags ?? [],
        coverImage: coverImage ?? null,
        author: context.auth!.uid,
        status: status ?? "draft",
        views: 0,
        likes: 0,
        commentCount: 0,
        publishedAt: status === "published" ? Timestamp.now() : null,
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
      });

      logger.info(`📝 Blog post created: ${postRef.id} by ${context.auth!.uid}`);
      return { success: true, postId: postRef.id };
    }
  );

/**
 * Callable: updateBlogPost
 */
export const updateBlogPost = functions
  .region(REGION)
  .runWith(heavyRuntimeOpts)
  .https.onCall(
    async (
      data: {
        postId: string;
        title?: string;
        content?: string;
        excerpt?: string;
        category?: string;
        tags?: string[];
        coverImage?: string;
        status?: "draft" | "published" | "archived";
      },
      context
    ) => {
      await verifyModerator(context);

      const { postId, ...fields } = data;
      if (!postId) throw createError("invalid-argument", "postId is required.");

      const postDoc = await db.collection("blogPosts").doc(postId).get();
      if (!postDoc.exists) throw createError("not-found", "Blog post not found.");

      const updates: Record<string, unknown> = { updatedAt: Timestamp.now() };

      if (fields.title) updates.title = fields.title.trim();
      if (fields.content) updates.content = fields.content.trim();
      if (fields.excerpt) updates.excerpt = fields.excerpt.trim();
      if (fields.category) updates.category = fields.category;
      if (fields.tags) updates.tags = fields.tags;
      if (fields.coverImage !== undefined) updates.coverImage = fields.coverImage;

      // Handle publish state change
      if (fields.status) {
        updates.status = fields.status;
        if (fields.status === "published" && postDoc.data()?.status !== "published") {
          updates.publishedAt = Timestamp.now();
        }
      }

      await db.collection("blogPosts").doc(postId).update(updates);
      return { success: true };
    }
  );

/**
 * Callable: getBlogPosts — public fetch (published only)
 */
export const getBlogPosts = functions
  .region(REGION)
  .runWith(runtimeOpts)
  .https.onCall(
    async (data: {
      category?: string;
      pageSize?: number;
      startAfter?: string;
      includeAll?: boolean; // moderators only
    }, context) => {
      const pageSize = Math.min(data.pageSize ?? 10, 50);
      let query = db
        .collection("blogPosts")
        .orderBy("createdAt", "desc")
        .limit(pageSize);

      // Non-moderators only see published posts
      const isMod =
        context.auth &&
        (await db.collection("users").doc(context.auth.uid).get()).data()?.role in [
          "admin",
          "moderator",
        ];

      if (!data.includeAll || !isMod) {
        query = query.where("status", "==", "published") as typeof query;
      }

      if (data.category) {
        query = query.where("category", "==", data.category) as typeof query;
      }

      if (data.startAfter) {
        const snap = await db.collection("blogPosts").doc(data.startAfter).get();
        if (snap.exists) query = query.startAfter(snap) as typeof query;
      }

      const snapshot = await query.get();
      return {
        posts: snapshot.docs.map((d) => ({
          id: d.id,
          title: d.data().title,
          slug: d.data().slug,
          excerpt: d.data().excerpt,
          category: d.data().category,
          tags: d.data().tags,
          coverImage: d.data().coverImage,
          author: d.data().author,
          status: d.data().status,
          views: d.data().views,
          publishedAt: d.data().publishedAt?.toDate().toISOString() ?? null,
          createdAt: d.data().createdAt?.toDate().toISOString(),
        })),
        hasMore: snapshot.docs.length === pageSize,
        lastId: snapshot.docs[snapshot.docs.length - 1]?.id ?? null,
      };
    }
  );

// ─────────────────────────────────────────────
//  NEWSLETTER LEADS
// ─────────────────────────────────────────────

/**
 * Callable: subscribeNewsletter
 */
export const subscribeNewsletter = functions
  .region(REGION)
  .runWith(runtimeOpts)
  .https.onCall(async (data: { email: string }) => {
    const { email } = data;

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw createError("invalid-argument", "Valid email is required.");
    }

    const normalizedEmail = email.toLowerCase().trim();

    // Check for duplicate
    const existing = await db
      .collection("leads")
      .where("email", "==", normalizedEmail)
      .limit(1)
      .get();

    if (!existing.empty) {
      const doc = existing.docs[0];
      if (doc.data().status === "active") {
        return { success: true, message: "Already subscribed!" };
      }
      // Re-activate if previously unsubscribed
      await doc.ref.update({ status: "active", resubscribedAt: Timestamp.now() });
      return { success: true, message: "Welcome back! You are re-subscribed." };
    }

    await db.collection("leads").add({
      email: normalizedEmail,
      status: "active",
      subscribedAt: Timestamp.now(),
      source: "website-footer",
      tags: [],
    });

    await db
      .collection("analytics")
      .doc("newsletter")
      .set({ total: FieldValue.increment(1) }, { merge: true });

    logger.info(`📧 Newsletter signup: ${normalizedEmail}`);
    return { success: true, message: "Successfully subscribed!" };
  });

// ─────────────────────────────────────────────
//  TESTIMONIALS
// ─────────────────────────────────────────────

/**
 * Callable: approveTestimonial — Admin approves pending testimonials
 */
export const approveTestimonial = functions
  .region(REGION)
  .runWith(runtimeOpts)
  .https.onCall(
    async (data: { testimonialId: string; approve: boolean }, context) => {
      await verifyAdmin(context);

      const { testimonialId, approve } = data;

      await db.collection("testimonials").doc(testimonialId).update({
        isApproved: approve,
        reviewedBy: context.auth!.uid,
        reviewedAt: Timestamp.now(),
      });

      return { success: true };
    }
  );

// ─────────────────────────────────────────────
//  ANALYTICS — Firestore triggers
// ─────────────────────────────────────────────

/**
 * Trigger: onContactCreated — Firestore-level counter update
 */
export const onContactCreated = functions
  .region(REGION)
  .runWith(runtimeOpts)
  .firestore.document("contacts/{contactId}")
  .onCreate(async (snap) => {
    const data = snap.data();
    logger.info(`📬 Contact stored: ${snap.id} — service: ${data.service}`);

    // Update service-specific analytics
    await db
      .collection("analytics")
      .doc("services")
      .set(
        { [data.service]: FieldValue.increment(1) },
        { merge: true }
      );
  });

/**
 * Trigger: onBlogPostPublished — Update analytics when post goes live
 */
export const onBlogPostUpdated = functions
  .region(REGION)
  .runWith(runtimeOpts)
  .firestore.document("blogPosts/{postId}")
  .onUpdate(async (change) => {
    const before = change.before.data();
    const after = change.after.data();

    // Post just published
    if (before.status !== "published" && after.status === "published") {
      await db
        .collection("analytics")
        .doc("blog")
        .set({ published: FieldValue.increment(1) }, { merge: true });

      logger.info(`🚀 Blog post published: ${change.after.id}`);
    }
  });
