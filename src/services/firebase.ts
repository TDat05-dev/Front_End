import { initializeApp, type FirebaseApp } from 'firebase/app'
import { getDatabase, type Database } from 'firebase/database'

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
}

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.databaseURL,
)

let app: FirebaseApp | null = null
let database: Database | null = null

export function getFirebaseDatabase(): Database {
  if (!isFirebaseConfigured) {
    throw new Error('Chưa cấu hình Firebase. Kiểm tra các biến VITE_FIREBASE_* trong file .env')
  }
  if (!database) {
    app = app ?? initializeApp(firebaseConfig)
    database = getDatabase(app)
  }
  return database
}
