# ClinicFlow Mobile V1

This branch adds the PWA shell and Capacitor project configuration while leaving the production `main` branch unchanged.

## PWA test
Deploy this branch to a preview URL (HTTPS required), open it on Android Chrome, then use **Install app** / **Add to Home screen**. On iOS Safari, use **Share → Add to Home Screen**.

The service worker caches only the app shell and icon/manifest files. It does **not** cache Supabase requests, patient records, API responses, or auth tokens. When offline, the shell may launch but live data features require connectivity. This is deliberately conservative for patient privacy.

## Capacitor native builds
Requires Node.js/npm and Android Studio for Android; macOS + Xcode for iOS.

```sh
npm install
npx cap add android
# On a Mac:
npx cap add ios
npm run sync
npm run open:android
npm run open:ios
```

Capacitor loads the local web assets. Keep `webDir` aligned with the static root; do not include secrets in this repository. Native push notifications, offline data storage, and native photo/document workflows are follow-up features requiring secure implementation and platform testing.

## Safe release flow
Review this branch and deploy a Cloudflare Pages preview first. Merge to `main` only after role-based, mobile, PWA and auth checks. Production remains on `main`.
