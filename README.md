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

## Storage and privacy
Project briefs are stored in local browser storage. Reference images are stored in IndexedDB on the current browser/device. They are not uploaded or synced to another device. Clearing browser site data can remove locally stored projects and images. Export/backup and cloud sync are not implemented yet.

## Important limitations
AI image generation, image editing, image-to-video, animation, voice, music, and final film export are not connected in this version. The Creation Lab prepares the creative foundation and gathers references; it does not claim to generate media. No paid generation service is connected.

## Run
Open `index.html` in a modern browser, or publish the repository root with GitHub Pages.

## Next build stage
Build the character and scene development workflow, then connect the creative pipeline stage by stage.


## Image and video generation workflow

The static GitHub Pages app builds prompts, stores local project references, and can hand an uploaded image direction to the video prompt builder. It does not contain an embedded generation API or store provider credentials. The Image Studio and Video Studio include links to Google Flow as an external creation destination; users copy the prompt and complete generation there. Google Flow availability, credit limits, and account eligibility are controlled by Google and may change. Project data and reference images remain in the current browser/device unless exported by the user.
