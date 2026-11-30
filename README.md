# Infinity Motion Studio

A fresh, responsive creative-production workspace for planning films, animations, characters, scenes, motion references and sound.

## Current foundation
- Complete `.imsbackup` packages now combine production data with IndexedDB media blobs in one transferable file (up to 1 GB total; 250 MB per media file). Restore can replace or merge projects and media; older JSON project-only backups remain importable. Browser-local storage is not cloud sync, so retain separate backup copies.
- Imported image, video and audio files are persisted locally in IndexedDB and restored when the studio reopens. Each file is limited to 250 MB; users can download or remove individual assets. Media remains device/browser-local and is not included in JSON workspace backups or cloud-synced.
- Experimental WebM preview export offers 480p, 720p, and 1080p output at 24 fps, with Standard/High/Maximum video bitrate presets and visible render progress. Browser/device encoder support and performance vary; this remains WebM preview export, not MP4 mastering.
- Timeline undo/redo history persists across page reloads on the same browser/device, with up to 12 saved steps and a bounded storage budget. This is local recovery, not cloud backup or cross-device sync.
- Timeline track controls support renaming, audio mute/solo, visual-track hide, and track locking. These settings are saved with each production and affect sequence preview playback/visibility.
- Timeline undo/redo history for edits made through the timeline workspace, with up to 60 prior saved states per page session. Project edits autosave locally; undo/redo history resets when the page reloads.
- Per-production readiness checklist with eight persistent milestones covering creative brief, storyboard, cast continuity, visual assets, motion, sound, rights and delivery planning. Progress is saved with the production in this browser; it is a planning aid, not a certification or export validation.


- Responsive studio shell with desktop sidebar and compact mobile navigation.
- Production creation and local project storage.
- Creative brief builder.
- Storyboard scene breakdown with reorder and text export.
- Character roster linked to productions.
- Local camera recording for motion-reference clips (browser permission required).
- Experimental browser-local pose tracking with a live 33-landmark skeleton overlay and timestamped JSON landmark export. The first use downloads MediaPipe code and its pose model; camera frames are processed in the browser and are not uploaded. This is landmark data, not a rigged animation or motion-retargeting system.
- Experimental BVH motion export from captured pose landmarks, using an approximate 17-joint skeleton for import into compatible 3D animation tools. Joint rotations are image-space estimates and will usually need retargeting, orientation correction and cleanup.
- Character retargeting profile export with Generic, Mixamo-style, Unreal Manny-style and Blender Rigify-style bone-name presets, target height, forward-axis and left/right mirroring settings. This exports a setup/mapping guide; it does not bind a model or perform automatic retargeting.
- Local microphone recording with playback and download (browser permission required).
- Session-only image, video and audio previews in the media library.
- JSON workspace backup export.

## Storage and privacy

Production details are saved in the browser's local storage on the current device. Imported media previews use temporary browser object URLs and are not uploaded to a server. Voice and camera recordings are downloaded to the device; they are not cloud-synced.

Clearing browser data can remove locally saved productions. Export a workspace backup from Settings to keep a copy.

## Not connected yet

This is the new functional foundation, not a finished AI movie-generation platform. The following require separate integrations and are not claimed as working features:

- AI image generation and image editing.
- AI video generation and image-to-video.
- AI voice generation, voice cloning or automated character acting.
- Automatic rig creation and reliable character-specific motion retargeting. Experimental pose landmark extraction and approximate BVH export are available, but a true rig-aware retargeting system is not built.
- Character sculpting, rig creation and 3D animation.
- Timeline editing, compositing and final film rendering/export.

## Run

The app is static HTML, CSS and vanilla JavaScript. It can be hosted on GitHub Pages. Camera and microphone capture require a secure context (HTTPS or localhost) and browser permissions.


## Multi-provider Generator Hub foundation

- Provider catalog and image/video capability filters for Kling AI, Runway, Luma, MiniMax, FLUX, Ideogram, Recraft and Pika.
- Save a preferred provider locally in this browser.
- Provider cards are explicitly marked as planned integrations; selecting a preference does not connect an account or run a generation.
- Live provider connections require secure server-side API handling, account authorization where supported, provider-specific schemas, cost display and verified end-to-end tests.


## Character identity bible

- Character profiles now support appearance, wardrobe/signature details, voice delivery, movement mannerisms and continuity rules.
- Build and export a reusable character identity sheet for use across image/video providers.
- The identity sheet is a text reference; it does not itself generate a character or guarantee cross-model identity consistency.


## Character-to-generator continuity handoff

- Image Studio and Video Studio can select a saved character from the active production.
- Building a direction embeds that character's identity sheet into the generated prompt text, including appearance, wardrobe, voice, movement and continuity rules.
- Changing production refreshes the available character list. No live provider call or paid generation is triggered.


## Engine selection and cost disclosure

- Image Studio and Video Studio now let the creator specify a preferred provider for each prompt.
- The Generator Hub's saved preferred provider is copied into the studio selectors when the page loads and when a provider is selected in the hub.
- Prompt output records the selected engine for workflow handoff.
- The interface clearly states that prompt planning is free and no generation credits are used. Live provider pricing cannot be estimated until an actual provider/model integration is selected and its current pricing is retrieved.


## Secure backend connection setup

GitHub Pages cannot securely hold provider API keys or run server-side provider calls. The Settings screen now accepts a backend endpoint URL and can test its health response. Only the endpoint URL is stored in this browser; no provider secrets are stored here.

### Health contract

A deployed backend must expose GET /health over HTTPS and return JSON matching:

    {
      "ok": true,
      "service": "infinity-motion-api",
      "version": "1.0.0",
      "providers": [],
      "generationEnabled": false
    }

A successful health test confirms reachability and the expected service identity only. It does not mean a provider is connected or generation is enabled. Provider credentials must be stored as server-side environment secrets. Do not commit keys to GitHub or paste them into the website.

No backend has been deployed or connected by this change. No provider calls or paid jobs are made by the connection test.

## Product roadmap

See [ROADMAP.md](./ROADMAP.md) for the staged plan, current capability boundaries, security requirements and release gates for cloud sync, editing, AI integrations, collaboration, the Marketplace and device apps. Roadmap items are planned work, not claims of delivered functionality.


## Timeline editor foundation (session-based media)

- Import image, video and audio files in Media Library, then assign visual media to scenes and independent audio files to dialogue, music or sound-effects lanes.
- Audio clips have independent timeline start, duration, source IN, gain, fade IN and fade OUT controls. Clips can be duplicated or removed. Clips can also be dragged to reposition and edge-dragged to change duration; imported audio displays a decoded waveform preview when the browser supports Web Audio decoding.
- Sequence preview synchronizes independent audio clips against the scene sequence, supports overlapping audio, seek/pause/resume, and applies clip fade envelopes during playback.
- The picture sequence strip shows imported image thumbnails and video placeholders. Scene clips can be reordered by drag-and-drop or with Alt + Left/Right keyboard shortcuts; this reorders the storyboard sequence rather than creating independent overlapping video layers. Touch-friendly up/down controls are also available on each scene clip, including on phones and tablets.
- Assigned still images and video clips can be previewed using Fit entire frame, Fill frame (crop), or Stretch to frame. The selected framing is saved with the scene and used in the sequence preview.
- Scene transition selections now preview Cut, Dissolve (new-scene opacity reveal), Fade to black, Fade from black, Wipe, Dip to white and Iris reveal. These are timed browser-preview effects; they do not preserve/composite outgoing source frames like a professional NLE and are not included in a final rendered export.
- Export the audio lane plan as an audio mix-sheet CSV for handoff to a dedicated audio workstation. Shot-list CSV and picture EDL remain available.
- Media files remain session-local browser assets. Project metadata can retain clip references, but uploaded media binaries are not included in workspace backups or uploaded to a server. Re-import media after a page reload to preview it again.
- Audio clips support pointer dragging, edge resizing, keyboard movement/resizing (Left/Right; Shift + arrows; Alt for fine adjustment), and decoded waveform previews where Web Audio is available. These are early editing controls, not a frame-accurate professional NLE engine.
- A Titles & Graphics lane supports timed text overlays and captions with editable text, timeline start, duration, font size, color, weight, vertical position and fade-in/fade-out. These appear in the browser sequence preview; they are not yet included in a rendered video export.
- Two independent video overlay lanes (Video Layer 1 and Video Layer 2) have their own clip lists, media selection, timeline start, duration, source IN, opacity, fade-in/fade-out and framing controls. Video overlays also support Normal, Screen, Multiply, Overlay, Lighten, Darken and Difference blend modes, plus per-clip brightness, contrast and saturation adjustments (0–200%, with 100% neutral). These adjustments affect the browser sequence preview only. Clips can be duplicated or removed, and their lane positions can be nudged/resized with keyboard shortcuts. The sequence preview now composites these lanes over the picture scene in real time, keeps them synchronized during playback and seeking, and layers Video Layer 2 above Video Layer 1. Overlay videos are muted so the dedicated audio lanes remain the audio source. This is a browser preview compositor, not a frame-accurate export renderer.
- Experimental WebM preview export is available from the sequence preview. It renders a 1280×720 canvas at 24 fps using assigned scene media, two timed video overlay lanes, timed title/caption overlays, and timeline audio clips mixed into the export when Web Audio and an audio-capable WebM codec are supported. Audio clip timing, source IN, gain and fade envelopes are applied during the browser-timed render. It requires browser MediaRecorder and imported session-local media. It also renders the supported scene transitions (dissolve/cross dissolve, fade to black, fade from black, wipe, dip to white and iris reveal) into the WebM draft. Transitions are approximated over 0.8-second windows; match cut and cut remain immediate cuts. Full blend-mode/color-filter parity and frame-accurate timing are not provided, so treat this as an experimental draft, not a final/master export. Large projects may exceed browser memory or recording limits. Re-import source media after a reload before rendering.
- The experimental WebM renderer now includes a Cancel render control while frames are being recorded. Cancelling stops the browser recording, discards the partial output and reports that no file was downloaded. This does not make rendering frame-accurate or remove browser memory/codec limits.



### Picture timeline scene duration
Each picture-track scene clip includes touch-friendly minus/plus controls to adjust its duration in half-second increments (0.5–3600 seconds). The duration is saved with the scene and changes its proportional timeline width and sequence runtime. This edits the storyboard scene duration; it is not frame-accurate source-media trimming.


## Experimental imported-character motion preview

- Imported GLB/GLTF rigs can now be assigned to the landmark roles in the motion mapper.
- After capturing a pose sequence, use **Preview mapped motion** to apply approximate segment rotations to mapped bones and replay the take in the imported character viewer.
- This is an early retargeting experiment, not a production motion-capture retargeter. It assumes a humanoid hierarchy with usable child-bone directions; unusual rest poses, nonstandard axes, twist bones, facial rigs, root motion, IK and joint constraints are not solved. Expect orientation and limb artifacts and inspect the result before any production use.
- The transfer is local to the browser session. It does not alter or export the original GLB/GLTF file.


## Local image-to-video shot references

- Video Studio now accepts optional start-frame and end-frame image references and previews them locally.
- The selected image filenames are included in the saved video shot direction so the creator can attach the matching source images when manually submitting a prompt to a provider.
- The image files are not uploaded, persisted in cloud storage or submitted to Kling/another provider. This is a planning handoff, not a live image-to-video integration.


## Voice recording handoff to the editing timeline

- Audio Stage recordings are now automatically added to the session Media Library as named WebM audio assets.
- The recording can be auditioned immediately and is also downloaded as a separate copy.
- The session asset event makes the take available to the timeline's existing dialogue, music and sound-effects clip workflows.
- The browser session still owns the media binary. It is not persisted in the project JSON or uploaded to cloud storage; download the copy and re-import it after a reload.


## Workspace storage health

- Settings now reports the number of locally saved productions and the approximate size of project metadata stored in this browser.
- This is an informational estimate, not a quota guarantee or cloud backup. Export a workspace backup regularly; source media remains outside the project JSON.


## Expanded camera and visual-effects direction

Video Studio's shot brief now includes camera rig, camera height/angle, focus behavior, movement pace, color treatment and VFX/atmosphere notes. These fields are saved into the generated shot direction for use in a provider or production handoff. They are creative planning controls, not a real-time camera simulator or an effect renderer.


### VFX direction quick presets

Video Studio includes editable quick-note presets for fog, sparks/embers, rain, magical energy, creature reveals and debris. Selecting a preset appends the direction to the VFX notes field; creators can edit it before building the shot prompt. These are prompt-writing helpers and do not render visual effects in the browser.

## Timeline editor: video framing transforms
- Video overlay clips now include editable zoom, horizontal/vertical positioning, and rotation controls alongside framing, opacity, fades, color adjustments, and blend modes.
- Transform values are saved with each production's timeline clip and applied in the browser sequence preview and experimental WebM preview renderer.
- These are clip-level 2D transforms; they are not keyframed, tracked, or a substitute for a full compositing/NLE engine.

## Experimental video keyframe animation
- Video overlay clips can store time-based keyframes for zoom, horizontal/vertical position, rotation and opacity. Add a keyframe at a chosen clip-local time using the clip's current transform values; duplicate timestamps are replaced.
- Values interpolate linearly between keyframes and are applied in the sequence preview and experimental WebM renderer. Before the first keyframe and after the last, the nearest keyframe value is held.
- Keyframes are per clip and saved in the local production data. This is an experimental transform/opacity animation system, not a full keyframe graph, audio automation engine, motion tracking system or frame-accurate NLE.

### Keyframe easing
- Each transform keyframe can choose the interpolation curve leading into it: linear, ease-in, ease-out or ease-in-out.
- Easing is applied to interpolated zoom, position, rotation and opacity during sequence preview and experimental WebM preview rendering.


## Timeline edit markers
- Add up to 100 named markers at the current sequence-preview playhead position (or at the current seek position while paused).
- Markers are saved with the selected production in this browser. Select a marker to seek the sequence preview to that time; remove markers when they are no longer needed.
- Markers are editorial navigation points, not rendered chapter markers or embedded metadata in exported video.


## Timeline snapping
- The Timeline screen includes a per-production Snap clips toggle, enabled by default.
- When enabled, moving a video, title, or audio clip start by keyboard, numeric start-time field, or audio-lane drag will snap to the nearest scene boundary or clip edge when within 0.35 seconds.
- Disable the toggle for free placement. The setting is saved with the production; resizing clips is not affected.


### Source-aware timeline trimming
Independent video and audio clips support draggable start/end trim handles. Dragging the left edge advances the clip on the timeline and advances its source IN point together, preserving the visible source offset; dragging the right edge changes the clip duration. Numeric Source IN and Source OUT fields are also available, with Source OUT set to `0` meaning use the full source. These are browser timeline-editing controls; source media remains session-local and the experimental WebM renderer is not a frame-accurate master export pipeline.
\n\n### Timeline zoom and time ruler\nThe Timeline & Shot Planner includes a per-production zoom control (50%–400%), zoom in/out buttons, and Fit. Scene and overlay lanes scale together, with a time ruler showing regular time marks based on the production runtime. Zoom is an editing/navigation aid and does not change clip timing or source media.\n

### Clip splitting and ripple delete
- Video overlay, title/caption, dialogue, music and sound-effect clips expose a Split at playhead action. The playhead must sit inside the selected clip; the split creates a second clip and preserves source IN/OUT ranges. Video keyframes are divided around the cut, with the interpolated cut state used as the new boundary on both halves.
- Ripple delete removes the selected clip and shifts clips that begin at or after its end earlier by the removed clip duration on that same track. Other tracks are left untouched. A confirmation appears before the change.
- These are local timeline-editing operations in the browser project data. They do not modify the original imported media or turn the experimental WebM preview into a professional frame-accurate renderer.
