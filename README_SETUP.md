# Eklavya Public School, Junagadh — Balmela 74-Stall QR Feedback System

This package contains **two separate sites** built with HTML, CSS, and JavaScript:

1. **`review.html` (Visitor Review Site)**
   - Shows **only** the visitor feedback form (zero admin access or data exposure).
   - Displays the **Eklavya Public School, Junagadh** logo in the top corner and the **16:9 Balmela Banner**.
   - Reads `?stall=1` through `?stall=74` from the QR code URL.
   - Syncs questions & stall names from Firebase Realtime Database and saves visitor reviews with an automatic offline retry queue so no feedback is lost even if Wi-Fi drops.

2. **`admin.html` (Admin Dashboard)**
   - **Local Login** (`eklf@bm.com` / `Eklf2026`) — intentionally **not** connected to Firebase Auth.
   - **74 Stall QR Generator**: Generates unique QR codes for all 74 stalls, with individual PNG downloads and a **Print All 74 QR Posters** mode.
   - **Custom Review Question Builder**: Add, edit, reorder, or delete questions; syncs live to Firebase.
   - **Excel (`.xlsx`) Export Suite**:
     - Export **any single stall** as its own `.xlsx` file.
     - Export **all 74 stalls as 74 separate `.xlsx` files** in one `.zip` archive.
     - Export **all 74 stalls combined in one Master `.xlsx` file** (Summary + All Reviews sheets).

## Quick Setup
1. Upload the entire folder to **Firebase Hosting**, **Netlify**, **Vercel**, or **GitHub Pages** (HTTPS required).
2. In **Firebase Console → Realtime Database → Rules**, paste the contents of `firebase-rules.json`.
3. Open `admin.html`, log in with `eklf@bm.com` / `Eklf2026`, go to **Firebase Sync**, paste your Realtime Database URL (e.g. `https://your-project-default-rtdb.firebaseio.com`), and click **Save & Sync**.
4. In the **74 QR Codes** tab, verify your live `review.html` URL (e.g., `https://yoursite.com/review.html?fb=YOUR_DB_URL`), then print all 74 QR posters!
