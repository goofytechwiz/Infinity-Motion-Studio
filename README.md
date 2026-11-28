# Infinity Motion Studio

A cinematic production workspace for developing films, animations, trailers, motion design, and visual-effects projects.

## Current experience
- Production home screen and project library
- Create and organize productions
- Scene and shot management
- Shot types, duration, and director's notes
- Sequence timeline for shot planning
- Import video, audio, and image references into the current browser session
- Preview imported video clips in the cinema viewport
- Responsive layout for desktop and mobile

## Current limitations
This is an evolving production-suite prototype, not yet a finished non-linear video editor or renderer. Imported media is held in the current browser session and must be re-imported after a refresh. Production structure and shot notes are saved in browser local storage on the device. Rendering, transitions, effects, multi-clip playback, and persistent media storage are future milestones.

## Run
The project is a static web app. It can be hosted with GitHub Pages from the main branch and repository root.

**Create the impossible.**


## Creation Lab — first milestone
- Image-to-video, image-animation, and text-to-video scene brief workflows
- Local image reference preview and director-controlled style/camera/duration/aspect settings
- Character continuity notes for multi-scene planning
- Prepared scene briefs can be added to a production's shot list and timeline
- AI generation is not yet connected to the public static site; no generation is falsely represented as complete


## Image & Motion Studio — next milestone
- Added Image Creator and Image Editor brief workflows alongside Image-to-Video, Image Animation, and Text-to-Video
- Image editing requires an uploaded reference; image creation can start from a text prompt
- Prepared image and motion briefs can be attached to a production shot list
- This is a workflow/interface milestone only: live image generation and editing are not yet connected, and no paid generation is triggered


## Secure image generation connection
- Deployed the owner-authenticated Supabase Edge Function `generate-image` for the fal.ai Nano Banana 2.1 text-to-image endpoint
- The Fal API key is read only from the server-side `FAL_KEY` secret; it is never shipped to GitHub Pages
- The function requires a valid Supabase user JWT and checks the approved studio owner email before calling Fal
- The browser uses a Supabase publishable key only; generation is limited to one 1K image per confirmed request
- The Creation Lab includes email magic-link sign-in and an explicit charge confirmation before generation
- Image Creator is connected first; image editing and video workflows remain future integrations


## Live Motion Studio — first motion-capture prototype
- Added a dedicated camera-based pose tracking workspace using MediaPipe Pose Landmarker in the browser
- Tracks a single visible person and draws a live 33-landmark body skeleton over the camera preview
- Records the tracked skeleton performance to a downloadable WebM clip when supported by the browser
- Optional uploaded portrait is displayed as a visual reference only; it is not yet animated or retargeted to a 2D/3D character
- Camera access is requested only after the user presses Start camera; pose processing runs client-side and the camera feed is not uploaded
- Requires a secure HTTPS page, camera permission, and network access to load the pose model from its CDN

- Added a first image-follow preview: the uploaded portrait tracks the detected body's center, apparent scale and shoulder tilt in real time. This is a whole-image 2D transform, not limb rigging or a generated 3D character.
\n- Added a procedural articulated 2D avatar preview driven by pose landmarks, with independently animated head, torso, arms, and legs. It is a stylized rig preview, not a 3D model and not yet an automatic cutout/rig of the uploaded photo.\n
- Avatar performances can now be recorded separately as WebM clips from the live articulated 2D avatar canvas and downloaded locally. Recording is browser-side; it does not upload camera footage.

- Added an experimental photo-puppet workshop: MediaPipe detects a pose in an uploaded full-body image, creates polygon-masked 2D cutout sprites for the head, torso and limb segments, and retargets those parts to live camera pose landmarks. It is an early 2D cutout technique, not 3D reconstruction; success depends on a clear front-facing full-body source image and visible joints.


## Voice-Over Studio — first audio prototype
- Dedicated Voice-Over Studio page linked from the main workspace
- Browser microphone recording with replay and local WebM download where supported; microphone permission is requested only after the user starts recording
- Local audio import and playback for narration, dialogue, music and effects
- Browser/device text-to-speech preview with selectable available voice, speed, pitch and basic delivery direction
- Secure AI text-to-speech generation through a Supabase Edge Function and Fal's ElevenLabs v4 endpoint, restricted to the approved studio owner account; the Fal key remains server-side
- AI generation requires an explicit confirmation for each request. The interface shows the published $0.08 per 1,000 character rate and a simple estimate, while warning that actual charges may vary
- AI output can be previewed and downloaded/opened from the generated provider audio URL; provider retention and availability are not permanent, so users should save a local copy
- Supports a curated set of voice IDs, language selection, expressive delivery tags, and a stability control; exact accent, gender, emotion and language performance depend on the selected provider voice
- Character voice identity notes are stored locally in the browser; they are planning notes, not trained or cloned voice models
- Voice cloning is not enabled. Any future cloning feature must require speaker consent
- No automatic timeline insertion or full multitrack audio editor yet; imported/generated audio must be downloaded and then imported into a production manually until the timeline audio workflow is implemented


## Character Voice Acting — first performance prototype
- Added a dedicated Character Voice Acting page linked from the main workspace
- Build a cast of up to eight characters, upload a portrait for each, and select a distinct voice available from the current browser/device
- Write dialogue lines, assign each line to a speaker, preview one line, or play the full scene in sequence
- Character portrait is shown on the performance stage with a mouth overlay animated while that character's spoken line plays; mouth position can be adjusted to fit the portrait
- Uses browser/device speech synthesis. Voice availability and sound vary by browser, operating system, and installed voices
- Mouth movement is timed to speech activity, not phoneme analysis; it is an expressive approximation rather than accurate lip-sync
- This milestone does not yet produce a finished audiovisual movie file, capture the synthesized speech into the timeline, animate full facial expressions, or provide AI voice cloning. The Voice-Over Studio remains the place to record or generate audio.
- Portraits and cast/dialogue state are held in the current page session; reload to reset the scene.


## Workspace navigation refresh
- Reorganized the main navigation into Start Here, Plan & Create, and Perform & Record groups
- Replaced the crowded quick-launch strip with a searchable Studio Directory covering productions, storyboards, Creation Lab, Media Library, Motion Studio, Audio & Voice, and Character Studio
- Added responsive directory cards and mobile-friendly grouped navigation
- Fixed the Creation Lab view switch so its sidebar and directory links reveal the actual Creation Lab screen
