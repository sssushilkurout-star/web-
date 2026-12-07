# NearKart Rider

Responsive, mobile-first rider portal frontend for the NearKart delivery partner workflow.

## Current status
This is a **static frontend preview**. It is not connected to Supabase or another backend yet.

### Screens included
- Rider overview and Online / Offline UI
- Nearby shops and delivery request UI
- Seller-approval locked delivery details
- Post-approval pickup and buyer address sections
- Delivery earning and demo QR placeholder
- Seller-approved Khata visibility state
- Pickup confirmation and buyer OTP entry UI
- Earnings/history, rider profile, help and support

### Privacy flow
Before seller approval, the rider sees only shop name, approximate distance and request availability. Product names, item count, buyer details and order price are hidden. After the seller approves and assigns a rider, the assigned rider can see permitted pickup/drop-off and payment instructions.

## Preview notes
All shop cards, amounts, addresses, QR artwork, Khata state and OTP interactions are demonstration data. The OTP `123456` is only a local UI demonstration and is **not secure verification**. Do not use this preview for real deliveries or payments.

To preview the seller-approved screen, open the browser console and run:
```js
demoSellerApproval()
```

## Required backend integration before production
1. Rider authentication, registration and identity/document verification.
2. Secure rider availability and permission-scoped location updates.
3. Nearby-shop/order opportunity feed that returns no product/order-value/buyer data before assignment.
4. Seller-controlled rider approval/assignment and server-side authorization.
5. Assigned-order detail endpoint for pickup/drop-off and delivery earnings.
6. Seller-authorized QR/UPI and Khata payment instructions; never fabricate payment QR data.
7. Server-generated, expiring, one-time buyer delivery OTP; rider submits OTP for server verification. Only successful verification can mark an order delivered.
8. Push/realtime notifications, maps/navigation, earnings ledger, trip history and support ticket handling.

## Run
Open `index.html` locally or deploy this static repository using GitHub Pages or another static host.


## Android APK build

The Android wrapper uses Capacitor with app ID `com.nearkart.rider` and display name **NearKart Rider**. The GitHub Actions workflow builds a debug APK whenever the Android app source or build configuration changes on `main`, or when manually dispatched.

After a successful run, open **Actions → Build NearKart Rider APK → Artifacts** and download `NearKart-Rider-debug-apk`. This is a debug/testing APK, not a signed Play Store release.

The build packages the current static preview. Demo OTP, sample shops, earnings, and payment information remain demonstration-only. Real rider authentication, order assignment, OTP verification, push notifications and payments require backend integration before production use. No Supabase connection is configured in this build.
