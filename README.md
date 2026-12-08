# NearKart Rider

NearKart Rider is the delivery-partner app for NearKart. It uses the same Supabase Auth project and delivery database as the main NearKart Buyer/Seller app.

## Live features

- Email + password rider sign-up and sign-in using Supabase Auth.
- Rider account role is checked against the server-side `profiles.role`; Buyer/Seller accounts cannot use the Rider app as a shortcut.
- Rider profile, unique Rider ID, vehicle details, seller approval status, buyer rating and completed delivery count.
- Nearby active shops with distance when the rider shares device location.
- Rider request to join a shop; seller approval is required before the rider can go online.
- Online / Offline status stored in Supabase.
- Assigned deliveries only: pickup shop, buyer delivery address and contact details are returned only for the rider assigned to that order.
- Pickup confirmation and buyer delivery OTP verification on the server.
- Five incorrect OTP attempts maximum; successful verification marks the order delivered.
- In-app refresh checks for new assignments every 20 seconds while the app is open.
- OTP-verified delivery history with per-order earnings.
- 100% of the buyer-paid delivery charge is credited to the assigned rider; NearKart commission is ₹0.
- Today, this-week, this-month and lifetime earnings summaries.

## Security and privacy

- The app contains only the Supabase publishable key. No service-role or secret key is included in the client.
- Rider data and delivery actions are accessed through authenticated RPCs with server-side user/role/assignment checks.
- Rider profile tables and OTP secrets are not directly exposed to the client.
- The buyer shares the delivery OTP only after receiving the parcel.
- Location is requested only when the rider taps Update. The app stores the coordinates to calculate approximate shop distance.

## Not yet connected

- Native push notifications (the current app refreshes assignments in-app while open).
- Bank payout and settlement workflow (earnings are recorded in the in-app ledger; bank transfers are not yet connected).
- Document/KYC upload and admin verification workflow.
- Background location tracking and in-app turn-by-turn maps.
- In-app support ticket submission.

## Android build

The Android wrapper uses Capacitor with app ID `com.nearkart.rider` and display name **NearKart Rider**.

The GitHub Actions workflow builds a debug APK on source changes to `main` or by manual workflow dispatch. After a successful run, open **Actions → Build NearKart Rider APK → Artifacts** and download `NearKart-Rider-debug-apk`. This is a testing APK, not a signed Play Store release.

## Run locally

Open `index.html` in a local web server (not a `file://` URL), or use the repository's GitHub Pages/static hosting setup. Supabase Auth and database access require internet connectivity.
