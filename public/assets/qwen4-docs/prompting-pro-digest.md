# MiniMax H3 Prompting Pro — Official Docs Digest

Sources: https://platform.minimax.io/docs/guides/video-generation , /guides/video-prompt (H3 Feature Highlights), /api-reference/video-generation-v2-create, /api-reference/video-generation-v2-h3-context-ir, https://www.minimax.io/blog/minimax-h3
Last pulled: 2026-10-13. Prompt limit ≤7000 chars.

## 1. What H3 is
- MiniMax-H3: open, general-purpose multimodal video model. Unified text+image+video+audio understanding. 768P / 2K, 4–15s integer duration.
- MiniMax-H3-Max (with fal.ai): fast variant. 480P / 768P only, 5–15s.
- Native stereo sound joint generation. Multi-shot modeling. In-context 2K regeneration (not classic super-resolution).
- Philosophy: no fixed task set. Describe RELATIONSHIPS in natural language: "Reference the Hitchcock camera movement from Video 1, have the character in Image 2 sing, with vocals matching Audio 3."

## 2. Modes (content[] roles)
- T2V: single {type:text}. ratio REQUIRED, cannot be adaptive. 21:9, 16:9, 4:3, 1:1, 3:4, 9:16.
- I2V first/last frame: text + 1-2 image_url with role=first_frame / last_frame. ratio always adaptive (ignored).
- R2V reference: text + reference_image (≤9) / reference_video (≤3 clips, 2-15s each, total ≤15s) / reference_audio (≤3 clips, 2-15s each, total ≤15s). Mixed total ≤12 files. ratio optional, default adaptive.
- I2V and R2V are mutually exclusive. Every request must include one non-empty text.
- Image: JPG/JPEG/PNG/WEBP/HEIC/HEIF, ≤30MB, 256–5760px, w/h 0.4–2.5. Video: MP4/MOV H.264/H.265 + AAC/MP3, ≤50MB. Audio: WAV/MP3 ≤15MB. Body ≤64MB — use URLs.

## 3. H3 prompt language (official gallery patterns)
Structure that works in official examples:
1. Lead with format: "15s, 16:9." / "9:16 vertical trailer..." / "A 16:9 high-fashion brand campaign."
2. Map references explicitly: "Image 1: mood, setting, film grain. Image 2: character. Image 3: bag. Image 4: ending logo."
3. Core story in 1-2 sentences with concrete actions: "on a desert highway beside a vintage car, the woman takes a black bag from the trunk, shares a brief quiet moment with the man, then leaves."
4. Tone + edit + genre anchor: "Tone premium and cool; edit agile and fashion-forward." / "ReelShort/DramaBox feel: dark romance, danger, destiny."
5. Camera concretely: "Medium-close and close shots for eye contact and tension." / "First-person, eye-level, handheld gameplay camera." / "slow push in", "subtle handheld shake, hesitant close-focus, backlit exposure fluctuation".
6. Sound explicitly (H3 generates audio): "Sound: kitchen ambience plus the creature's soft electronic hums." / "Voice timbre follows reference audio 1." / "Character speaks: Follow the wind, live free..."

Camera tags: docs say "add camera motion instructions (e.g. [pan], [zoom], [static]) directly after key descriptions". Old Hailuo 02 had 15 director commands ([Truck left/right], [Pan left/right], [Push in]/[Pull out], [Pedestal up/down], [Tilt up/down], [Zoom in/out], [Shake], [Tracking shot], [Static shot], combine max 3, sequential with "then"). H3 docs only advertise the simplified [pan]/[zoom]/[static] form — prefer natural language + those three for H3, not the full 02 list.

## 4. H3-Context-IR enriched shape (what "good" expands to)
```
integrated_multimodal_description: [Shot 1] Cinematic, wide shot with slow push in on ... (build, hair, wardrobe, set, light, positions). [Shot 2] At 00:02.800, camera cuts to medium close-up ... (what changed, physics reaction).
overall_soundscape: diegetic sounds in order (engines, beeps, boom, clatter → quiet hum).
non_diegetic_music: score description (orchestral brass/string crescendo → cut → solo cello).
```
Use this as a self-check: if prompt can't expand to shots + soundscape + music, it's too thin.

## 5. Verbatim official examples (to imitate)
- T2V: "Epic space-opera theatrical teaser: a female captain stands alone before a massive observation window as the last fleet gathers and jumps away in a blinding flash, the bridge shaking, leaving her behind."
- I2V: "Pull focus to the people in the background and add more steam to the ramen bowl." / "A little girl grows up." (first+last frame carries the story)
- R2V motion+identity: "The character performs street dance, following the motion in reference video 1; the character's appearance follows reference images 1 and 2."
- R2V voice: "Character speaks: Follow the wind, live free. Leave worries behind, enjoy the moment. Voice timbre follows reference audio 1."
- Brand: "A 16:9 high-fashion brand campaign. Image 1: mood, setting, film grain. Image 2: character. Image 3: bag. Image 4: ending logo. Core story: on a desert highway beside a vintage car, the woman takes a black bag from the trunk, shares a brief quiet moment with the man, then leaves. Tone premium and cool; edit agile and fashion-forward."
- Kitchen fantasy: "15s, 16:9. Live-action footage of a small kitchen at dusk fused with hand-drawn glowing animation. Old wooden table, half-washed mug, foggy jar, hanging dishcloth. Subtle handheld shake, hesitant close-focus, backlit exposure fluctuation — as if someone at home rushed to capture something inexplicable. Sound: kitchen ambience plus the creature's soft electronic hums."
- Vampire drama: "15s, 9:16 vertical trailer for an overseas live-action vampire-romance short drama. Image 1: male and female leads. Image 2: setting. Story: an innocent human heroine wanders into a forbidden castle and wakes the sleeping vampire aristocrat; he develops a dangerous, controlling fascination — she fears him but doesn't submit. ReelShort / DramaBox feel: dark romance, danger, destiny. Medium-close and close shots for eye contact and tension."
- Eyewear: "9:16 high-fashion eyewear commercial on a minimal white cyc. Image 1: two full-body female models. Image 2: facial details. Image 3: eyewear design — wrap-around curves, sharp cat-eye/goggle hybrid silhouettes, mirror reflections, streamlined temples. Keep the runway attitude and cool demeanor."
- UI motion: "Product landing page UI/UX motion demo — smooth vertical scroll, hero subject is product image 1. Bold, tilted, oversized sans-serif typography. Background weaves speed-oriented motion light with dark carbon-fiber and sport-mesh textures. Tight, high-impact rhythm; strong hover interactions like visual zoom and color inversion."
- FPS: "First-person, eye-level, handheld gameplay camera. Simulates a player in a modern-warfare FPS — assault rifle held in both hands, advancing along a military base perimeter, crosshair sweeping the passageway, firing a few rounds at a distant target, then pressing forward. Cold natural light meets smoke and muzzle flashes; photorealistic, 3A-game weapon and dust texture. Subtle handheld shake with recoil kick on fire."

## 6. Creative-writing assist rules for H3
- One action per shot. Name who moves, what moves, how camera moves, what we hear.
- Always specify: format/duration, reference map, story beats, tone/genre, camera, light/texture, sound/music.
- For dialogue, write the line + voice source. H3 does native speech.
- Don't mix first_frame/last_frame with reference_* in one request.
- T2V needs explicit ratio; I2V ratio is adaptive from image.
- Cookbook: MiniMax H3 Cookbook (Notion) linked from docs for more video references.
