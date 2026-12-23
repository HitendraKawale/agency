# Doop pull

Pinned from the canvas "blank platform — dashboards" (`5WoRRzCUl8`, https://doop.design/c/5WoRRzCUl8) on 2026-12-04, through the claude.ai Doop connector. The frames were last edited on the canvas on 2 Dec. This folder is the source of truth for the platform build. Do not edit it by hand; pull again.

| File | What it is |
|---|---|
| `tokens.css` | `get_tokens` as CSS: every token, plus the mono theme's differences |
| `components.json` | the 36 components: id, props signature, when to use |
| `components/<Name>.css` and `.html` | each component's CSS as Doop scopes it, and one rendered instance |
| `frames/A1-inbox.*`, `A2-pipeline.*`, `A2-pipeline-favicons-display.*`, `C2-project.*` | `get_frame` with components expanded: `.html` is the rendered markup with its CSS, `.json` is the frame's metadata and instances |
| `frames/A3-client.*` | A3 Client (Overview), designed on 5 Dec after C2, expanded like A1 and A2; `.png` is the Doop render at 1440 by 900 |
| `frames/A3-post-update.png` | A3 with Post update open (U), the properties column only, 376 by 900 (`get_frame_screenshot`). The frame draws the panel 8px right of where A3 puts it, so the build is cropped from x 1056 |
| `frames/A3-lifecycle.png`, `A3-scope.png`, `A3-estimate.png`, `A3-money.png`, `A3-work.png` | the A3 sections designed on 5 Dec, each 824px wide (the Client page's body column, 40px padding): the nine lifecycle steps, the scope (services and non-negotiables), the estimate, the Money tab and the Work tab (`get_frame_screenshot`) |
| `frames/C2-project.png`, `C4-proposal.png`, `C5-invoices.png`, `C6-costs.png`, `C7-change.png` | the client's pages at 390px (`get_frame_screenshot`). C2 was redrawn on 5 Dec to match A3's data and gained the nine steps; `C2-project.html` is the 4 Dec pull and is older than the png |
| `frames/A4-command-menu.png` | the command menu (Cmd K) on Lumen's client page with nothing typed, 760 by 660; the panel is 640 wide at (60, 48) |
| `frames/invoice-pdf.png` | the invoice PDF on the Documents page, A4 at 96 dpi (794 by 1123), Golden Canon margins |
| `frames/A1-inbox.png` | the Doop render of A1 at 1440 by 900 (`get_frame_screenshot`), pinned because the public image endpoint returned 503 |
| `frames/C3-compare.html`, `C15-messages.html` | the same frames in short form: components stay as `<doop-use>`, and their CSS and markup are in `components/` |

`ChangeLine` appears only in C3, so its CSS and sample were written from the expanded C3 result, not extracted from a frame.

## Checks

- `pnpm doop:check` regenerates `components/platform/platform.css`, `tokens.css` and `icon-shapes.ts` from this folder and fails if they differ, then resolves every `--color-*` in `app/globals.css` against `tokens.css`.
- A1 was compared with `frames/A1-inbox.png` on the frame's moment (`/admin/inbox?now=2026-12-02T11:00`, development only): list region RMSE 0.014, thread 0.033, composer 0.058 (the send button is dimmed while the field is empty).
- A3 was compared with `frames/A3-client.png` on the frame's date (`/admin/clients/lumen-clinics?today=2026-12-02`, development only): sidebar RMSE 0.0099, body 0.016, properties column 0.027, header 0.018 with Post update in it.
- A3 Post update was compared with `frames/A3-post-update.png`, composer open, At risk, the frame's note typed in: composer RMSE 0.031, properties 0.045 (the referrer chip), latest update 0.079 and timeline 0.023. The rest is text antialiasing: 1.4% of the latest update's pixels differ by more than 10%.
- The A3 sections were compared with their frames, each crop taken from the page body at (272, 84) against the frame at (40, 28), on the frame's date: lifecycle RMSE 0.029 (the section starts on a half pixel, so 1px lower), scope 0.038 and 0.044, estimate 0.035, Money 0.031, Work 0.021.
- The invoice PDF was rendered at 96 dpi (`magick -density 96`) and compared with `frames/invoice-pdf.png`. Its layout boxes match the frame's (`pdftotext -bbox` against `inspect_frame`: title at 198px, meta at 249px). Region RMSE is 0.06 to 0.18 because ghostscript rasterises text differently from Chrome; the title region differs on purpose (below).
- The client's pages were compared at 390px with full-page captures on the frame's date (`/c/lumen-clinics?today=2026-12-02` and its sub-pages): C2 RMSE 0.025, C4 Proposal 0.041, C5 Invoices 0.030, C6 Monthly costs 0.021, C7 Change 0.030.
- The command menu was compared on Lumen's client page at 1440 by 900, the panel cropped at (400, 108) against the frame's at (60, 48): RMSE 0.023.
- A2 was compared with the Doop frame images at 1440 by 900 (`https://doop.design/i/<id>.png?scale=1`) with `magick compare`, region by region, on the frame's date (`/admin/pipeline?today=2026-12-02`, development only).

## Where the build departs from the frames

Left out because there is nothing behind them yet: the sidebar search and plus buttons, Inbox and Social counts, the header's filter and board toggle, the Layout (List or Board) control and "Make default for crew" in Display options, Manual ordering, "Nudge" in the peek.
A1 leaves out Spam's 30-day expiry; the thread's "more" button holds Mark as spam. On stored requests A1 has no reply clock and no P or F until proposals exist. The New request and Contact forms have no frame: they are drawn on "A8 Record payment" (`OqtG4HQriu`) with Field, Select and Button. The empty Pipeline (`xAp8wjeG9q`) leaves WhatsApp and email out of its sentence, because only the contact form files requests on its own. P and F pick their basis from a menu of the accepted proposal's lines, built from the existing menu styling, because the canvas has no picker yet. Taking an item (I) starts a 4-hour clock; working hours are not modelled.
A3: the Source chip names the referrer, as the peek does; activity dates read "Yesterday" the way the peek's do. WaitingCard's `tone="crew"` was added on the canvas for A3. The UpdateComposer note grows with what is written (the frame shows four lines), and below 768px the Client page's tabs take their own row so More and Post update stay on screen.
Changed: owner initials follow the crew in `content/people.ts` (MK for Mayank, HK for Hitendra) where the frame has MS and HS. The live pulse, selected tone and toggle fade by overlay opacity, not by a colour animation (see `components/platform/motion.css`).
A3's Paid figure is now worked out from the invoices (₹1,36,880 of ₹6,84,400), and the A3 frames were edited to match. The invoice PDF says "Sample tax invoice" while the issuer details in `lib/platform/fixtures/invoices.ts` are the usual example GSTIN, LUT and bank details (`sample: true`); with Blank's real details it says "Tax invoice", as the frame does. The PDF's fonts are files in `lib/platform/pdf/fonts` (Geist and Geist Mono from the `geist` package 1.9.2, Fraunces 400 and 600 from `@fontsource/fraunces` 5.3.0, both OFL), because react-pdf cannot read the WOFF2 that next/font serves. On a phone the Work tab keeps only a chip that waits on someone, and the estimator stacks its fields above the result.
The client's Pay buttons open the invoice PDF, which carries the bank and UPI details; there is no payment gateway yet. Upload photos, Accept the change and Change the address show their result at once and confirm through the fake server, like the crew's sends. On a screen wider than a phone the client's column is 600px, centred.
The command menu sits at max(48px, 12vh) from the top, not the frame's 48px, so on a tall window it opens nearer the middle; its list is capped at 480px or what the window has room for. The sidebar's search button now opens it (the plus button is still left out). A phone has no way to open it yet.
