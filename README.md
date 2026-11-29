# Infinity Motion Studio

A fresh, responsive creative-production workspace for planning films, animations, characters, scenes, motion references and sound.

## Current foundation

- Responsive studio shell with desktop sidebar and compact mobile navigation.
- Production creation and local project storage.
- Creative brief builder.
- Storyboard scene breakdown with reorder and text export.
- Character roster linked to productions.
- Local camera recording for motion-reference clips (browser permission required).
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
- Pose estimation, motion-data extraction and rig retargeting.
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
