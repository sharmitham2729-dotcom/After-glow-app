# Afterglow — Android-first vintage camera MVP

Real Expo/React Native source, an Android Kotlin export module, and Supabase SQL. Complete files are provided; no patch fragments need to be assembled. Start with this folder as the project root.

## What is implemented

- Email/password signup, confirmation-aware login, secure persisted sessions, separate identities, and local sign-out.
- One shared gallery per account, with exactly two available membership slots. A gallery starts with its creator; a second person joins using a random 128-bit, one-use invitation valid for seven days. Generating a new invitation invalidates the old one. A third member and multiple gallery memberships are rejected by database constraints and RPCs.
- **My Photos:** the signed-in person's captures, including their shared ones. **Our Memories:** only captures explicitly marked shared, from both linked people. New captures default to private.
- Camera capture, front/back camera, microphone permission, 720p recording capped at 30 seconds/48 MB, video playback.
- Android photo/video exports: 16 named vintage looks with adjustable strength and photo thumbnail previews; original/square/3:4 center crop; caption in Serif/Script/Typewriter/Sans, size/color/position and optional background; fixed-position stickers; photo-only Polaroid border colors and a caption in the lower paper margin; video start/end trimming. Edits are baked into JPEG/MP4, not just stored as metadata. Preview renders the actual export. Photos are downsampled to control memory use; video output is 720 pixels high, H.264/AAC.
- Save edited or original captures into the app's persistent documents directory and upload queue. Export edited media or downloaded cloud media into Android's photo gallery with permission.
- Private Supabase Storage, RLS, authenticated signed URLs, member-only shared reads, and owner-only private reads. Pending uploads are hidden from the partner until completion.
- Queue survives restart and is partitioned by account. Stable media IDs, storage upsert only while pending, and completion checks make retries idempotent. Retry on reconnection, foreground, manual retry and a 15-second foreground timer, with exponential backoff capped at five minutes. Uploads stream from the native file system rather than loading videos into JS memory.
- Old rose, misty rose and ivory camera/editor/gallery UI, a framed viewfinder and serif headings.

## Rose update 0.2.0 — 29 October 2026

Existing installations: install the new APK over the old app using the same signing identity; do not uninstall if you want to keep local captures and queued uploads.

Run **only** `supabase/migrations/002_memory_journal.sql` in your existing Supabase project's SQL editor. Do not rerun 001. The additive update stores date, manually entered location, special day and a story (up to 1000 characters) separately from the photo. Existing photos remain valid with no journal. Both linked members may read a shared journal; only its author can change it. No location permission or automatic GPS collection.

Journal entries are available during saving and under the opened memory. Offline edits stay in the account's queue and sync with retries. Photo filter previews update automatically after a brief debounce. Videos require explicit Preview edits. Camera live view is unfiltered; choose looks after capture. Saved image captions are baked into the export; Edit a copy creates another file rather than removing text from an already flattened photo. System Android fonts provide the four caption families. Polaroid export is photo-only; journal data does not appear in device-gallery image exports.

The reference boards describe the visual direction. This build uses simple section tabs, strength/size steps, fixed crop ratios and caption positions, rather than draggable text or continuous sliders. Film looks are approximations and differ somewhat between photo and video processing; Dream Bloom is a soft low-contrast grade, not an optical bloom simulation. No iOS native editing exporter yet.

## First run

Install Node 20.19+ (Node 22 LTS is suitable), pnpm, Android Studio, JDK 17 and an Android SDK. Use a physical Android phone for camera testing. This app requires a custom development build: **Expo Go cannot load the Kotlin editing module.**

```powershell
pnpm install
Copy-Item .env.example .env
# Fill the two EXPO_PUBLIC_ values in .env.
pnpm android
```

`pnpm android` generates the Android project using Expo prebuild, compiles it and installs on a connected phone/emulator. For subsequent development sessions use `pnpm start`. Set JAVA_HOME and ANDROID_HOME if Android Studio has not configured your shell. Grant camera, microphone and save permissions when asked.

For an installable internal APK through EAS, configure your own Expo account/project, then use `pnpm dlx eas-cli build --platform android --profile preview`. No signing credentials or Expo account are bundled.

### Supabase setup

1. Create a fresh Supabase project.
2. Run the complete `supabase/migrations/001_afterglow.sql` file in its SQL editor. It creates the tables, RPCs, private `memories` bucket, permissions and policies. The migration is intended to run once, not repeatedly over an existing schema.
3. Enable Email authentication. Keep email confirmation enabled; the user confirms in email and then signs in manually. Set your Auth Site URL to a valid confirmation destination. Password reset and deep-link session handling are not part of this MVP.
4. Copy the project URL and public/publishable (or legacy anon) key into `.env`. **Never use the service-role/secret key in the app.** Restart Metro after changing environment values.
5. Sign up person A. In Together, create a gallery, generate an invitation and copy it. Person B creates a separate account and joins with that code **before creating their own gallery**.
6. Capture a private photo and a shared photo. Verify private appears only for A and shared appears for both. Repeat with video.

Cloud use depends on your Supabase plan, bucket limits, storage capacity and egress. The app and bucket enforce 50 MB per file. Video uploads restart the whole file after a failed attempt; resumable TUS is a future improvement.

## Verification

```powershell
pnpm typecheck
pnpm test
pnpm exec expo export --platform android --output-dir dist
```

See `VALIDATION.md` for the checks actually completed in the authoring environment. `supabase/tests/privacy.sql` is a transaction-based security test for your configured database; it inserts temporary test identities and rolls everything back. Run it on a development Supabase project after migration. It checks private/shared reads, Storage reads, owner spoofing, membership permissions and rejection of a third user. Concurrent invitation acceptance still needs a two-client integration test.

## Native and two-device acceptance checklist

- Install the development APK; check permission denial/retry, front/back orientation and recording with sound.
- Render and save every filter on photo and video, all crop modes, long caption, background toggle and each sticker. Check orientation and resulting files in another player.
- Trim a recorded video using valid start/end values; check audio/video start and duration. Test invalid ranges and low-storage conditions.
- Use A/B/C accounts on separate app installs. B sees only ready shared media; C sees nothing and cannot join the full gallery. Try both clients accepting one invitation concurrently.
- Queue captures offline, close/relaunch, reconnect and verify one remote row/object per capture. Interrupt an upload before and after the object is written; retry must recover.
- Sign out with a queue, sign in to a different account, verify no previous gallery/local files are shown; return to the original account and verify its queue remains.

## Deliberate MVP boundaries

- Sync retries run while the app is open; there is no WorkManager job or guarantee of uploads after Android terminates the app. Local queued captures survive termination and retry on reopening.
- The cloud gallery loads the latest 200 accessible memories. Pagination, persistent offline download of the partner's gallery, thumbnails for videos and deletion/retention controls are not yet implemented. Your own saved captures remain locally available. There is no local cleanup UI yet, so storage usage grows.
- Local capture files use Android app-private storage. The queue metadata uses AsyncStorage; it is not a separate encrypted vault. Signing out hides account-partitioned content but does not erase its files. Uninstalling the app removes unsynced captures.
- Crop is centered and overlays have fixed positions. No freeform crop gestures, draggable layers, live filtered camera preview, undo stack or import picker yet. Photo/video faded filters are approximate equivalents, not color-calibrated film emulation. Captions wrap up to four lines.
- Preview exports live in cache. Capture is not durable until saved into the app queue. Editor state is not recovered after process termination.
- A shared gallery may temporarily have one member while awaiting invitation. Memberships cannot be changed/unlinked in the MVP. This prevents accidental migration of existing shared memories; recovery/partner replacement needs a designed backend flow.
- Supabase encryption at rest and RLS provide access control; this is not end-to-end encryption. Short-lived signed URLs are bearer links valid for five minutes. Do not forward them.
- Authentication/backend, queue, screens and edit contracts are portable to iOS. The native exporter is Android-only; iOS needs a matching AVFoundation/Core Image module, permissions and device validation. It currently reports an explicit unsupported-editor message on iOS rather than silently discarding edits.

## Project map

`App.tsx` — auth, navigation, pairing, gallery and signed media viewer. `src/Camera.tsx` — capture. `src/Editor.tsx` — editor/export/save flow. `src/queue.ts` — persistent local files, queue and sync. `src/backend.ts` — Supabase/session storage. `modules/afterglow-media` — native editor API and Kotlin implementation. `supabase` — backend migration and privacy tests.

API references used: [Expo SDK 55 Camera](https://docs.expo.dev/versions/v55.0.0/sdk/camera/), [Android Media3 transformations](https://developer.android.com/media/media3/transformer/transformations), [Supabase upload guidance](https://supabase.com/docs/guides/storage/uploads/standard-uploads).