/**
 * StartNex Solutions — Firebase Cloud Functions Entry Point
 *
 * All functions are exported from their respective modules and
 * re-exported here so Firebase picks them up at deployment.
 *
 * Region: asia-south1 (Mumbai) — optimal for India traffic
 */

// ── Auth Functions ──────────────────────────────────────────────
export {
  onUserCreated,
  onUserDeleted,
  setUserRole,
  updateUserProfile,
  getUsers,
  trackUserLogin,
} from "./auth/authFunctions";

// ── Firestore / Business Logic Functions ───────────────────────
export {
  submitContact,
  updateContactStatus,
  getContacts,
  createBlogPost,
  updateBlogPost,
  getBlogPosts,
  subscribeNewsletter,
  approveTestimonial,
  onContactCreated,
  onBlogPostUpdated,
} from "./firestore/firestoreFunctions";

// ── Email Notifications ────────────────────────────────────────
export {
  sendContactEmails,
  sendWelcomeEmail,
} from "./firestore/emailNotifications";

// ── Storage Functions ──────────────────────────────────────────
export {
  onFileUploaded,
  onFileDeleted,
  getUploadUrl,
  cleanTempFiles,
} from "./storage/storageFunctions";

// ── REST API ───────────────────────────────────────────────────
export { api } from "./api/restApi";
