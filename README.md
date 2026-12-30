# SwarFlick — 100% Free Music & Image to Lyrics Video Studio

A completely free, zero-cost, browser-based Music-to-Lyrics and Image-to-Lyrics video maker inspired by modern 3D and graphic lyric studios. Runs 100% client-side with zero paid APIs, zero credits, and zero watermarks.

## Features
- **54 Animated Styles across 10 Categories**:
  - Graphic Typography (*Ivy Fire Opal*, *Uma Emerald*, *Amara Lepidolite*, *Bruno Jade*, and 8 more)
  - 3D Typography (*Yasmin*, *Lionel*, *Katrina*, *Neel*, *Gwen*, *Thaddeus*)
  - Kinetic Typography, Pop Typography, Comic Typography
  - **Photo & Image 3D** (*Aurora Depth*, *Polaroid Drift*, *Vinyl Spin*, *Halo Portrait*, *Magazine Cover*, *Cinema Parallax*)
  - Emoji Typography, 3D Light, Acoustic Guitar Strings, and 3D Book
- **Music to Lyrics**: Upload `MP3`, `WAV`, `M4A`, or `OGG` (or test immediately with the built-in synth demo track) + clip trim window (`15s`, `30s`, `60s`, `Full`).
- **Image to Lyrics**: Upload one or multiple photos/album covers with Ken Burns zoom, beat-pulse, spinning vinyl, floating polaroid, and multi-photo slideshows.
- **3 Free Sync Modes**:
  1. **Auto Beat Sync** — Analyzes your song's audio buffer energy & onset peaks to auto-time lyrics.
  2. **Lyric Tap** — Tap `Spacebar` in rhythm at `1.0×` or `0.75×` speed.
  3. **Import / Export `.SRT` & `.LRC`** — Full cue editing and download.
- **Free HD Export**: Export `16:9` (YouTube), `1:1` (Instagram), or `9:16` (Reels/Shorts) in `720p HD` or `1080p Full HD` directly in the browser via `Canvas` + `Web Audio` + `MediaRecorder`.

## Run Locally or Host Free on GitHub Pages
- **Local**:
  ```bash
  python3 -m http.server 4173
  ```
  Then open `http://localhost:4173` (or `http://localhost:4173/?cat=graphic` to jump straight to Graphic Typography).
- **Free Hosting**: Push to GitHub and enable **Settings → Pages → Deploy from branch (`main` / `root`)** for `$0` forever hosting.
