# MiniMax H3 shorthand + lookup (PixForge ref2va)

Use this first. Then follow the `file:line` pointers for exact wording.
Line numbers are for the vendored copies in this folder.

## 0. Six sections, always in order (ref:341 L11-22)
`subject_definitions` → `summary` → `retention_analysis` → `detailed_description` → `overall_soundscape` → `non_diegetic_music`

## 1. Labels (ref:341 L24-119)
- `<Subject N>` = reusable visible unit (person, clothing, expression, pose). One subject can combine assets: “appearance from Picture 1 + motion from Video 1” (L54-58). If a person/object from a video is reused, it is STILL a Subject (L88).
- `<Picture N>` standalone ONLY for first/key/last/edited-keyframe or composition anchor (L60-74). Appearance-only image → cite inside Subject, NO separate line (L68).
- `<Video N>` = whole-video relation only: edit source / continuation / camera-cuts-rhythm structure (L76-88).
- `<Audio N>` = copied or referenced signal. Indexes independent from Video (L108-119). Ordinary video sound does NOT auto-create Audio (L112).
- Numbers = upload/connection order, NOT primacy; the prompt text states which ref controls identity/style/motion/camera/voice (official/local-deploy-h3.md L83).

## 2. Summary roles (ref:341 L121-154)
- Prefix: `[video editing + audio reuse]`, types joined with ` + `, never repeated (L123-141).
- `keyframe completion` = image is a concrete frame anchor (L134).
- `reference generation` = guidance only, NOT a concrete frame and NOT the edited source (L135). Mere camera/rhythm help = this, not editing (L143).
- `video editing` = an existing source video is directly modified (L136). Then open with: `The target video is an edited version of <Video 1>.` (L149-153).
- `video continuation` = extend/resume from source (L137).
- `audio reuse` = same signal reused (L138). Editing + keeping its audio → add it (L145). `audio reference` = style/timbre/beat only (L139).
- PixForge short form: `[reference generation]` = video guides camera/cuts/rhythm; `[video editing]` = change the clip; `[video continuation]` = extend it (extract).

## 3. Retention markers (ref:341 L155-207)
Visible (`Subject/Picture/Video`, L161-186):
- `fully_preserved` = defined role fully kept (L165).
- `partially_preserved` = used, some traits changed (L166).
- `attribute_transfer` = traits transferred to a DIFFERENT target subject (L167). ← use for appearance/expression swaps onto the baseline woman.
- `weak_reference` = broad similarity only (L168).
Audio (L188-205): `fully_copy` / `partially_copy` / `reference` / `weak_reference`. Copy terms only when signal reused (PixForge extract).
Rule (L207): pick marker within the role defined in `subject_definitions`. New actions/backgrounds in target are NOT fidelity losses.

## 4. Shots/camera/sound (base:222)
- Fields: `integrated_multimodal_description` / `overall_soundscape` / `non_diegetic_music` (L36-48). Full-ref renames first to `detailed_description` + style sentence before `[Shot 1]` (ref L225-240).
- `[Shot 1]` no timestamp; later `[Shot 2] At 00:03.500, ...` strictly increasing, inside duration (L84-92). Cut verbs: `cuts to / transitions to / switches to`; prefer camera motion for small reframes (L92).
- Camera = type + amplitude + speed, as natural English (L94-123): `Static Shot`, `Push In/Pull Out`, `Pan/ Tilt/ Truck/ Pedestal`, `Tracking Shot`, `Shake Slightly/Strongly`, `with small/large amplitude`, `at slow/fast speed`.
- Speakers `(S1)` + `<d>[English] ...</d>`, verbatim words, `[unclear]` for unintelligible (ref L258-278). On-screen text in `"..."` verbatim (L144-150).
- `overall_soundscape`: 1-4 sentences ambience + physical + non-verbal, no dialogue repeat (L152-158). `non_diegetic_music`: 1-3 sentences instrumentation/tempo/dynamics, `N/A` if none (L160-166).

## 5. Keyframes (base:222 L50-70)
- I2VA first line: `For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.` (L16-20). Structure: anchor → onset → develop → reaction (L54-56).
- FL2VA favors single shot interpolation (L58-64). L2VA lands on image at end (L66-70).

## 6. H3 modes/limits (video-generation.md)
- Modes L16-32: T2V (text only, ratio required not adaptive) / I2V first+last frame (ratio adaptive) / R2V images ≤9 + videos ≤3 (2-15s each, total ≤15s) + audio ≤3, 12 files max.
- Specs L34-61: H3 `MiniMax-H3` 768P/2K 4-15s; H3 Max 480P/768P 5-15s; prompt ≤7000 chars; image ≤30MB; video ≤50MB; audio ≤15MB; body ≤64MB.
- Camera tags L220: add `[pan]/[zoom]/[static]` after key descriptions.
- I2V and R2V mutually exclusive. Every request needs one non-empty `text`.
- Context-IR L242-246 + regen L248-252.

## 7. Swap recipe (our convention, grounded above)
- Baseline edit: `summary: [video editing + audio reuse] The target video is an edited version of <Video 1>.`
- Girl: `<Subject 1>` appearance/clothing from mirrored `<Picture 1>` + motion/timing from `<Video 1>` + finale expression from `<Picture 2>` → `attribute_transfer`.
- Male: `<Subject 2>` in `<Video 1>` → `fully_preserved`.
- `<Video 1>` baseline structure → `fully_preserved` (swap lives at Subject level, not Video loss).
- `<Audio 1>` synced track → `fully_copy`.
- No standalone Picture retention lines. Single `[Shot 1]`, no mid-fill cut; finale as `Toward the final seconds…`.
- Full example to imitate: ref:341 L305-341.

## 8. Gallery patterns (h3-feature-highlights.md)
Capabilities table L11-15. Prompts: brand L21-65, kitchen-fantasy L67-103, vampire L105-145, eyewear L147-189, UI L191-227, FPS L229-267. Lead format → map refs (`Image 1: …`) → 1-2 sentence action → tone/genre → camera → sound.
