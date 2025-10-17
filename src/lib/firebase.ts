// src/lib/firebase.ts
import { initializeApp, getApps, FirebaseApp } from "firebase/app";
import { getAuth } from "firebase/auth";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: "clothing-2828a.firebaseapp.com",
  projectId: "clothing-2828a",
  storageBucket: "clothing-2828a.appspot.com",
  messagingSenderId: "144241196681",
  appId: "1:144241196681:web:fad7e6a0d3aa8195f09058",
  measurementId: "G-Q8KR0YRQ5F",
};

let app: FirebaseApp;
if (!getApps().length) {
  app = initializeApp(firebaseConfig);
} else {
  app = getApps()[0];
}

export const auth = getAuth(app);
