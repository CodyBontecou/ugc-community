# Mobile app

`apps/mobile` is the iOS and Android app: Expo (React Native, expo-router), one codebase, bundle id and package
`community.ugc`, URL scheme `ugccommunity`. It has its own `package.json` and npm lockfile; the site's pnpm install, lint,
type check and build leave it out.

## How it fits with the site

- **Reads** go to `/api/app/v1/*` (`lib/app-api/handler.ts`). The response types are in `lib/app-api/contract.ts`, which
  the app imports, so a change that breaks the app fails its type check. Versions already on people's phones keep calling
  the same URLs: add fields, don't rename or remove them, and use a new version for anything incompatible.
- **Writes** go to the site's own routes (`/api/job-board/*`, `/api/account/role`), so rules, limits and emails are the
  same on both.
- **Shared code**: `@site/*` in the app is the site's `lib/`. Only import modules that are safe in a browser (wording, pay,
  tags, listing states). `apps/mobile/metro.config.js` resolves their packages from the app's own `node_modules`.
- **Design**: `apps/mobile/src/theme.ts` holds the site's tokens by the same names. `npm test` fails when a color differs
  from `app/globals.css`.

## Posting and editing a job

`lib/job-board/post-form.ts` is the job form's shared half: field names, wording, and the submission built from them. The
website and the app both use it, and both save the same account draft, so a job started on one can be finished on the
other. `GET /api/app/v1/post-job` returns what the form opens with (a draft, an old listing, our questions, or an edit).

## Pages with fields

Use `FormPage` (`src/ui/form-page.tsx`), not a bare `ScrollView`: with the system's own header inset, opening the keyboard
on iOS slides the first field under the header.

## Sign-in

The app emails a 6-digit code (better-auth `emailOTP`: 5 minutes, 3 tries, stored hashed) and keeps the session token in
the iOS Keychain or Android Keystore. It sends the token as `Authorization: Bearer`, which better-auth's `bearer` plugin
accepts only when signed. The site keeps its magic links and cookies. Signing out ends that session on the server.

## Not in the app

- **Admin** stays on the web.
- The availability calendar, custom page, verified work, invites, alerts, company pages, guides, reports and social sign-in
  are on the web for now.
- **Payments**: the app doesn't sell or link to Featured or Boost. The stores require in-app purchase for them.

## Running it

```sh
cp .env.example .env.local            # NEXT_PUBLIC_APP_URL and BETTER_AUTH_URL = http://localhost:3100
pnpm exec wrangler d1 migrations apply JOB_BOARD --local && pnpm db:seed:local
pnpm exec next dev -p 3100
cd apps/mobile && npm ci
EXPO_PUBLIC_SITE_URL=http://localhost:3100 npx expo run:ios      # or run:android, with ANDROID_HOME set
```

On an Android emulator, run `adb reverse tcp:3100 tcp:3100` too. Without `EXPO_PUBLIC_SITE_URL` the app talks to
production. A simulator build needs signing (ad hoc is enough); without it the session can't be saved to the Keychain and
lasts until the app closes.

Local email isn't sent: the code is in the newest file in `.wrangler/tmp/email`.

## Checks

- `.github/workflows/mobile.yml`: types, tests and both bundles on pull requests that touch the app or `lib/`.
- `.argent/e2e/mobile-*.yaml`: the brand and creator journeys on a device. Seed first, then
  `argent e2e run mobile-brand-listings --platform ios --device <id>`.
