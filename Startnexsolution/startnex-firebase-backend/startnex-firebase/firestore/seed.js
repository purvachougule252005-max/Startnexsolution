/**
 * StartNex Solutions — Firestore Schema & Seed Script
 *
 * Run with:  node seed.js
 * Requires:  GOOGLE_APPLICATION_CREDENTIALS env var pointing to your
 *            Firebase service account JSON key.
 */

const admin = require("firebase-admin");

// ─────────────────────────────────────────────
//  Initialize
// ─────────────────────────────────────────────
admin.initializeApp({
  credential: admin.credential.applicationDefault(),
  projectId: "startnex-solution-prod",
});

const db = admin.firestore();
const FieldValue = admin.firestore.FieldValue;
const Timestamp = admin.firestore.Timestamp;

// ─────────────────────────────────────────────
//  SCHEMA REFERENCE
//  (document structure for each collection)
// ─────────────────────────────────────────────

/*
═══════════════════════════════════════════════════════════════
  Collection: users/{userId}
═══════════════════════════════════════════════════════════════
{
  uid:              string,         // Firebase Auth UID (document ID)
  email:            string,
  displayName:      string,
  photoURL:         string | null,
  role:             "admin" | "moderator" | "user",
  provider:         "password" | "google.com",
  isActive:         boolean,
  isEmailVerified:  boolean,
  phone:            string | null,
  company:          string | null,
  bio:              string | null,
  createdAt:        Timestamp,
  updatedAt:        Timestamp,
  lastLoginAt:      Timestamp,
  loginCount:       number,
  contactSubmissions: number,
}

Sub-collection: users/{userId}/activityLogs/{logId}
{
  action:    string,    // e.g. "role_changed", "login", "profile_updated"
  by:        string,    // uid of actor
  from:      any,
  to:        any,
  timestamp: Timestamp,
}

═══════════════════════════════════════════════════════════════
  Collection: contacts/{contactId}
═══════════════════════════════════════════════════════════════
{
  name:        string,
  email:       string,
  phone:       string,
  service:     "seo"|"social-media"|"ppc"|"web-development"|"content-marketing"|"branding"|"other",
  message:     string,
  budget:      string | null,        // e.g. "10k-25k"
  status:      "new"|"in-progress"|"resolved"|"spam",
  assignedTo:  string | null,        // moderator uid
  notes:       Array<{text, by, at}>,
  source:      string,               // "website"
  ipAddress:   string | null,
  createdAt:   Timestamp,
  updatedAt:   Timestamp,
}

═══════════════════════════════════════════════════════════════
  Collection: leads/{leadId}  (Newsletter)
═══════════════════════════════════════════════════════════════
{
  email:          string,
  status:         "active" | "unsubscribed",
  source:         string,            // "website-footer"
  tags:           string[],
  subscribedAt:   Timestamp,
  unsubscribedAt: Timestamp | null,
  resubscribedAt: Timestamp | null,
}

═══════════════════════════════════════════════════════════════
  Collection: services/{serviceId}
═══════════════════════════════════════════════════════════════
{
  name:        string,
  slug:        string,
  description: string,
  icon:        string,               // font-awesome class e.g. "fas fa-search"
  category:    string,
  features:    string[],
  isActive:    boolean,
  order:       number,
  createdAt:   Timestamp,
}

═══════════════════════════════════════════════════════════════
  Collection: projects/{projectId}  (Portfolio)
═══════════════════════════════════════════════════════════════
{
  title:       string,
  description: string,
  category:    "seo"|"ppc"|"social"|"branding"|"webdev"|"ecommerce"|"software",
  client:      string | null,
  results:     Array<{metric, value, improvement}>,
  coverImage:  string | null,        // Storage URL
  mediaFiles:  Record<string, {path, contentType, size, uploadedAt}>,
  status:      "draft" | "published",
  order:       number,
  createdBy:   string,               // admin uid
  createdAt:   Timestamp,
  updatedAt:   Timestamp,
}

═══════════════════════════════════════════════════════════════
  Collection: blogPosts/{postId}
═══════════════════════════════════════════════════════════════
{
  title:       string,
  slug:        string,               // URL-safe, unique
  content:     string,               // HTML or Markdown
  excerpt:     string,               // 160 chars max
  category:    "seo"|"social-media"|"ppc"|"web-development"|...,
  tags:        string[],
  coverImage:  string | null,
  author:      string,               // user uid
  status:      "draft" | "published" | "archived",
  views:       number,
  likes:       number,
  commentCount:number,
  publishedAt: Timestamp | null,
  createdAt:   Timestamp,
  updatedAt:   Timestamp,
}

Sub-collection: blogPosts/{postId}/comments/{commentId}
{
  authorId:  string,
  content:   string,
  isApproved:boolean,
  createdAt: Timestamp,
}

═══════════════════════════════════════════════════════════════
  Collection: testimonials/{testimonialId}
═══════════════════════════════════════════════════════════════
{
  authorId:   string,               // user uid
  clientName: string,
  company:    string,
  role:       string,               // e.g. "CEO"
  content:    string,
  rating:     number,               // 1–5
  isApproved: boolean,
  reviewedBy: string | null,        // admin uid
  reviewedAt: Timestamp | null,
  createdAt:  Timestamp,
}

═══════════════════════════════════════════════════════════════
  Collection: notifications/{notificationId}
═══════════════════════════════════════════════════════════════
{
  userId:    string,               // recipient uid, or "admin"
  type:      "welcome"|"new_contact"|"role_changed"|"blog_published",
  title:     string,
  message:   string,
  contactId: string | null,        // if type=new_contact
  isRead:    boolean,
  createdAt: Timestamp,
}

═══════════════════════════════════════════════════════════════
  Collection: analytics/{docId}
═══════════════════════════════════════════════════════════════
  doc: "contacts"   → { total: number, <service>: number }
  doc: "newsletter" → { total: number }
  doc: "blog"       → { published: number }
  doc: "storage"    → { totalUploads: number, lastUpload: Timestamp }
  doc: "services"   → { <service>: number }  (enquiry count per service)

═══════════════════════════════════════════════════════════════
  Collection: settings/{settingId}
═══════════════════════════════════════════════════════════════
  doc: "site" → {
    businessName:   string,
    phone:          string,
    email:          string,
    address:        string,
    workingHours:   string,
    socialLinks:    Record<string, string>,
    maintenanceMode:boolean,
  }
*/

// ─────────────────────────────────────────────
//  Seed Functions
// ─────────────────────────────────────────────

async function seedServices() {
  const services = [
    {
      id: "seo",
      name: "Search Engine Optimization",
      slug: "seo",
      description: "Professional SEO services to rank your website higher on Google and drive organic traffic.",
      icon: "fas fa-search",
      category: "digital-marketing",
      features: ["Keyword Research", "On-Page SEO", "Link Building", "Technical SEO", "Monthly Reports"],
      isActive: true,
      order: 1,
      createdAt: Timestamp.now(),
    },
    {
      id: "social-media",
      name: "Social Media Marketing",
      slug: "social-media-marketing",
      description: "Boost your brand presence on all major social media platforms with targeted campaigns.",
      icon: "fas fa-share-alt",
      category: "digital-marketing",
      features: ["Content Creation", "Community Management", "Paid Campaigns", "Analytics", "Influencer Outreach"],
      isActive: true,
      order: 2,
      createdAt: Timestamp.now(),
    },
    {
      id: "ppc",
      name: "Pay-Per-Click Advertising",
      slug: "ppc-advertising",
      description: "ROI-focused Google Ads and Meta Ads campaigns that drive qualified leads.",
      icon: "fas fa-bullhorn",
      category: "digital-marketing",
      features: ["Google Ads", "Meta Ads", "Retargeting", "A/B Testing", "Conversion Tracking"],
      isActive: true,
      order: 3,
      createdAt: Timestamp.now(),
    },
    {
      id: "web-development",
      name: "Web Development",
      slug: "web-development",
      description: "Responsive, fast, and conversion-optimised websites tailored to your brand.",
      icon: "fas fa-laptop-code",
      category: "technology",
      features: ["Custom Design", "Mobile-First", "SEO Ready", "CMS Integration", "E-Commerce"],
      isActive: true,
      order: 4,
      createdAt: Timestamp.now(),
    },
    {
      id: "content-marketing",
      name: "Content Marketing",
      slug: "content-marketing",
      description: "Data-driven content strategies that educate your audience and build authority.",
      icon: "fas fa-pen-nib",
      category: "digital-marketing",
      features: ["Blog Writing", "Infographics", "Video Scripts", "Email Campaigns", "Content Calendar"],
      isActive: true,
      order: 5,
      createdAt: Timestamp.now(),
    },
    {
      id: "branding",
      name: "Branding & Design",
      slug: "branding-design",
      description: "Build a strong, memorable brand identity that resonates with your target audience.",
      icon: "fas fa-paint-brush",
      category: "creative",
      features: ["Logo Design", "Brand Guidelines", "Marketing Materials", "UI/UX Design", "Brand Strategy"],
      isActive: true,
      order: 6,
      createdAt: Timestamp.now(),
    },
  ];

  const batch = db.batch();
  services.forEach(({ id, ...data }) => {
    batch.set(db.collection("services").doc(id), data);
  });
  await batch.commit();
  console.log("✅ Services seeded.");
}

async function seedSettings() {
  await db.collection("settings").doc("site").set({
    businessName: "StartNex Solutions",
    phone: "+91 9168117217",
    email: "startnexsolutions@gmail.com",
    address: "Sangli, Maharashtra, India",
    workingHours: "Mon-Sat, 9:00 AM – 7:00 PM IST",
    socialLinks: {
      facebook: "https://facebook.com/startnexsolutions",
      instagram: "https://instagram.com/startnexsolutions",
      linkedin: "https://linkedin.com/company/startnexsolutions",
      twitter: "https://twitter.com/startnexsolutions",
    },
    maintenanceMode: false,
    updatedAt: Timestamp.now(),
  });
  console.log("✅ Site settings seeded.");
}

async function seedAnalytics() {
  const batch = db.batch();
  const docs = ["contacts", "newsletter", "blog", "storage", "services"];
  docs.forEach((docId) => {
    batch.set(db.collection("analytics").doc(docId), {
      total: 0,
      createdAt: Timestamp.now(),
    });
  });
  await batch.commit();
  console.log("✅ Analytics counters initialised.");
}

async function seedSampleBlogPost() {
  await db.collection("blogPosts").add({
    title: "10 Proven SEO Strategies to Dominate Google Rankings in 2025",
    slug: "10-proven-seo-strategies-2025",
    content: "<p>Search engine optimisation has evolved dramatically...</p>",
    excerpt: "Discover the 10 most effective SEO strategies that are driving real results for businesses in India.",
    category: "seo",
    tags: ["seo", "google", "rankings", "digital-marketing"],
    coverImage: null,
    author: "admin-uid-placeholder",
    status: "published",
    views: 0,
    likes: 0,
    commentCount: 0,
    publishedAt: Timestamp.now(),
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
  });
  console.log("✅ Sample blog post seeded.");
}

// ─────────────────────────────────────────────
//  Run All Seeds
// ─────────────────────────────────────────────
async function seed() {
  console.log("🌱 Seeding Firestore for StartNex Solutions...\n");
  try {
    await seedSettings();
    await seedServices();
    await seedAnalytics();
    await seedSampleBlogPost();
    console.log("\n🎉 All seed data loaded successfully!");
  } catch (err) {
    console.error("❌ Seed error:", err);
    process.exit(1);
  }
  process.exit(0);
}

seed();
