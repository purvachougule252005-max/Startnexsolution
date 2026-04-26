import * as functions from "firebase-functions";
import * as nodemailer from "nodemailer";
import { REGION, runtimeOpts, logger } from "../config";

// ─────────────────────────────────────────────
//  Transport — configure via Firebase environment config:
//  firebase functions:config:set email.user="..." email.pass="..."
// ─────────────────────────────────────────────

function getTransporter() {
  const emailUser =
    functions.config().email?.user ?? process.env.EMAIL_USER ?? "";
  const emailPass =
    functions.config().email?.pass ?? process.env.EMAIL_PASS ?? "";

  return nodemailer.createTransport({
    service: "gmail",
    auth: { user: emailUser, pass: emailPass },
  });
}

const FROM_EMAIL = "startnexsolutions@gmail.com";
const ADMIN_EMAIL = "startnexsolutions@gmail.com";
const SITE_NAME = "StartNex Solutions";
const SITE_URL = "https://startnexsolutions.com";

// ─────────────────────────────────────────────
//  Email Templates
// ─────────────────────────────────────────────

function contactConfirmationHTML(name: string, service: string): string {
  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { font-family: 'Poppins', Arial, sans-serif; background: #f5f5f5; margin: 0; padding: 20px; }
    .container { max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 12px; overflow: hidden; }
    .header { background: linear-gradient(135deg, #1a1a2e, #16213e); padding: 30px; text-align: center; }
    .header h1 { color: #FFD700; margin: 0; font-size: 24px; }
    .body { padding: 30px; color: #333; line-height: 1.6; }
    .highlight { background: #fff8e1; border-left: 4px solid #FFD700; padding: 15px; border-radius: 4px; margin: 20px 0; }
    .footer { background: #f5f5f5; padding: 20px; text-align: center; font-size: 12px; color: #888; }
    .btn { display: inline-block; background: #FFD700; color: #1a1a2e; padding: 12px 24px; border-radius: 6px; text-decoration: none; font-weight: 600; margin-top: 15px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>✅ ${SITE_NAME}</h1>
    </div>
    <div class="body">
      <h2>Hi ${name},</h2>
      <p>Thank you for reaching out to us! We've received your enquiry about <strong>${service}</strong>.</p>
      <div class="highlight">
        <strong>⏱️ What happens next?</strong><br>
        Our team will review your request and get back to you within <strong>24 business hours</strong>.
      </div>
      <p>In the meantime, feel free to explore our work or call us directly:</p>
      <p>📞 <strong>+91 9168117217</strong></p>
      <a href="${SITE_URL}/portfolio.html" class="btn">View Our Portfolio →</a>
    </div>
    <div class="footer">
      © ${new Date().getFullYear()} ${SITE_NAME} | India's Leading Digital Marketing Agency
    </div>
  </div>
</body>
</html>`;
}

function adminContactNotificationHTML(data: {
  name: string;
  email: string;
  phone: string;
  service: string;
  message: string;
  budget?: string;
  contactId: string;
}): string {
  return `
<!DOCTYPE html>
<html>
<head>
  <style>
    body { font-family: Arial, sans-serif; background: #f5f5f5; padding: 20px; }
    .container { max-width: 600px; margin: 0 auto; background: #fff; border-radius: 8px; padding: 30px; }
    .badge { display: inline-block; background: #FFD700; color: #1a1a2e; padding: 4px 10px; border-radius: 12px; font-size: 12px; font-weight: bold; }
    table { width: 100%; border-collapse: collapse; margin-top: 20px; }
    td { padding: 10px; border-bottom: 1px solid #eee; }
    td:first-child { font-weight: bold; color: #555; width: 140px; }
    .message-box { background: #f9f9f9; padding: 15px; border-radius: 6px; margin-top: 10px; }
    .btn { display: inline-block; background: #1a1a2e; color: #FFD700; padding: 10px 20px; border-radius: 6px; text-decoration: none; margin-top: 20px; }
  </style>
</head>
<body>
  <div class="container">
    <h2>📬 New Contact <span class="badge">Action Required</span></h2>
    <table>
      <tr><td>Name</td><td>${data.name}</td></tr>
      <tr><td>Email</td><td><a href="mailto:${data.email}">${data.email}</a></td></tr>
      <tr><td>Phone</td><td><a href="tel:${data.phone}">${data.phone}</a></td></tr>
      <tr><td>Service</td><td>${data.service}</td></tr>
      <tr><td>Budget</td><td>${data.budget ?? "Not specified"}</td></tr>
      <tr><td>ID</td><td>${data.contactId}</td></tr>
    </table>
    <p><strong>Message:</strong></p>
    <div class="message-box">${data.message}</div>
  </div>
</body>
</html>`;
}

// ─────────────────────────────────────────────
//  Cloud Function: sendContactEmails
//  Triggered by a new contact document in Firestore
// ─────────────────────────────────────────────
export const sendContactEmails = functions
  .region(REGION)
  .runWith(runtimeOpts)
  .firestore.document("contacts/{contactId}")
  .onCreate(async (snap) => {
    const data = snap.data();
    const contactId = snap.id;

    try {
      const transporter = getTransporter();

      // 1. Send confirmation to the user
      await transporter.sendMail({
        from: `"${SITE_NAME}" <${FROM_EMAIL}>`,
        to: data.email,
        subject: `✅ We received your enquiry — ${SITE_NAME}`,
        html: contactConfirmationHTML(data.name, data.service),
      });

      // 2. Notify admin
      await transporter.sendMail({
        from: `"${SITE_NAME} Bot" <${FROM_EMAIL}>`,
        to: ADMIN_EMAIL,
        subject: `📬 New Lead: ${data.name} — ${data.service}`,
        html: adminContactNotificationHTML({ ...data, contactId } as {
          name: string;
          email: string;
          phone: string;
          service: string;
          message: string;
          budget?: string;
          contactId: string;
        }),
      });

      logger.info(`📧 Contact emails sent for ${contactId}`);
    } catch (error) {
      logger.error("❌ Failed to send contact emails:", error);
      // Don't rethrow — email failure shouldn't delete the Firestore record
    }
  });

// ─────────────────────────────────────────────
//  Cloud Function: sendWelcomeEmail
//  Triggered by a new user document in Firestore
// ─────────────────────────────────────────────
export const sendWelcomeEmail = functions
  .region(REGION)
  .runWith(runtimeOpts)
  .firestore.document("users/{userId}")
  .onCreate(async (snap) => {
    const user = snap.data();
    if (!user.email) return;

    try {
      const transporter = getTransporter();

      await transporter.sendMail({
        from: `"${SITE_NAME}" <${FROM_EMAIL}>`,
        to: user.email,
        subject: `Welcome to ${SITE_NAME}! 🎉`,
        html: `
          <div style="font-family:Arial,sans-serif;max-width:500px;margin:0 auto">
            <h2 style="color:#1a1a2e">Welcome, ${user.displayName}! 👋</h2>
            <p>Your account has been created successfully.</p>
            <p>We're excited to help your business grow digitally.</p>
            <a href="${SITE_URL}/#contact" 
               style="display:inline-block;background:#FFD700;color:#1a1a2e;padding:10px 20px;border-radius:6px;text-decoration:none;font-weight:bold">
              Get Free Consultation →
            </a>
            <p style="margin-top:20px;color:#888;font-size:12px">
              ${SITE_NAME} | +91 9168117217
            </p>
          </div>
        `,
      });

      logger.info(`📧 Welcome email sent to ${user.email}`);
    } catch (error) {
      logger.error("❌ Welcome email failed:", error);
    }
  });
