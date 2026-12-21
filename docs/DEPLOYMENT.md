# Deploying TAPP (for later)

Hosting is planned for Netlify. Do the database steps in `docs/DATABASE_TODO.md` first.

## 1. Netlify site

1. New site → import the GitHub repo → branch `main`.
2. Build command `npm run build`, publish directory `.next`. Netlify detects Next.js and
   adds its runtime automatically; no `netlify.toml` is required.
3. Node version: 22 (set in `.nvmrc` and `package.json` engines).

## 2. Environment variables

Set these in *Site configuration → Environment variables* (see `.env.example`):

| Name | Scope | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Builds + runtime | Also used to build the Content-Security-Policy, so set it **before** the first build |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Builds + runtime | |
| `SUPABASE_SERVICE_ROLE_KEY` | Runtime only, secret | Never prefix with `NEXT_PUBLIC_` |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Builds + runtime | `npx web-push generate-vapid-keys` |
| `VAPID_PRIVATE_KEY` | Runtime only, secret | |
| `VAPID_SUBJECT` | Runtime | `mailto:` address for the push service |

If the Supabase values are missing, every page returns a 503 "not configured" message
rather than running without sign-in.

## 3. Supabase settings

- *Authentication → URL configuration*: set the Site URL to the Netlify domain.
- Turn off public sign-ups: accounts are created by the super admin in TAPP.
- Turn on Realtime for the tables listed in `docs/DATABASE_TODO.md`.

## 4. After the first deploy

- [ ] Sign in with each role and run the QA script in `docs/TESTING.md`.
- [ ] Check the response headers include `Content-Security-Policy` and `Strict-Transport-Security`.
- [ ] Install TAPP to a phone's home screen. It should open full screen with the red theme.
- [ ] Confirm `/dev/preview/admin-overview` returns 404.
- [ ] Send a test push from Notifications.

## Rolling back

Netlify keeps every deploy. *Deploys → pick the previous one → Publish deploy*.
Database migrations do not roll back with it, so keep them additive (add columns; don't drop them).
