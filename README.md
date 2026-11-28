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
