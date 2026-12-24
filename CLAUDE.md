# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
pnpm dev          # next dev (Turbopack, root pinned in next.config.ts)
pnpm build        # next build
pnpm lint         # eslint (flat config, eslint-config-next core-web-vitals + typescript)
npx tsc --noEmit  # typecheck
pnpm test         # node:test on lib/**/*.test.ts (money formatting, Pipeline grouping and totals)
pnpm doop:check   # the platform's generated CSS, icons and colours still match reference/doop
pnpm doop:sync    # regenerate components/platform/{platform.css,tokens.css,icon-shapes.ts}
pnpm realtime:test # the realtime Worker on local workerd (realtime/test), needs port 8787 free
pnpm test:db      # requests and the outbox on a throwaway Postgres (test/db), needs Docker
pnpm blank help   # the control CLI (bin/blank.ts): db up/migrate/seed, requests, outbox, dead, redrive, tick, audit, crew, share, sign-in-link
pnpm blank:prod <command>  # the same against production's Neon database (scripts/blank-prod.sh); it prints which database first
pnpm db:generate  # write a migration from lib/db/schema.ts into lib/db/migrations
```

pnpm is the package manager. Tests live under `lib/` (`*.test.ts`), `test/db` and `realtime/test`. Both tsconfigs have `noUncheckedIndexedAccess` on.

The realtime Worker (`realtime/`, Effect + Alchemy) deploys with `pnpm realtime:deploy`, which reads its secrets from `realtime/.env.prod` (CONTACT_FORWARD_SECRET, TICK_URL, TICK_SECRET) and fails if that file is missing. Its minute cron calls the site's `/api/jobs/tick`; the site saves requests and sends the 09:00 digest itself. The /contact form posts to `app/api/contact/route.ts`, which runs Vercel BotID (`botid`, marked in `instrumentation-client.ts`), asks the Worker's `/admit` to charge the visitor's IP and hand over the Concierge's lines (CONTACT_FORWARD_SECRET, the same value on both sides), then saves the request, its client and a Pipeline project in one transaction (`lib/requests/save.ts`). BotID always says "human" in `next dev`.

## Database and jobs (M1)

- Postgres is Neon (free plan, connected through the Vercel Marketplace, so `DATABASE_URL` is in the project's env). Locally it is Docker: `pnpm blank db up` starts `blank-postgres` (Postgres 18 on 127.0.0.1:5432) and prints the `DATABASE_URL` for `.env.local`; `pnpm blank db seed` fills it with the Pipeline fixtures.
- Schema in `lib/db/schema.ts` (Drizzle, snake_case columns). `pnpm db:generate` writes migrations; every build runs them first (`scripts/migrate.ts`), so they must be expand then contract. Code reaches the database through the Effect service `Db` (`lib/db/db.ts`), on the one runtime in `lib/server/runtime.ts`.
- Jobs: the Worker's minute cron posts to `/api/jobs/tick`, signed with TICK_SECRET (`lib/jobs/signature.ts`). A tick enqueues what is due (`lib/jobs/due.ts`, the 09:00 IST digest) and drains the `outbox` table (`lib/jobs/outbox.ts`): retries at 1, 2, 4, 8 minutes, dead after 5, `pnpm blank redrive <id>` sends a dead job back.
- Sign-in (`lib/auth`): Better Auth in the app, tables `auth_*` in our Postgres, one method: a link emailed through Resend that works once for 15 minutes and leaves a 30-day session. Only an address on a `crew` row gets a link; any other address sees the same "check your email" and nothing is sent. Crew addresses are set with `pnpm blank crew email <id> <address>` (`pnpm blank:prod …` for production), never in a migration, because the repo is public. `proxy.ts` sends /admin and /c without a session cookie to `/sign-in?next=`; every /admin layout, page and route handler calls `requireCrew()` (`lib/auth/server.ts`), since a layout doesn't run again between pages, and a client who reaches /admin goes to /c.
- Client sign-in: a client's contact email (`client.contact_email`) signs in while one of their projects is shared (`project.shared_at`, set by the peek's Share with client, Cmd K, or `pnpm blank share <project> on --as <crew>`), and sees only the shared ones (`lib/db/portal.ts`). Sharing is per project because anyone can file a /contact request under a client's address. Unsharing their last shared project locks them out on their next request. The crew can open any project's /c ("View as client"). `pnpm blank sign-in-link <email>` prints a client's link too. Needs `BETTER_AUTH_SECRET`, and `BETTER_AUTH_URL` everywhere but previews, which use their branch URL. Locally without `RESEND_API_KEY` the link is printed in the dev server's log; `pnpm blank sign-in-link <email>` prints one for agents. Without `DATABASE_URL` in development there is no sign-in and /admin runs as Aryan on the fixtures.
- Pipeline edits: on Postgres the crew can take a project (I), set its owner (A), switch whose move it is (B), pause, close or reopen it, and share it with its client (peek More menu, Cmd K), on the selection when there is one. The rules are in `lib/projects/change.ts` (shared by the server and `useOptimistic`); `lib/projects/edit.ts` writes the project, an activity line and an `audit` row in one transaction, refusing an edit made against an older `rev` (the toast names who changed it). The server action is `app/(platform)/admin/pipeline/actions.ts`. `pnpm blank audit` lists the edits.
- `/admin` reads Postgres when `DATABASE_URL` is set, the fixtures otherwise; `?today=` in development always reads the fixtures (`lib/server/pipeline.ts`). The Inbox, the client side and invoices are still fixtures, and fixture pages are read-only.

## Platform (`/admin`, `/c`)

The crew dashboard and the client dashboard, built from the Doop canvas pinned in `reference/doop` (see its README). The direction is `DIRECTION.md`.

- Routes: `app/(platform)/` holds `/admin` and `/c`, the client's pages (C2 Project, and its Proposal, Invoices, Monthly costs and Change sub-pages). The marketing site is `app/(site)/`, which adds Lenis, the cursor synth and the visitor cursors; the platform sits outside it. /admin is behind crew sign-in, /c behind client sign-in (see Database and jobs). On Postgres `/c` opens the client's most recently shared project and shows what is stored (where it stands, their request, the nine steps); the sub-pages are not found until M2 to M4 store what they show. The fixtures (Priya at Lumen, every sub-page) show only in development, with no database or a pinned `?today=` (`lib/platform/gate.ts`).
- Tokens: Doop colours point at the site's own tokens in `app/globals.css` (`--color-ground: var(--color-noir)`), so a hex lives once. Doop's sizes, radii and weights are generated into `components/platform/tokens.css` under `.pf`, so Tailwind's own `--text-base` on the site is unchanged.
- Components: `components/platform/platform.css` is every Doop component's CSS verbatim, generated by `scripts/doop-sync.mjs` and scoped by `[data-pf="Name"]`. Do not edit it. Overrides go in `components/platform/motion.css`; page structure in `shell.css`.
- Motion: every duration, distance, delay and spring is in `lib/platform/motion.ts` and reaches CSS as `--m-*` custom properties. Transform and opacity only, and the phone sheet's clip; reduced motion removes distance and scale. On a phone a peek or the list of pages is `morph-sheet.tsx`: what you press grows into it and it follows the finger; don't use a stock drawer. `pipeline/use-list-motion.ts` moves rows when the data changes them. A list's cursor is one element (`cursor.tsx`) that travels between rows; `useSwap` there brings in what a panel shows next. The right-hand column (`side-panel.tsx`: the peek, an Inbox thread, a client's details) is closed until something opens it.
- Keys: a page's shortcuts go through `useKey` (`components/platform/use-key.ts`), never `useHotkeys` directly, so the letter after G and an open menu can't also trigger them. Add new ones to `admin/shortcuts.tsx` (the `?` list).
- Pipeline edits go through `pipeline/use-edits.ts`, which sends them one at a time per project; the toast offers Undo (Cmd Z). The list refreshes every 20 seconds and when the tab comes back. CSS transitions for simple state changes (`motion.css`); Motion (motion.dev, the `motion` package, `motion/react` in components) for enters and exits (`AnimatePresence`), layout moves, springs and drags, with durations taken from `lib/platform/motion.ts` and `useReducedMotion` honoured.
- Look: Linear is the model for structure and behaviour (keyboard first, properties column, Cmd K, views), not for colour. Colours are Blank's tokens in `app/globals.css`: noir `#0e0e0e` ground, tile `#141414` surface, white ink with the muted and faint tones, the heat tones only for state. No lavender accent. No hairline borders on panels or cards, which Linear uses; spacing separates them, and inputs alone get an edge (`--color-field-edge`).
- Graphs: reuse the `components/mdxcn/graph-*` family (already on Motion, `graph-frame/graph-motion.ts`, and the `--graph-*` tokens) before drawing a new chart; the platform's own charts are `components/platform/charts.tsx`. Shortwave's in-app analytics is the reference for how a platform graph reads.
- UI skills, in `.claude/skills` and pinned in `skills-lock.json` (Emil Kowalski's set, Jakub Krehel's `better-*` set, ibelick's `improve-ui`): `animate`, `better-motion` or `choreograph` to build motion; `review-animations` before shipping it; `better-interface` or `interface-review` to review a screen or a diff; `improve-ui` for an audit plan; `break-ui` for worst-case data. Their defaults give way to the rules above where they disagree (borders, colours, durations).
- Command menu: Cmd K or Ctrl K, or the sidebar's search button (`components/platform/command-menu.tsx`, mounted in the /admin layout). Global groups (go to, clients, invoices) are built on the server in `lib/platform/fixtures/commands.ts`; a page adds its own group with `useRegisterPageCommands` (`lib/platform/page-commands.ts`) and runs those commands itself. Search is `searchCommands` in `lib/platform/commands.ts`, which has tests.
- Invoices: tax, TDS and the amount in words are computed in `lib/platform/invoice.ts` from the client's kind and state (research in `reference/invoicing.md`). The PDF is `lib/platform/pdf/invoice-document.tsx` (`@react-pdf/renderer`), with its fonts in `lib/platform/pdf/fonts`. Route handlers skip the layouts, so the /admin one calls `requireCrew()`; the /c one serves the fixtures only, so it is not found outside development (`lib/platform/gate.ts`).
- Data: the Pipeline reads Postgres when there is one (see Database and jobs); the Inbox reads `lib/platform/fixtures/`. Pipeline edits are saved (see Database and jobs); the other writes go to `lib/platform/fake-server.ts`, which only waits a round trip, so optimistic UI has a confirmation to wait on; nothing survives a reload. Money is integer paise; `lib/platform/format.ts` is the only place that turns it into rupees.
- Dev: `/admin/pipeline?today=2026-12-02` and `/admin/inbox?now=2026-12-02T11:00` pin the fixtures to the moment the Doop frames show, for comparing against them. `/admin/pipeline?peek=<id>` opens one project. `/admin/clients/lumen-clinics?today=2026-12-02` is the Client page as the Doop frame "A3 Client" shows it; add `&tab=proposal`, `work` or `money` for the other tabs. `/admin/clients/lumen-clinics/invoices/INV-25-26-014?today=2026-12-02` is an invoice as a PDF. `/c?today=2026-12-02` is the client's side as the C2 to C7 frames show it.

## State

Clean Next.js 16 App Router + React 19 + Tailwind v4 base, ahead of a full revamp (logo, colour scheme, concept). The previous site (Aino-grid port, case studies, WebGL heroes, SVG editor) lives at commit `f8bc4c6`. Recover assets or code from there with `git show f8bc4c6:<path>`.

- `app/globals.css` holds Tailwind v4 CSS-first config. There is no `tailwind.config.*`. No palette or fonts are defined yet.
- shadcn is configured in `components.json`: style `base-nova`, `@base-ui/react` primitives (not Radix), lucide icons, and the `@compronents` registry (needs `BLANK_REGISTRY_TOKEN`). `lib/utils.ts` exports `cn`. The CLI installs component dependencies on `add`.
- `public/team/` holds the two founder photos, the only asset kept from the old site.
- `metadataBase` in `app/layout.tsx` is `https://blankinterfaces.com`.

## Repo notes

- `.claude/skills/userinterface-wiki` is a symlink into `.agents/skills/userinterface-wiki`, pinned by hash in `skills-lock.json`. Treat those files as vendored.
