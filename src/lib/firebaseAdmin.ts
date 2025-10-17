import * as admin from "firebase-admin";

if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.applicationDefault(),
    // Or use service account JSON if you have it:
    // credential: admin.credential.cert(require('@/serviceAccountKey.json'))
  });
}

export const adminAuth = admin.auth();
