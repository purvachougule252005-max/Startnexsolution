/**
 * StartNex Solutions — Firebase Client SDK Integration
 *
 * Drop this file into your frontend project.
 * Replace the firebaseConfig values with your actual project credentials
 * from the Firebase Console → Project Settings → Your Apps.
 *
 * Usage:
 *   import { signInWithEmail, submitContactForm } from './firebase-client.js';
 */

// ─────────────────────────────────────────────
//  SDK Imports (via CDN or npm)
//  If using npm: npm install firebase
//  If using CDN: add the scripts below to your HTML <head>
//
//  <script src="https://www.gstatic.com/firebasejs/10.x.x/firebase-app-compat.js"></script>
//  <script src="https://www.gstatic.com/firebasejs/10.x.x/firebase-auth-compat.js"></script>
//  <script src="https://www.gstatic.com/firebasejs/10.x.x/firebase-firestore-compat.js"></script>
//  <script src="https://www.gstatic.com/firebasejs/10.x.x/firebase-functions-compat.js"></script>
//  <script src="https://www.gstatic.com/firebasejs/10.x.x/firebase-storage-compat.js"></script>
// ─────────────────────────────────────────────

import { initializeApp } from "firebase/app";
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  signOut,
  onAuthStateChanged,
  sendPasswordResetEmail,
  sendEmailVerification,
  updateProfile,
} from "firebase/auth";
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  collection,
  query,
  where,
  orderBy,
  limit,
  getDocs,
  onSnapshot,
  serverTimestamp,
} from "firebase/firestore";
import { getFunctions, httpsCallable } from "firebase/functions";
import {
  getStorage,
  ref,
  uploadBytesResumable,
  getDownloadURL,
  deleteObject,
} from "firebase/storage";

// ─────────────────────────────────────────────
//  Firebase Configuration
//  ⚠️  Replace ALL values below with your project's config
// ─────────────────────────────────────────────
const firebaseConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "startnex-solution-prod.firebaseapp.com",
  projectId: "startnex-solution-prod",
  storageBucket: "startnex-solution-prod.appspot.com",
  messagingSenderId: "YOUR_MESSAGING_SENDER_ID",
  appId: "YOUR_APP_ID",
  measurementId: "YOUR_MEASUREMENT_ID",
};

// ─────────────────────────────────────────────
//  Initialize Firebase
// ─────────────────────────────────────────────
const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const functions = getFunctions(app, "asia-south1");
export const storage = getStorage(app);

// ─────────────────────────────────────────────
//  AUTH — Email / Password
// ─────────────────────────────────────────────

/**
 * Register a new user with email and password.
 * The Cloud Function `onUserCreated` automatically creates the Firestore user doc.
 */
export async function signUpWithEmail(email, password, displayName) {
  const credential = await createUserWithEmailAndPassword(auth, email, password);
  // Set displayName in Firebase Auth profile
  await updateProfile(credential.user, { displayName });
  // Send email verification
  await sendEmailVerification(credential.user);
  // Track login
  await trackLogin();
  return credential.user;
}

/**
 * Sign in with email and password.
 */
export async function signInWithEmail(email, password) {
  const credential = await signInWithEmailAndPassword(auth, email, password);
  await trackLogin();
  return credential.user;
}

/**
 * Sign in / sign up with Google OAuth.
 */
export async function signInWithGoogle() {
  const provider = new GoogleAuthProvider();
  provider.addScope("profile");
  provider.addScope("email");
  const credential = await signInWithPopup(auth, provider);
  await trackLogin();
  return credential.user;
}

/**
 * Sign out the current user.
 */
export async function logout() {
  await signOut(auth);
}

/**
 * Send a password reset email.
 */
export async function resetPassword(email) {
  await sendPasswordResetEmail(auth, email);
}

/**
 * Get the current user's ID token (for REST API calls).
 */
export async function getIdToken() {
  const user = auth.currentUser;
  if (!user) throw new Error("No authenticated user.");
  return user.getIdToken();
}

/**
 * Subscribe to auth state changes.
 * @param {Function} callback - Called with user object or null
 * @returns {Function} unsubscribe function
 */
export function onAuthChange(callback) {
  return onAuthStateChanged(auth, callback);
}

// ─────────────────────────────────────────────
//  USER PROFILE
// ─────────────────────────────────────────────

/**
 * Fetch the current user's Firestore profile document.
 */
export async function getUserProfile(uid) {
  const docSnap = await getDoc(doc(db, "users", uid));
  if (!docSnap.exists()) throw new Error("User profile not found.");
  return { id: docSnap.id, ...docSnap.data() };
}

/**
 * Update user profile fields via Cloud Function.
 */
export async function updateUserProfileFn(fields) {
  const fn = httpsCallable(functions, "updateUserProfile");
  return fn(fields);
}

/**
 * Listen to real-time profile updates.
 */
export function watchUserProfile(uid, callback) {
  return onSnapshot(doc(db, "users", uid), (snap) => {
    if (snap.exists()) callback({ id: snap.id, ...snap.data() });
  });
}

// ─────────────────────────────────────────────
//  CONTACT FORM
// ─────────────────────────────────────────────

/**
 * Submit the contact/enquiry form.
 *
 * @example
 * await submitContactForm({
 *   name: "Rahul Sharma",
 *   email: "rahul@example.com",
 *   phone: "+91 98765 43210",
 *   service: "seo",
 *   message: "I want to rank #1 on Google.",
 *   budget: "10k-25k"
 * });
 */
export async function submitContactForm(formData) {
  const fn = httpsCallable(functions, "submitContact");
  const result = await fn(formData);
  return result.data;
}

// ─────────────────────────────────────────────
//  NEWSLETTER
// ─────────────────────────────────────────────

/**
 * Subscribe an email to the newsletter.
 */
export async function subscribeToNewsletter(email) {
  const fn = httpsCallable(functions, "subscribeNewsletter");
  const result = await fn({ email });
  return result.data;
}

// ─────────────────────────────────────────────
//  BLOG
// ─────────────────────────────────────────────

/**
 * Fetch published blog posts with optional filters.
 *
 * @example
 * const posts = await getBlogPosts({ category: "seo", pageSize: 6 });
 */
export async function getBlogPosts({ category, pageSize = 10, startAfter } = {}) {
  const fn = httpsCallable(functions, "getBlogPosts");
  const result = await fn({ category, pageSize, startAfter });
  return result.data;
}

/**
 * Fetch a single published blog post by ID.
 */
export async function getBlogPost(postId) {
  const token = await getIdToken().catch(() => null);
  const res = await fetch(
    `https://asia-south1-startnex-solution-prod.cloudfunctions.net/api/blog/${postId}`,
    token ? { headers: { Authorization: `Bearer ${token}` } } : {}
  );
  if (!res.ok) throw new Error("Blog post not found.");
  return res.json();
}

/**
 * Create a blog post (moderator/admin only).
 */
export async function createBlogPost(postData) {
  const fn = httpsCallable(functions, "createBlogPost");
  const result = await fn(postData);
  return result.data;
}

// ─────────────────────────────────────────────
//  TESTIMONIALS
// ─────────────────────────────────────────────

/**
 * Submit a testimonial (authenticated users).
 */
export async function submitTestimonial(testimonialData) {
  const user = auth.currentUser;
  if (!user) throw new Error("Must be signed in to submit a testimonial.");

  await setDoc(doc(collection(db, "testimonials")), {
    ...testimonialData,
    authorId: user.uid,
    isApproved: false,
    createdAt: serverTimestamp(),
  });
}

/**
 * Fetch approved testimonials.
 */
export async function getTestimonials() {
  const q = query(
    collection(db, "testimonials"),
    where("isApproved", "==", true),
    orderBy("createdAt", "desc"),
    limit(20)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// ─────────────────────────────────────────────
//  PORTFOLIO / PROJECTS
// ─────────────────────────────────────────────

/**
 * Fetch portfolio projects by category.
 *
 * @example
 * const projects = await getProjects({ category: "seo" });
 */
export async function getProjects({ category, pageLimit = 12 } = {}) {
  let q = query(
    collection(db, "projects"),
    where("status", "==", "published"),
    orderBy("order", "asc"),
    limit(pageLimit)
  );

  if (category && category !== "all") {
    q = query(
      collection(db, "projects"),
      where("status", "==", "published"),
      where("category", "==", category),
      orderBy("order", "asc"),
      limit(pageLimit)
    );
  }

  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// ─────────────────────────────────────────────
//  NOTIFICATIONS
// ─────────────────────────────────────────────

/**
 * Listen to real-time unread notifications for the current user.
 */
export function watchNotifications(uid, callback) {
  const q = query(
    collection(db, "notifications"),
    where("userId", "==", uid),
    where("isRead", "==", false),
    orderBy("createdAt", "desc"),
    limit(20)
  );
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  });
}

/**
 * Mark a notification as read.
 */
export async function markNotificationRead(notificationId) {
  await updateDoc(doc(db, "notifications", notificationId), { isRead: true });
}

// ─────────────────────────────────────────────
//  STORAGE — File Upload
// ─────────────────────────────────────────────

/**
 * Upload a file with progress tracking.
 *
 * @example
 * await uploadFile({
 *   file: fileInput.files[0],
 *   folder: "avatars",
 *   onProgress: (pct) => console.log(`${pct}%`)
 * });
 */
export async function uploadFile({ file, folder, projectId, onProgress }) {
  const user = auth.currentUser;
  if (!user) throw new Error("Must be signed in to upload files.");

  // Build storage path
  const timestamp = Date.now();
  const safeFileName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  let storagePath;

  if (folder === "avatars") {
    storagePath = `avatars/${user.uid}/${safeFileName}`;
  } else if (folder === "portfolio" && projectId) {
    storagePath = `portfolio/${projectId}/${timestamp}_${safeFileName}`;
  } else {
    storagePath = `${folder}/${timestamp}_${safeFileName}`;
  }

  const fileRef = ref(storage, storagePath);
  const uploadTask = uploadBytesResumable(fileRef, file);

  return new Promise((resolve, reject) => {
    uploadTask.on(
      "state_changed",
      (snapshot) => {
        const progress = Math.round(
          (snapshot.bytesTransferred / snapshot.totalBytes) * 100
        );
        if (onProgress) onProgress(progress);
      },
      reject,
      async () => {
        const downloadURL = await getDownloadURL(uploadTask.snapshot.ref);
        resolve({ downloadURL, storagePath });
      }
    );
  });
}

/**
 * Delete a file from Firebase Storage.
 */
export async function deleteFile(storagePath) {
  await deleteObject(ref(storage, storagePath));
}

// ─────────────────────────────────────────────
//  REST API Helper — Authenticated fetch
// ─────────────────────────────────────────────

const API_BASE =
  "https://asia-south1-startnex-solution-prod.cloudfunctions.net/api";

/**
 * Make an authenticated request to the StartNex REST API.
 *
 * @example
 * const data = await apiRequest("/admin/dashboard");
 * const contact = await apiRequest("/admin/contacts/123", "PATCH", { status: "resolved" });
 */
export async function apiRequest(endpoint, method = "GET", body = null) {
  const token = await getIdToken().catch(() => null);
  const headers = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${endpoint}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "Request failed" }));
    throw new Error(err.error ?? "API request failed.");
  }

  return res.json();
}

// ─────────────────────────────────────────────
//  Internal helpers
// ─────────────────────────────────────────────

async function trackLogin() {
  try {
    const fn = httpsCallable(functions, "trackUserLogin");
    await fn({});
  } catch (_) {
    // Non-critical — don't block login flow
  }
}
