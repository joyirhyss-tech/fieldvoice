# FieldVoices

**Turns feedback into themes, themes into shared action, and shared action into trust.**

Live: [fieldvoices.netlify.app](https://fieldvoices.netlify.app)

## What It Does

FieldVoices is the missing layer between collecting feedback and acting on it. Nonprofits drown in surveys from funders, compliance bodies, staff, and communities - but no tool connects what people say to what happens next. FieldVoices does.

- **My Impact Plan** - AI-synthesized, prioritized action items from survey themes, anonymous feedback, and KPIs
- **Be Heard** - Anonymous feedback with visible accountability: Received -> Under Review -> Action Taken
- **Create Survey** - 4-step wizard grounded in your own policies and documents
- **The Ripple** - A 60-second breathing exercise before acting on urgent items
- **Shared Impact** - Mission metrics, voice health, and time saved in one view

## Tech Stack

- **Next.js 16** + **React 19** + **TypeScript**
- **Tailwind CSS v4**
- **Supabase**
- **Netlify**

## Local Setup

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Environment Variables

Required:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`

Optional:
- `NEXT_PUBLIC_SURVEY_RESPONSE_BASE_URL` (recommended for production share links)
- `NEXT_PUBLIC_SURVEY_RESPONSE_PATH` (defaults to `/s`)
- `NEXT_PUBLIC_ALLOW_FALLBACK_SHARE_URLS` (default `false`)
- `NEXT_PUBLIC_ALLOW_PLACEHOLDER_UPLOADS` (default `false`)

## Production Safety Notes

- Share links are disabled in production unless response-link configuration is explicit.
- Placeholder document uploads are disabled in production unless explicitly enabled.

## Quality Gate

Run before each production deploy:

```bash
npm run check:release
```

This runs:
- `npm run lint:src`
- `npm run build`

## Release Checklist

1. Pull latest mainline code and install dependencies.
2. Configure production env vars in Netlify.
3. Run `npm run check:release`.
4. Smoke test: connect flow, survey push, Be Heard submit, dashboard views.
5. Deploy to Netlify and verify key flows in production URL.
6. Rollback plan: if smoke checks fail, restore previous Netlify deploy immediately.

## Built By

AIdedEQ - Mission2Impact Library

Built in 48 hours for the Sabrina Ramonov + Marcin Teodoru AI Hackathon, March 2026.
