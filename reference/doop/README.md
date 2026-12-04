# Doop pull

Pinned from the canvas "blank platform — dashboards" (`5WoRRzCUl8`, https://doop.design/c/5WoRRzCUl8) on 2026-12-04, through the claude.ai Doop connector. The frames were last edited on the canvas on 2 Dec. This folder is the source of truth for the platform build. Do not edit it by hand; pull again.

| File | What it is |
|---|---|
| `tokens.css` | `get_tokens` as CSS: every token, plus the mono theme's differences |
| `components.json` | the 28 components: id, props signature, when to use |
| `components/<Name>.css` and `.html` | each component's CSS as Doop scopes it, and one rendered instance |
| `frames/A1-inbox.*`, `A2-pipeline.*`, `A2-pipeline-favicons-display.*`, `C2-project.*` | `get_frame` with components expanded: `.html` is the rendered markup with its CSS, `.json` is the frame's metadata and instances |
| `frames/A1-inbox.png` | the Doop render of A1 at 1440 by 900 (`get_frame_screenshot`), pinned because the public image endpoint returned 503 |
| `frames/C3-compare.html`, `C15-messages.html` | the same frames in short form: components stay as `<doop-use>`, and their CSS and markup are in `components/` |

`ChangeLine` appears only in C3, so its CSS and sample were written from the expanded C3 result, not extracted from a frame.

## Checks

- `pnpm doop:check` regenerates `components/platform/platform.css`, `tokens.css` and `icon-shapes.ts` from this folder and fails if they differ, then resolves every `--color-*` in `app/globals.css` against `tokens.css`.
- A1 was compared with `frames/A1-inbox.png` on the frame's moment (`/admin/inbox?now=2026-12-02T11:00`, development only): list region RMSE 0.014, thread 0.033, composer 0.058 (the send button is dimmed while the field is empty).
- A2 was compared with the Doop frame images at 1440 by 900 (`https://doop.design/i/<id>.png?scale=1`) with `magick compare`, region by region, on the frame's date (`/admin/pipeline?today=2026-12-02`, development only).

## Where the build departs from the frames

Left out because there is nothing behind them yet: the sidebar search and plus buttons, Inbox and Social counts, the header's filter, board toggle and New request button, the Layout (List or Board) control and "Make default for crew" in Display options, Manual ordering, "Nudge" in the peek.
A1 leaves out the thread's "more" button and Spam's 30-day expiry. P and F pick their basis from a menu of the accepted proposal's lines, built from the existing menu styling, because the canvas has no picker yet. Taking an item (I) starts a 4-hour clock; working hours are not modelled.
Changed: owner initials follow the crew in `content/people.ts` (MK for Mayank, HK for Hitendra) where the frame has MS and HS. The live pulse, selected tone and toggle fade by overlay opacity, not by a colour animation (see `components/platform/motion.css`).
