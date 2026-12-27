import type { FirebaseOptions } from 'firebase/app'

/**
 * Paste the values from Firebase console -> Project settings -> Your apps -> Web app in place of null.
 * They are public by design: firebase/database.rules.json protects the data. Never put a service account key here.
 */
export const firebaseConfig: FirebaseOptions | null = {
  apiKey: "AIzaSyDkI0pF6R8D8OOVgpR2lw4u3w553W948FY",
  authDomain: "tune-in-ce375.firebaseapp.com",
  databaseURL: "https://tune-in-ce375-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "tune-in-ce375",
  storageBucket: "tune-in-ce375.firebasestorage.app",
  messagingSenderId: "485683056408",
  appId: "1:485683056408:web:1eb1f7af693823e371586d"
}
