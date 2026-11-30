# Infinity Motion Studio — Product Roadmap

This roadmap is the source of truth for the intended product direction. It distinguishes the current local-first prototype from future capabilities. A roadmap item is not a claim that a feature is implemented.

## Product principles

1. One creative workspace across web, mobile, desktop and supported TV devices.
2. Projects belong to their creator and remain exportable.
3. No hidden paid generation: show provider, model, estimated cost and confirmation before billable work.
4. Keep provider secrets on a trusted server; never in browser storage, source control or client bundles.
5. Build reliable project storage, recovery, permissions and usage controls before enabling paid generation.
6. Label unavailable or planned capabilities honestly.

## Current verified foundation

- Static responsive web app hosted through GitHub Pages.
- Installable PWA foundation: manifest, install guidance and service-worker shell cache.
- Local browser project storage, storyboard/character planning and workspace JSON backup/restore.
- Timeline & Shot Planner with CSV/EDL planning exports and an early multitrack audio editor: independent dialogue/music/SFX clips, drag repositioning, edge resizing, decoded waveform previews, gain/fade controls, synchronized sequence preview and audio mix-sheet CSV export.
- Basic scene transition preview approximations (fade/wipe); not frame-accurate compositing or final rendering.
- Prompt planning and a multi-provider catalog concept; provider cards are planning-only until secure server adapters and real test jobs exist.
- Browser-local pose capture using MediaPipe, landmark JSON/BVH export, GLB/GLTF skeleton inspection, manual bone mapping and an experimental landmark-to-bone motion preview. This is not a production retargeter.
- Video Studio start/end frame reference previews with filename handoff; reference files are local-only and are not sent to providers.
- A backend codebase and tests exist, but no production backend is connected to the public site.
- No live account system, cloud project sync, provider generation, marketplace checkout, or native app-store packages are currently delivered.

## Phase 1 — Reliability and account/cloud foundation

### 1.1 Data model and migration
- Define versioned project, scene, shot, character, asset-reference and collaboration records.
- Add schema versioning and safe local-data migrations.
- Preserve existing local projects; never silently replace them during migration.
- Keep a portable export format so users can leave the service with their work.

### 1.2 Identity and security
- Choose a production identity provider and implement secure sign-in, sign-out, email verification, password recovery and session revocation.
- Enforce authorization on the server for every project and asset operation.
- Use least-privilege roles, secure cookies/session handling, CSRF protections where applicable, rate limits and audit events.
- Do not store passwords or provider API keys in the browser.
- Added a provider-neutral verified-token boundary, parameterized PostgreSQL identity lookup, and atomic create-or-return account provisioning for verified issuer/subject pairs. Unit tests cover malformed claims, repeat sign-in and account lookup/provisioning behavior.
- Added `docs/ACCOUNT_SECURITY_LIFECYCLE.md` covering provider-managed sessions, recovery, explicit account linking, deletion, export and owner-scoped authorization. These are implementation contracts, not a live login or session service.
- Add account deletion and data export workflows before public launch.

### 1.3 Cloud projects and sync
- Create durable project, revision and asset metadata storage. Schema scaffolds 004 and 005 now define project revisions, private asset metadata, ordered sync events, device cursors and idempotent mutation receipts.
- Upload large media directly to private object storage using short-lived signed URLs.
- Use optimistic concurrency with revision numbers and explicit conflict resolution.
- Autosave with visible save state, retry handling and recovery after interrupted connections.
- Keep offline edits in a local queue; sync only after authentication and connectivity return.
- Never silently overwrite a newer remote revision.
- Add backup, restore and retention policies and test disaster recovery.

### 1.4 Release gate
Do not call cloud sync complete until two devices can create/edit the same project, recover from a network interruption, detect conflicting edits, and restore a verified backup in automated and manual tests.

## Phase 2 — Production editing engine

- Multitrack video, audio, titles and image layers.
- Timeline trimming, splitting, snapping, transitions and keyframes.
- Proxy media and background waveform/thumbnail generation.
- Color correction and grading, scopes, compositing and effect stacks.
- Preview playback with documented codec and browser/device limits.
- Export/render queue with progress, cancellation, failure recovery and format presets.
- Project interchange and downloadable source package.

The current Timeline & Shot Planner is a planning tool with an experimental browser-local WebM preview renderer, not a professional nonlinear editor or final renderer. It does not provide a production MP4 export pipeline, frame-accurate compositing or full effect parity. This phase requires a separate media-engine design and performance testing.

## Phase 3 — AI provider integrations

- Provider adapter interface with capability discovery and provider-specific request validation.
- Initial provider integrations selected by reliability, licensing, regional availability and current documented APIs.
- Secure server-side credentials and per-user authorization.
- Quote/estimate before submission; explicit user confirmation for billable jobs.
- Idempotency, job status polling/webhooks, reconciliation for ambiguous submissions, result storage and deletion controls.
- Per-user budgets, rate limits, receipts and usage history.
- Clear labels for provider-generated assets and the model/provider used.

No provider is considered connected until a complete test job is submitted, tracked, retrieved and reconciled without exposing secrets or risking duplicate charges.

## Phase 4 — Characters, motion, voice and 3D

- Character identity bibles and reference asset management.
- Consistency workflows across scenes and supported providers.
- Motion capture ingestion, pose estimation and rig retargeting.
- Facial performance, lip sync and voice workflows with consent and rights checks.
- 3D scene/asset import, animation and preview.
- Provenance and permission tracking for likenesses, voices and uploaded material.

These are distinct technical systems. Current pose tracking and imported-character motion preview are experimental browser-local tools; they do not provide production retargeting, facial performance, lip sync, voice cloning or a complete 3D animation pipeline.

## Phase 5 — Collaboration and review

- Project invitations and role-based access.
- Comments anchored to scenes, shots and timeline timecodes.
- Review links with expiry and permission controls.
- Version history, restore and compare.
- Team activity and approval workflows.
- Conflict-safe simultaneous editing where supported.

## Phase 6 — Infinity Marketplace

- Creator-submitted templates, transitions, effects, sound packs, environments, character assets and production packs.
- Asset metadata, previews, compatibility/version declarations and licensing terms.
- Moderation, copyright/ownership declarations, reporting and takedown process.
- Creator storefronts, payouts, refunds and customer support policies.
- Secure checkout and transparent fees.
- No marketplace listing or payment flow until licensing, moderation, payments and support operations are ready.

## Phase 7 — Distribution and device apps

- Responsive browser experience remains the universal entry point.
- Improve PWA installation and offline behavior across supported browsers.
- Package dedicated Windows/macOS and iOS/iPadOS/Android apps only when platform-specific value justifies them.
- Build TV-specific interfaces for remote-control navigation and playback; do not assume a desktop editor is usable on a television.
- Meet each store's review, privacy, accessibility and account-deletion requirements.
- Publish platform support matrices based on actual device testing.

## Phase 8 — Business, safety and public launch

- Free and paid tiers with clear limits and cancellation.
- Payment processing, invoices, taxes and refunds.
- Cost controls and spending alerts before paid AI jobs.
- Privacy policy, terms, retention and deletion controls.
- Accessibility, localization, security review and incident response.
- Load, backup-restore, mobile, desktop and TV testing.
- Beta program, feedback triage, support and release rollback.

## Immediate build order

1. Audit and stabilize the existing PWA and local data/backup behavior.
2. Finalize the versioned project data model and migration tests.
3. Build and test the secure account/cloud backend in a non-production environment.
4. Add conflict-safe sync and multi-device acceptance tests.
5. Only then enable production cloud accounts and provider jobs.
6. Proceed through editing, collaboration, Marketplace and native app packaging as separate release gates.

## Explicit non-goals for the current prototype

- Do not claim the app is already in the Apple App Store, Google Play, Microsoft Store or TV app stores.
- Do not claim projects sync across devices until cloud sync is deployed and tested.
- Do not enable billable AI calls until user authorization, pricing confirmation, idempotency, budgets and reconciliation are in place.
- Do not present prompt builders or shot-planning exports as full video editing/rendering.
