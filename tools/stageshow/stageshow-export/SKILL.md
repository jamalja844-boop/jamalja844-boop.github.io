---
name: stageshow-export
description: Export a Stageshow scene to MP4, WebM, GIF, PNG poster or one interactive HTML file. Use after building an animated product demo, mockup or dashboard with the stageshow skill, or when someone asks for a video, GIF, website banner or social media version of a Stageshow scene.
---

# Stageshow export

Companion to the `stageshow` skill. It renders a scene in `stageshow/examples/<name>/index.tsx` frame by frame on Stageshow's virtual clock, so every frame is exact however slow the computer is.

```sh
node "<this skill>/scripts/export.mjs" <name> [options]
```

| Option | Meaning | Default |
|---|---|---|
| `--formats` | comma list of `mp4,webm,gif,png,html` | `mp4,webm,gif,png,html` |
| `--size` | output pixels, `WxH`; the scene is centered on `--background` | `1920x1080` |
| `--width` | page width in CSS px. Under the scene's `compact.below` it renders the compact (phone) design | the output width / 2 |
| `--fps` | 30 or 60 | `30` |
| `--duration` | seconds. Without it, one loop: from the first `a.mark()` to its next occurrence | one loop, 40s at most |
| `--gif-width` | GIF width in px (GIFs run at 15 fps) | `720` |
| `--background` | CSS color around the scene | `#ffffff` |
| `--out` | output folder, relative to the current directory | `stageshow-export` |
| `--embed` | HTML without the play controls, for an iframe banner | off |

Common sizes: landscape `1920x1080`; Reels, Shorts and Stories `1080x1920 --width 360`.

## Workflow

1. Build the scene with the `stageshow` skill under `examples/<name>/`, in that skill's folder. Start the script with `a.mark('start')` so the export finds one exact loop.
2. Rehearse it as the stageshow skill says (`film.mjs ... --gate`).
3. Run the export, then look at the poster and a few video frames before handing over.
4. Copy the scene's source into the user's project: updating the stageshow skill replaces its folder.

Needs: `npm install` done in the stageshow folder, Chrome (or `CHROME_PATH`), and ffmpeg on PATH (or `FFMPEG_PATH`) for video and GIF. If ffmpeg is missing, `--formats html,png` still works. There is no audio track; add music or a voice-over afterwards.
