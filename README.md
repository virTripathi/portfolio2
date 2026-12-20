# Portfolio Monorepo

A configurable, content-driven portfolio website.

- **Frontend** (`apps/web`): Next.js 15 (App Router) + TypeScript + Tailwind CSS, with an interactive **three.js** hero (`@react-three/fiber` + `drei`) and **framer-motion** animations.
- **Backend** (`apps/api`): a thin **NestJS 11** API for the contact form (validated + rate-limited email) and a cached GitHub-stats proxy.
- **Shared packages**: `packages/content` (all site content as typed config) and `packages/types` (shared TypeScript types).

Everything you see on the site is driven by one file - [`packages/content/src/site.config.ts`](packages/content/src/site.config.ts). Edit it to update content; no component changes needed.

## Architecture

```
portfolio2/
├─ apps/
│  ├─ web/        # Next.js frontend (port 3000)
│  └─ api/        # NestJS API     (port 4000)
├─ packages/
│  ├─ content/    # site.config.ts — the single source of truth
│  └─ types/      # shared interfaces (imported by web + api)
├─ turbo.json     # task pipeline
└─ package.json   # npm workspaces + scripts
```

The web app imports content/types directly (compiled via `transpilePackages`). The API loads shared validation limits from the compiled types workspace. Its build script compiles that workspace first.

## Prerequisites

- Node.js >= 22.14
- npm >= 10

## Getting started

```bash
# 1. Install all workspaces
npm ci

# 2. Set up env files
cp apps/web/.env.example apps/web/.env.local
cp apps/api/.env.example apps/api/.env

# 3. Run both apps together (Turborepo)
npm run dev
```

- Web: http://localhost:3000
- API: http://localhost:4000 (health check at `/health`)

Run a single app instead:

```bash
npm run dev -w @portfolio/web
npm run dev -w @portfolio/api
```

## Editing content (the configurable part)

Open [`packages/content/src/site.config.ts`](packages/content/src/site.config.ts). It is fully typed against `packages/types`, so your editor will guide you.

- `profile` — name, role, tagline, summary, contact details, social links, resume URL.
- `experience[]`, `projects[]`, `skills[]`, `writings[]`, `education[]` — list-based sections.
- `theme` — `accent`, `accentSecondary`, `background` colors (drive CSS variables).
- `features` — toggles:
  - `three` — enable/disable the 3D hero (falls back to a CSS gradient).
  - `contactForm` — show the contact form and call the API.
  - `githubStats` — show the live GitHub widget.
  - `sections.*` — show/hide individual sections (also removes them from the nav).
- `githubUsername` — used by the GitHub stats widget.

Set `profile.resumeUrl` to a publicly readable résumé URL. Empty writing lists and disabled sections are omitted from navigation.

## Environment variables

**Web** (`apps/web/.env.local`)

| Var | Description |
| --- | --- |
| `NEXT_PUBLIC_API_URL` | Required API origin for production builds. Development defaults to `http://localhost:4000`. |

**API** (`apps/api/.env`)

| Var | Description |
| --- | --- |
| `PORT` | API port (default `4000`). |
| `CORS_ORIGINS` | Comma-separated allowed origins. |
| `RESEND_API_KEY` | Takes priority. Set both CONTACT values and use an authorized sender. Leave blank for SMTP. |
| `SMTP_HOST/PORT/SECURE/USER/PASS` | SMTP with TLS required. Use 465 with secure true or 587 with STARTTLS. Missing configuration skips delivery in development and returns 503 otherwise. |
| `CONTACT_TO` / `CONTACT_FROM` | Recipient / sender for contact emails. |
| `GITHUB_TOKEN` | Optional token to raise the GitHub API rate limit. |

## Useful scripts

```bash
npm run dev         # run web + api in watch mode
npm run build       # build all workspaces
npm run typecheck   # type-check all workspaces
npm run lint        # lint
npm run format      # prettier --write
```

## Deployment

- **Web → Vercel**: set the project root to `apps/web` (or use the monorepo preset). Set `NEXT_PUBLIC_API_URL` to your deployed API URL.
- **API → Render / Fly / Railway / VPS**: build with `npm run build -w @portfolio/api`, run `node apps/api/dist/main.js`, and set the env vars above (especially `CORS_ORIGINS` to your web origin).
- **Docker (both)**: `docker compose up --build` brings up web (3000) and api (4000). Pass Resend or SMTP and GitHub secrets via your shell environment or an `.env` file next to `docker-compose.yml`.

## Regression checks

From the repository root on Node 22.14 or later, install the locked dependencies and run the local release checks.

```sh
npm ci
npx playwright install chromium
NEXT_PUBLIC_API_URL=http://127.0.0.1:4187 npm run check
npm audit --omit=dev
```

Set `CHROME_CHANNEL=chrome` to use an installed Chrome instead of downloading Chromium. The browser suite starts the production web build on loopback port 3187 and a separate compiled Nest API on 4187. It uses simulated GitHub and email providers. Rebuild with the deployment API origin before publishing. Run `npm test` separately for service tests.

For production, use an HTTPS API origin and allow the web origin in `CORS_ORIGINS`. Compose accepts both values from the shell. Set one mail provider and confirm receipt in a staging inbox. The API warns on incomplete configuration. The GitHub widget links to the profile when totals are unavailable or exceed five pages of 100 repositories. Rate counters remain local to one process. Review the report-only content policy in the browser console on staging before enforcement.
