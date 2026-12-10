// 1. Import the necessary functions from Firebase
import { initializeApp, getApps, getApp } from "firebase/app";
import { initializeAppCheck, getToken, ReCaptchaEnterpriseProvider } from "firebase/app-check";
import { getFirestore } from "firebase/firestore";
import { getAuth, GoogleAuthProvider } from "firebase/auth";

// 2. Your Firebase configuration (pulls from .env.local)
const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID
};

// 3. Initialize Firebase safely (prevents duplicate apps in Next.js)
const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();

// Firebase App Check (reCAPTCHA Enterprise) proves requests come from this site, not a script.
// Firestore and Auth attach its token by themselves; our own API calls add appCheckHeaders().
// It must start before Firestore and Auth are used, and only in the browser.
// Development: the SDK prints a debug token in the browser console; register it under
// App Check > Apps > Manage debug tokens (or put a registered one in NEXT_PUBLIC_APPCHECK_DEBUG_TOKEN).
const appCheckSiteKey = process.env.NEXT_PUBLIC_RECAPTCHA_ENTERPRISE_SITE_KEY;
let appCheck = null;
if (typeof window !== "undefined" && appCheckSiteKey) {
  if (process.env.NODE_ENV === "development") {
    self.FIREBASE_APPCHECK_DEBUG_TOKEN = process.env.NEXT_PUBLIC_APPCHECK_DEBUG_TOKEN || true;
  }
  try {
    appCheck = initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(appCheckSiteKey), isTokenAutoRefreshEnabled: true });
  } catch (error) {
    // Hot reload runs this module again; the first instance keeps working.
    console.warn("App Check was not started:", error.message);
  }
}

// The header our public API routes check. Empty when App Check is off or no token is available
// (the server decides whether that is allowed: see lib/app-check-server.js).
export async function appCheckHeaders() {
  if (!appCheck) return {};
  try {
    const { token } = await getToken(appCheck);
    return { "X-Firebase-AppCheck": token };
  } catch {
    return {};
  }
}

// 4. Export the tools so other files (like login/page.js) can use them
export const db = getFirestore(app);
export const auth = getAuth(app);

// THE PERMANENT FIX: Initialize and export the Google Provider
export const googleProvider = new GoogleAuthProvider();

