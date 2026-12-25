# Qwen 4 Working Folder — MiniMax H3 Anime R2V Project

## Installed Skills
Qwen Code automatically loads skills from `.qwen/skills/`:
- **`h3-prompt-writing`** (`.qwen/skills/h3-prompt-writing/SKILL.md`): Official MiniMax H3 video prompt engineering guide (`T2VA`, `I2VA`, `FL2VA`, `L2VA`, `Ref2VA`).
- **`anime-h3-r2v-director`** (`.qwen/skills/anime-h3-r2v-director/SKILL.md`): Anime & Manga specialist extension for MiniMax H3 Full-Reference (`Ref2VA`) directing and prompt auditing.

Whenever the user asks to write, rewrite, or audit a MiniMax H3 prompt (especially `Ref2VA`), follow both skills strictly and output the required 6-section format (`subject_definitions`, `summary`, `retention_analysis`, `detailed_description`, `overall_soundscape`, `non_diegetic_music`).

## Running MiniMax H3 (Read First — Do Not Search Disk)
Always read `MINIMAX_H3_QUICK_RUN.md` before running or auditing any MiniMax H3 command. It has the exact verified paths (`suite_orchestrator.py`, Python env, ComfyUI, outputs, flags, and limits) so you never waste tokens searching the filesystem.

## Local Documentation
A read-only copy of the official MiniMax H3 documentation lives in `docs/Minimax H3/`:
- `docs/Minimax H3/README.md`
- `docs/Minimax H3/SHORTHAND.md`
- `docs/Minimax H3/VIDEO_PROMPT_WRITING_GUIDE_ref_en.md`
- `docs/Minimax H3/VIDEO_PROMPT_WRITING_GUIDE_base_en.md`
- `docs/Minimax H3/official/` (`local-deploy-h3.md`, `r2v-template.json`, `models.md`, etc.)

## Reference Images
Reference images stored in this folder can be inspected directly with `@filename` when launched with Vision enabled (`-WithVision`).
