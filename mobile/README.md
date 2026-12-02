# ClinicFlow Mobile V1 + Notifications

This branch keeps production `main` unchanged. Android builds use Capacitor and the app bundle mirrors the web app.

## PWA / browser
- Open the HTTPS preview in Chrome and use Install app / Add to Home Screen.
- Safari on iPhone: Share → Add to Home Screen.
- The service worker caches only the shell, manifest and icons; it never caches patient data or Supabase API responses.
- Browser notification reminders run only while the page is open. The service worker is ready to display an incoming Web Push event, but browser push subscriptions and VAPID delivery are not configured yet.

## Android APK
- Bundle id: `com.shamsoft.clinicflow`
- Debug APK is produced by GitHub Actions on `mobile-v1`.
- Remote FCM requires Firebase configuration. Create a Firebase project, add an Android app with package `com.shamsoft.clinicflow`, download `google-services.json`, then add it to GitHub repository Secrets as `GOOGLE_SERVICES_JSON` (paste the file contents). The build workflow injects it into `android/app/` without committing the file.
- Native permission is requested from the notification bell. Android local reminders use the Capacitor Local Notifications plugin; remote pushes use FCM.

## Supabase push backend
An additive `push_devices` table is installed in the production Supabase project with RLS: users can manage their own device tokens; clinic Admin/Master can view clinic device registrations.

The `clinicflow-push` Edge Function is deployed. To enable actual remote sending, in Supabase Dashboard → Edge Functions → Secrets add:
- `FIREBASE_SERVICE_ACCOUNT`: the Firebase service-account JSON for the Firebase project with Firebase Cloud Messaging permissions.
- `PUSH_CRON_SECRET`: a long random secret used by the scheduled dispatch endpoint.

Configure an Edge Function schedule (every minute) to POST to:
`https://avntbebxjuvrrwtojxtr.supabase.co/functions/v1/clinicflow-push`
with headers `Authorization: Bearer <server-side Supabase key>`, `Content-Type: application/json`, and `x-push-cron: <same PUSH_CRON_SECRET>`, body `{"action":"dispatch"}`. Keep the key and cron secret server-side; never place them in the app or repository.

The notification page is Admin/Master-only. Templates include booking, appointment reminders, check-in, waiting, completed, follow-up, recall, no-show, daily summary and custom messages. Scheduled notifications support a date/time and app/HTTPS link. Automatic appointment reminders are queued for 60 minutes before a visit; follow-up reminders are queued using each department's follow-up interval. The dispatch endpoint sends them to selected clinic roles.


### Enable scheduled server dispatch

In Supabase Dashboard, enable the `pg_cron`, `pg_net`, and Vault extensions. Store these in Vault (do not paste into the app/repository): the Supabase project URL, your server-side secret/service-role key, and the same random value used for `PUSH_CRON_SECRET`. Add `PUSH_CRON_SECRET` under Edge Function Secrets. Then schedule `clinicflow-push` to run every minute with POST body `{"action":"dispatch"}`, headers `Content-Type: application/json`, `apikey: <server-side key>`, `Authorization: Bearer <server-side key>`, and `x-push-cron: <cron secret>`. Supabase Cron/Vault keeps the headers server-side. See [Supabase Cron docs](https://supabase.com/docs/guides/functions/schedule-functions).

## iOS
iOS needs a macOS/Xcode build, Firebase `GoogleService-Info.plist`, APNs setup, and Push Notifications capability. This repository does not yet produce an iOS archive.

## Privacy and testing
Notification defaults avoid patient names in lock-screen content. Admins can edit templates if they choose. Test with a dedicated QA clinic and synthetic patients before production release. Do not cache patient data offline.


## Cloudflare Pages web build
The production Pages project builds the `www/` output with `npm install && npm run prepare:web`. This publishes the bundled `native-push.js` bridge alongside the web app so the remote Capacitor shell can access native notification plugins. Firebase FCM still requires the repository `GOOGLE_SERVICES_JSON` build secret and the Supabase `FIREBASE_SERVICE_ACCOUNT` Edge Function secret.
