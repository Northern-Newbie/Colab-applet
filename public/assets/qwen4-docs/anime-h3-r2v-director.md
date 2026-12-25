---
name: anime-h3-r2v-director
description: >-
  Anime & Manga specialist extension for MiniMax H3 Full-Reference (Ref2VA) prompt engineering,
  prompt auditing, and 8 GB VRAM / 16 GB RAM ComfyUI workflow planning. Use alongside h3-prompt-writing
  whenever directing anime character turnarounds, sakuga motion transfers, character swaps, looping
  idles, or multi-segment (>15s) chained episodes.
---

# Anime MiniMax H3 Ref2VA Director & Prompt Auditor

Always activate and follow `.agents/skills/h3-prompt-writing/SKILL.md` (`references/ref-en.txt`) first for core field naming, then apply these Anime R2V rules and 8 GB VRAM hardware guards.

## 1. Strict 6-Section `Ref2VA` Output Contract

Every full-reference (`Ref2VA`) prompt MUST output all six sections in English, in exact order (preserving original Japanese/English/etc. verbatim only inside `<d>[Language] ...</d>` dialogue/lyrics and `"..."` visible on-screen text):

1. `subject_definitions:`
2. `summary:`
3. `retention_analysis:`
4. `detailed_description:`
5. `overall_soundscape:`
6. `non_diegetic_music:`

## 2. Anime Reference Tagging & Abstraction Rules (Connection Order = Tag Index)

In ComfyUI's `MiniMaxH3ReferenceToVideo` node, reference numbers follow **connection slot order** (`ref_image_0` -> `<Picture 1>`, `ref_image_1` -> `<Picture 2>`, `ref_video_0` -> `<Video 1>`, `ref_audio_0` -> `<Audio 1>` unless `ref_video_audio_0` is connected first). Numbers denote connection order, **not** priority.

- **Turnaround & Expression Sheets Are `<Subject N>` Sources, NOT Standalone `<Picture N>` Lines:**
  - If `<Picture 1>` (character turnaround) and `<Picture 2>` (facial expression sheet) define an anime character's appearance, combine them inside `<Subject 1>` and **do NOT create standalone `<Picture 1>` or `<Picture 2>` entries in `subject_definitions` or `retention_analysis`**:
    ```text
    <Subject 1> is the silver-haired anime swordswoman whose cel-shaded appearance and navy uniform come from <Picture 1> and whose fierce battle expressions come from <Picture 2>.
    ```
  - Only give `<Picture N>` its own standalone definition/retention line when that image is literally a shot's opening frame, ending frame, keyframe, or storyboard layout anchor.
- **Sakuga Motion Transfer Isolation (`weak_reference` Rule):**
  - When transferring camera movement or action choreography from a 3D blockout or live-action clip (`<Video 1>`) onto a 2D anime character (`<Subject 1>`), mark `<Video 1>` as `weak_reference` in `retention_analysis` so realistic 3D/photo textures do not contaminate 2D cel linework:
    ```text
    <Video 1> (camera trajectory and sword-swing timing): weak_reference - only the camera push-in, whip-pan timing, and strike cadence are followed while rendering entirely in 2D cel-shaded anime style.
    ```
- **Character / Outfit Swap Convention (`attribute_transfer`):**
  - When replacing a character in `<Video 1>` while keeping its motion and audio (`<Audio 1>`):
    - `summary:` starts with `[video editing + audio reuse] The target video is an edited version of <Video 1>.`
    - Target character `<Subject 1>` uses `attribute_transfer`; untouched co-stars and `<Video 1>` structure use `fully_preserved`; synced track `<Audio 1>` uses `fully_copy`.

## 3. 2D Anime Visual & Seiyuu Audio Vocabulary

- **Style Opening Before `[Shot 1]`:** Always place 1–2 concrete style sentences immediately before `[Shot 1]` inside `detailed_description` anchoring linework, shading, and modulation:
  - *Modern TV/Movie Sakuga:* `"The target video is rendered in high-contrast 2D Japanese anime sakuga style with crisp dark-brown ink linework, flat two-tone cel shading, rim-lit hair highlights, and dynamic animation on twos shifting to fluid ones during peak impact."`
  - *90s Retro Cel Anime:* `"The target video uses a hand-painted 1990s OVA cel-animation aesthetic with subtle film grain, warm halation on highlights, deep cobalt shadow cels, and watercolor background plates."`
- **Zero-VRAM Official VFX Prompt Embeddings (`Comfy-Org/MiniMax-H3`):**
  - Inject installed embedding tokens naturally where appropriate:
    - `embedding:minimaxh3_art_is_explosion` (explosive sakuga impact / smoke plumes)
    - `embedding:minimaxh3_bullet_time` (time-dilated orbit / Matrix-style anime dodge)
    - `embedding:minimaxh3_dark_magic` / `embedding:minimaxh3_storm_magic` / `embedding:minimaxh3_fire_breath` (elemental spellcasting auras)
    - `embedding:minimaxh3_spiral_ascent` / `embedding:minimaxh3_blooming_flowers` / `embedding:minimaxh3_four_seasons` / `embedding:minimaxh3_kiss_camera`
- **Seiyuu Dialogue & Lip-Sync Rules:**
  - Bind voice timbre references in `subject_definitions`: `<Audio 1> is the energetic youthful Japanese female voice-timbre reference for <Subject 1> (S1).`
  - In `detailed_description`, pair both subject label and speaker ID on every spoken line and end sentences cleanly with `.`, `?`, or `!` before `</d>`:
    `<Subject 1> (S1) narrows her eyes, leans forward, and shouts in the crisp voice referenced from <Audio 1>, <d>[Japanese] 絶対に諦めないから！</d> She snaps her mouth shut into a determined grin.`

## 4. Hardware & Frame-Grid Constraints (RTX 2070 8 GB VRAM / 16 GB RAM)

- **Valid Frame Lattice (`17k + 5` at 24 FPS):**
  - `107` frames = `4.46s` | `124` frames = `5.17s` *(8 GB VRAM daily sweet spot)* | `141` frames = `5.88s` | `158` frames = `6.58s` *(ideal Extender chain unit)* | `192` frames = `8.00s`.
  - Keep `[Shot N] At MM:SS.mmm` timestamps strictly increasing and inside the selected clip duration.
- **Resolution & Long-Video Rules:**
  - Prefer `864x480` (`0.4 MP`) or `1056x608` (`0.6 MP`) with `ref_image_size = "match"`, using **6-step `pika_h3_flex_ref2va`** for daily generation and `RealESRGAN_x4plus_anime_6B` post-DiT eviction for 1080p/2K output.
  - For scenes longer than `8–15s`, split the script into `6.58s` (`158`-frame) chained blocks for `ComfyUI_MiniMax_H3_Extender` (`[video continuation + reference generation + audio reference]`).

## 5. Pre-Render Prompt Reviewer Checklist (Audit Before Queuing)

1. Are all 6 sections present in the exact required order?
2. Does every `<Picture N>`, `<Video N>`, `<Audio N>`, and `<Subject N>` defined in `subject_definitions` appear in `retention_analysis` with a valid fixed marker (`fully_preserved`, `partially_preserved`, `attribute_transfer`, `weak_reference` for visuals; `fully_copy`, `partially_copy`, `reference`, `weak_reference` for audio)?
3. Were appearance-only character sheets merged into `<Subject N>` (no orphan standalone `<Picture N>` retention lines)?
4. Is `(Sx)` omitted from `retention_analysis` and consistently paired as `<Subject N> (Sx)` in `detailed_description`?
5. Are all `[Shot 2+] At MM:SS.mmm` timestamps within the clip's `17k + 5` duration?
