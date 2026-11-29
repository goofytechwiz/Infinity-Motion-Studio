# Infinity Motion Studio

**Where Imagination Becomes Cinema.**

A cinematic, mobile-friendly foundation for a connected browser-based creative studio.

## Current features
- Cinematic studio entrance and ambient starfield.
- Responsive studio workspace and six-stage production journey.
- Creation Lab for project ideas, creative briefs, format and visual direction.
- Import and preview local reference images.
- Save project briefs in browser local storage and image references in IndexedDB.
- Copy a formatted creative brief.
- Reduced-motion toggle and system reduced-motion support.
- Voice-over recorder with microphone capture, playback, and local project storage.
- Character performance workspace with dialogue/emotion cues, local microphone recording, and optional browser/device speech preview.
- Motion Capture workspace with camera recording plus optional MediaPipe Pose Landmarker tracking (33 2D body landmarks) and downloadable timestamped landmark data.

## Storage and privacy
Project briefs are stored in local browser storage. Reference images are stored in IndexedDB on the current browser/device. They are not uploaded or synced to another device. Clearing browser site data can remove locally stored projects and images. Export/backup and cloud sync are not implemented yet.

## Important limitations
AI image generation, image editing, image-to-video, music generation, and final film export are not connected in this version. Voice recording uses the device microphone. Character speech preview uses voices supplied by the browser/device; it is not AI voice generation or voice cloning. Motion tracking estimates 33 body landmarks in 2D using MediaPipe Pose Landmarker Lite in the browser; it does not yet create a 3D skeleton or automatically animate/retarget a 3D character. The pose model and vision runtime are loaded from public CDNs when the user enables tracking. No paid generation service is connected.

## Run
Open `index.html` in a modern browser, or publish the repository root with GitHub Pages.

## Next build stage
Build the character and scene development workflow, then connect the creative pipeline stage by stage.


## Image and video generation workflow

The static GitHub Pages app builds prompts, stores local project references, and can hand an uploaded image direction to the video prompt builder. It does not contain an embedded generation API or store provider credentials. The Image Studio and Video Studio include links to Google Flow as an external creation destination; users copy the prompt and complete generation there. Google Flow availability, credit limits, and account eligibility are controlled by Google and may change. Project data and reference images remain in the current browser/device unless exported by the user.


## Free-first generation route
- The studio includes a guided external workflow for Google Flow.
- Google's current help/pricing pages list 50 free Flow credits per day for eligible non-subscribers. Basic image generation is available without a subscription; video generation may be unavailable during peak hours. Eligibility, regional access, credit costs, and limits can change.
- To use image-to-video, upload the image separately into Google Flow. An image uploaded to this studio remains local and is not transmitted to Google.
- Actual generation occurs on Google's service, not inside this static GitHub Pages app. No provider API key, paid API, or subscription is configured by this project.


## Voice and motion workspaces
- **Voice-over Studio:** Records narration using the browser microphone, previews takes, and saves audio locally to a selected project.
- **Voice Acting Studio:** Builds character dialogue cues with emotion and delivery notes, previews lines using available device speech voices, and records the user's own performance. Device speech voices vary by browser and operating system; preview speech is not exported as an audio file.
- **Motion Capture Studio:** Records camera reference video. When explicitly enabled, MediaPipe Pose Landmarker Lite estimates 33 2D body landmarks in the browser and draws a live skeleton overlay. Timestamped normalized landmark coordinates can be saved as a pose JSON file alongside the recorded clip.
- Camera and microphone access require browser permission and a secure context (GitHub Pages HTTPS). Camera remains off until the user enables it. Pose tracking requires an internet connection on first load to fetch the public model/runtime; inference is performed locally in the browser.
- True 3D motion capture, skeletal retargeting, automatic character animation, AI voice generation/cloning, multi-track audio mixing, and final film rendering are not implemented yet.



## 3D Character Studio — first milestone
- Import and preview local .glb and .gltf 3D models using Three.js in the browser.
- Orbit, zoom, and pan around the character; inspect model dimensions and any animation clips embedded in the file.
- Play or pause the first embedded animation clip when available.
- Save imported model files in the selected project's browser-local IndexedDB library and reopen them later.
- Load and inspect pose JSON exported by Motion Capture Studio, including frame and landmark counts.
- This is a model viewer and asset-preparation stage, not a character sculpting tool. It does not yet generate rigs, edit meshes, retarget pose data, or animate a character from captured motion. GLTF files with external textures may need their companion files; a self-contained GLB is recommended. Three.js modules are loaded from jsDelivr when the viewport is first opened.
