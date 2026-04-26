# StartNex Solutions — Firebase Backend

> Production-ready Firebase backend for **StartNex Solutions** — India's digital marketing agency.  
> Built with Firebase Auth, Firestore, Cloud Functions (TypeScript), Storage, and an Express REST API.

---

## 📁 Project Structure

```
startnex-firebase/
│
├── firebase.json                   # Firebase project config (hosting, functions, emulators)
├── .firebaserc                     # Project aliases (prod / staging)
├── .env.example                    # Environment variable template
├── firebase-client.js              # Drop-in client SDK integration for your frontend
│
├── firestore/
│   ├── firestore.rules             # Firestore security rules
│   ├── firestore.indexes.json      # Composite query indexes
│   └── seed.js                     # Seed script (services, settings, sample data)
│
├── storage/
│   └── storage.rules               # Firebase Storage security rules
│
├── functions/                      # Cloud Functions (TypeScript)
│   ├── package.json
│   ├── tsconfig.json
│   └── src/
│       ├── index.ts                # Main export — all functions registered here
│       ├── config.ts               # Admin SDK init, shared helpers, role types
│       ├── auth/
│       │   └── authFunctions.ts    # User lifecycle, role management, profile
│       ├── firestore/
│       │   ├── firestoreFunctions.ts   # Contact, Blog, Newsletter, Testimonial logic
│       │   └── emailNotifications.ts   # Nodemailer email triggers
│       ├── storage/
│       │   └── storageFunctions.ts     # Upload validation, signed URLs, temp cleanup
│       └── api/
│           └── restApi.ts          # Express REST API (public + admin endpoints)
│
└── .github/
    └── workflows/
        └── deploy.yml              # CI/CD — auto-deploy on push to main
```

---

## 🗄️ Firestore Schema

| Collection | Purpose | Access |
|---|---|---|
| `users/{uid}` | User profiles & roles | Owner + Admin |
| `users/{uid}/activityLogs` | Audit trail | Owner + Admin (read-only) |
| `contacts/{id}` | Contact form submissions | Public write, Moderator+ read |
| `leads/{id}` | Newsletter subscribers | Public write, Moderator+ read |
| `services/{id}` | Agency service offerings | Public read, Admin write |
| `projects/{id}` | Portfolio projects | Public (published), Admin write |
| `blogPosts/{id}` | Blog posts | Public (published), Moderator+ write |
| `blogPosts/{id}/comments` | Post comments | Auth write, Public read |
| `testimonials/{id}` | Client testimonials | Auth write (pending), Admin approve |
| `notifications/{id}` | User/admin notifications | Owner read, Function write |
| `analytics/{docId}` | Site counters & stats | Admin only |
| `settings/site` | Global site configuration | Public read, Admin write |

### User Roles

| Role | Permissions |
|---|---|
| `user` | Own profile, submit contacts, comments, testimonials |
| `moderator` | + Read/update contacts, create/edit blog posts |
| `admin` | Full access, role assignment, delete operations |

---

## ☁️ Cloud Functions

### Auth Triggers
| Function | Trigger | Description |
|---|---|---|
| `onUserCreated` | Auth onCreate | Creates Firestore user doc, sets custom claims, sends welcome notification |
| `onUserDeleted` | Auth onDelete | Cleans up user document, notifications, activity logs |

### Callable Functions
| Function | Role | Description |
|---|---|---|
| `setUserRole` | Admin | Assign/change user role (updates Auth claims + Firestore) |
| `updateUserProfile` | User | Update displayName, phone, company, bio |
| `getUsers` | Admin | Paginated user list with role filter |
| `trackUserLogin` | User | Record last login timestamp |
| `submitContact` | Public | Validate + save contact form, trigger email |
| `updateContactStatus` | Moderator | Change status, add notes, assign lead |
| `getContacts` | Moderator | Paginated/filtered contact list |
| `createBlogPost` | Moderator | Create blog post with validation |
| `updateBlogPost` | Moderator | Update post fields and publish state |
| `getBlogPosts` | Public | Paginated published posts |
| `subscribeNewsletter` | Public | Subscribe/re-activate email with dedup |
| `approveTestimonial` | Admin | Approve or reject pending testimonial |
| `getUploadUrl` | Auth | Generate 15-min signed upload URL |

### Firestore Triggers
| Function | Trigger | Description |
|---|---|---|
| `onContactCreated` | contacts onCreate | Update service analytics counter |
| `onBlogPostUpdated` | blogPosts onUpdate | Track publish event in analytics |
| `sendContactEmails` | contacts onCreate | Send confirmation + admin notification emails |
| `sendWelcomeEmail` | users onCreate | Send welcome email to new user |

### Storage Triggers & Scheduled
| Function | Type | Description |
|---|---|---|
| `onFileUploaded` | Storage onFinalize | Validate file type, tag portfolio images in Firestore |
| `onFileDeleted` | Storage onDelete | Remove Storage references from Firestore |
| `cleanTempFiles` | Scheduled (daily) | Delete /temp files older than 24 hours |

### REST API — `/api/*`
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/health` | None | Health check |
| `GET` | `/services` | None | All active services |
| `GET` | `/projects?category=seo` | None | Published portfolio projects |
| `GET` | `/blog?category=seo&limit=10` | None | Paginated blog posts |
| `GET` | `/blog/:id` | None | Single blog post |
| `GET` | `/testimonials` | None | Approved testimonials |
| `GET` | `/admin/dashboard` | Moderator | Summary stats |
| `GET` | `/admin/contacts?status=new` | Moderator | Filtered contacts |
| `PATCH` | `/admin/contacts/:id` | Moderator | Update contact status |
| `POST` | `/admin/projects` | Admin | Create portfolio project |
| `DELETE` | `/admin/projects/:id` | Admin | Delete project |

---

## 🚀 Setup & Deployment

### Prerequisites
- Node.js 20+
- Firebase CLI: `npm install -g firebase-tools`
- A Firebase project (Blaze plan required for Cloud Functions)

---

### Step 1 — Create Firebase Project

1. Go to [Firebase Console](https://console.firebase.google.com)
2. Click **Add project** → Name it `startnex-solution-prod`
3. Enable **Google Analytics** (optional but recommended)
4. **Upgrade to Blaze plan** (pay-as-you-go, required for external HTTP calls in Functions)

---

### Step 2 — Enable Firebase Services

In the Firebase Console for your project:

```
Authentication  → Sign-in method → Enable: Email/Password + Google
Firestore       → Create database → Start in Production mode → Region: asia-south1
Storage         → Get started → Region: asia-south1
Functions       → Already included in Blaze plan
```

---

### Step 3 — Configure Google OAuth

1. In Firebase Console → Authentication → Sign-in method → Google → Enable
2. Add your domain to **Authorised domains**:
   - `startnexsolutions.com`
   - `www.startnexsolutions.com`
   - `localhost` (for dev)

---

### Step 4 — Clone & Install

```bash
# Clone or copy this backend directory
cd startnex-firebase

# Install Cloud Functions dependencies
cd functions
npm install
cd ..
```

---

### Step 5 — Firebase Login & Project Link

```bash
# Login to Firebase CLI
firebase login

# Link to your Firebase project
firebase use startnex-solution-prod

# Verify
firebase projects:list
```

---

### Step 6 — Set Environment Config

```bash
# Set email credentials for Nodemailer
firebase functions:config:set \
  email.user="startnexsolutions@gmail.com" \
  email.pass="YOUR_GMAIL_APP_PASSWORD"

# Verify config
firebase functions:config:get
```

> **Gmail App Password:** Go to [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords), generate a password for "Mail", and use that — NOT your regular Gmail password.

---

### Step 7 — Build Cloud Functions

```bash
cd functions
npm run build
cd ..
```

---

### Step 8 — Deploy

```bash
# Deploy everything at once
firebase deploy

# Or deploy specific services:
firebase deploy --only firestore:rules
firebase deploy --only firestore:indexes
firebase deploy --only storage
firebase deploy --only functions
firebase deploy --only hosting
```

---

### Step 9 — Seed Initial Data

```bash
# Set Application Default Credentials
export GOOGLE_APPLICATION_CREDENTIALS="/path/to/your/serviceAccountKey.json"

# Download service account:
# Firebase Console → Project Settings → Service Accounts → Generate New Private Key

# Run seed
node firestore/seed.js
```

---

### Step 10 — Integrate Frontend

Copy `firebase-client.js` to your frontend project and update `firebaseConfig`:

```javascript
// In firebase-client.js, replace:
const firebaseConfig = {
  apiKey: "YOUR_API_KEY",        // from Firebase Console → Project Settings
  authDomain: "...",
  projectId: "...",
  // ...
};
```

**Get your config:** Firebase Console → Project Settings → Your Apps → Web App → SDK setup

Then connect your contact form:

```javascript
import { submitContactForm, subscribeToNewsletter, signInWithGoogle } from './firebase-client.js';

// Contact form submission
document.getElementById('contactForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const result = await submitContactForm({
      name: document.querySelector('[placeholder="Your Name"]').value,
      email: document.querySelector('[type="email"]').value,
      phone: document.querySelector('[type="tel"]').value,
      service: document.querySelector('select').value,
      message: document.querySelector('textarea').value,
    });
    alert(result.message); // "Thank you! We will get back to you within 24 hours."
  } catch (err) {
    alert('Error: ' + err.message);
  }
});

// Newsletter form
document.querySelector('.newsletter-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = e.target.querySelector('[type="email"]').value;
  const result = await subscribeToNewsletter(email);
  alert(result.message);
});
```

---

### Step 11 — Set First Admin

After creating your admin account:

```javascript
// Run this ONCE in browser console (logged in as admin):
const functions = firebase.functions();
const setRole = functions.httpsCallable('setUserRole');
// Note: First admin must be set via Firebase Console or Admin SDK
```

**Via Firebase Console (easiest):**
1. Go to Firestore → users collection
2. Find your user document
3. Manually set `role: "admin"`
4. Go to Functions → logs to confirm custom claims update

**Via Admin SDK script:**
```javascript
// scripts/make-admin.js
const admin = require('firebase-admin');
admin.initializeApp({ credential: admin.credential.applicationDefault() });

const uid = 'YOUR_USER_UID';
await admin.auth().setCustomUserClaims(uid, { role: 'admin' });
await admin.firestore().collection('users').doc(uid).update({ role: 'admin' });
console.log('Done!');
```

---

## 🧪 Local Development with Emulators

```bash
# Start all emulators
firebase emulators:start

# Emulator UI: http://localhost:4000
# Auth:        http://localhost:9099
# Firestore:   http://localhost:8080
# Functions:   http://localhost:5001
# Storage:     http://localhost:9199
```

Connect frontend to emulators (add to `firebase-client.js`):

```javascript
// In development only
if (location.hostname === 'localhost') {
  connectAuthEmulator(auth, 'http://localhost:9099');
  connectFirestoreEmulator(db, 'localhost', 8080);
  connectFunctionsEmulator(functions, 'localhost', 5001);
  connectStorageEmulator(storage, 'localhost', 9199);
}
```

---

## 🔐 Security Checklist

- [x] Firestore rules: users can only read/write own data
- [x] Firestore rules: admin/moderator elevated access with role validation
- [x] Firestore rules: public contact/newsletter create with field validation
- [x] Storage rules: file type and size limits enforced
- [x] Storage rules: folder-level permission checks
- [x] Cloud Functions: input validation on all callable functions
- [x] Cloud Functions: role verification before sensitive operations
- [x] REST API: JWT auth middleware + role guard
- [x] REST API: CORS restricted to your domains
- [x] Custom claims: role synced in Firebase Auth tokens
- [x] Email: using App Password (not raw credentials)
- [x] No secrets in source code (all in `functions:config`)

---

## 💡 API Usage Examples

### Submit Contact Form
```bash
curl -X POST \
  https://asia-south1-startnex-solution-prod.cloudfunctions.net/api \
  -H "Content-Type: application/json" \
  -d '{"name":"Rahul","email":"rahul@test.com","phone":"+919876543210","service":"seo","message":"I want to rank on Google"}'
```

### Fetch Published Blog Posts
```bash
curl "https://asia-south1-startnex-solution-prod.cloudfunctions.net/api/blog?category=seo&limit=5"
```

### Admin Dashboard (authenticated)
```bash
curl -H "Authorization: Bearer YOUR_ID_TOKEN" \
  "https://asia-south1-startnex-solution-prod.cloudfunctions.net/api/admin/dashboard"
```

---

## 📊 Estimated Firebase Usage (Free Tier Limits)

| Service | Free Tier | Estimated Monthly Usage |
|---|---|---|
| Auth | Unlimited | ~50–200 users |
| Firestore reads | 50,000/day | ~5,000–20,000 |
| Firestore writes | 20,000/day | ~500–2,000 |
| Functions invocations | 2M/month | ~10,000–50,000 |
| Storage | 5 GB | ~500 MB–2 GB |

> Blaze plan is required for Cloud Functions + external emails. Estimated cost: **₹0–₹500/month** for typical agency traffic.

---

## 🛠️ Tech Stack

| Layer | Technology |
|---|---|
| Authentication | Firebase Authentication |
| Database | Cloud Firestore |
| Server Logic | Firebase Cloud Functions (Node.js 20, TypeScript) |
| File Storage | Firebase Storage |
| REST API | Express.js on Cloud Functions |
| Email | Nodemailer + Gmail |
| CI/CD | GitHub Actions |
| Region | `asia-south1` (Mumbai) |

---

*Built for StartNex Solutions — Sangli, Maharashtra 🇮🇳*
