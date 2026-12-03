# Validation — 29 October 2026

## Rose update 0.2.0

- Strict TypeScript: passed.
- Eight queue tests passed. Includes the existing six checks plus offline journal editing/restart recovery and editing a journal during an active photo upload. The photo is not re-uploaded when its journal changes.
- New native effects, photo Polaroid output, caption fonts and automatic previews need the new Android APK and physical-device checks.
- Supabase credentials remain configured. 001 was run successfully by the user; 002 has been prepared but NOT applied by the agent because the dashboard browser connection was unavailable. Journal uploads/updates need 002.
- Supabase privacy test includes journal-owner checks; NOT run against the live project here.
- Previous 0.1.0 cloud build 6988df80-74ad-4c8c-8df4-df88133d58f0 succeeded and the user installed it. This does not validate the new 0.2.0 native changes.
- New cloud build: 7d1a1931-9368-4bd0-9f4c-9420ddecb4ad. Submitted; compilation status must be checked.

## Phone acceptance checks

Install over the existing app. Test all 16 photo looks and thumbnails, strength steps, every font/color/background/position, long captions in Polaroid margins, all border colors, crop/stickers, gallery export and 30-second video/trim. Test journal creation offline, restarting, reconnection, editing old cloud photos, partner read/owner-only edit, and signing out while upload is active. Automated adapter tests do not prove actual Android rendering or database security.