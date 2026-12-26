# Spezio

[![Unit Tests](https://github.com/aurmartin/spezio/actions/workflows/ci.yml/badge.svg)](https://github.com/aurmartin/spezio/actions/workflows/ci.yml) [![codecov](https://codecov.io/gh/aurmartin/spezio/graph/badge.svg?token=HMW2DSCAOV)](https://codecov.io/gh/aurmartin/spezio)

A local-first, AI-powered expense splitting app that works offline. Built with React Native and Expo.

## Screenshots

<p align="center">
  <img src="assets/images/screenshots/1-group.png" alt="Expenses of a group" width="160" />
  <img src="assets/images/screenshots/2-receipt-split.png" alt="A receipt split item by item" width="160" />
  <img src="assets/images/screenshots/3-reimbursements.png" alt="Balances and reimbursements" width="160" />
  <img src="assets/images/screenshots/4-expense.png" alt="An expense split equally" width="160" />
  <img src="assets/images/screenshots/5-groups.png" alt="List of groups" width="160" />
</p>

## Features

- 💡 **Smart Scanning**: AI-powered receipt scanning that automatically detects items
- ⚡ **Local first**: Split expenses anytime, anywhere - no internet required
- 👥 **Group Friendly**: Create unlimited groups for trips, roommates, or events
- 💸 **Flexible Splitting**: Split bills equally, by percentage, or custom amounts
- 🔄 **Real-time Sync**: Instantly sync expenses between devices using WebSocket

## Tech Stack

- React Native with Expo
- SQLite for local storage
- Supabase for remote storage
- Google Generative AI for receipt scanning

## Node.js and npm

Run `mise install --locked` from the repository root to install the Node.js and npm versions used by CI. The version ranges live in `mise.toml` and the exact versions in `mise.lock`. Run `mise lock --bump` to update the lockfile within those ranges.

From the repository root, run `npm run build:server -- -t spezio-server` to build the server image locally.

## Invitation links

Sharing a group sends a link to a page of the server, which opens the app or helps install it. Set `IOS_INSTALL_URL` and `ANDROID_INSTALL_URL` on the server to show the install buttons: a button without a URL is hidden.

## Local development with Supabase

In development the app talks to a local Supabase stack: `.env.development` points `SUPABASE_URL` and `SUPABASE_ANON_KEY` at it. It needs Docker. The schema comes from `supabase/migrations`, so the local database always matches the versioned schema.

```bash
npm run db:start     # start the local stack and apply the migrations
npm run ios          # build and run the app as usual
npm run db:login     # sign in as dev@spezio.local in the booted iOS simulator
```

- `npm run db:login -- [email] [simulator]` creates the user if needed, signs in with a magic link token through the admin API and opens the app with that session, so no email is sent. Pass a simulator name or UDID when several are booted. Signing in from the app's login screen does not work locally: auth emails go through the hosted SMTP settings in `supabase/config.toml`.
- `npm run db:offline` / `npm run db:online` stop and restart the local API gateway, which cuts every simulator off the backend at once. Local writes stay in the sync queue and are sent once the backend is back.
- `npm run db:reset` recreates the local database from the migrations. `npm run db:stop` stops the stack.
- Receipt scanning goes through `SERVER_URL`, which checks sessions against the hosted project, so it does not work with a local session.

### Testing sync with two simulators

1. Boot two simulators and install the dev build on both, for example `npm run ios -- --device "iPhone 17"` then `npm run ios -- --device "iPhone 17 Pro"`.
2. Sign in as two users: `npm run db:login -- alice@spezio.local "iPhone 17"` and `npm run db:login -- bob@spezio.local "iPhone 17 Pro"`.
3. Create a group on the first one, then open the share link on the second, or run `xcrun simctl openurl "iPhone 17 Pro" "spezio-dev://protected/groups/<group id>/import"`.
4. Use `npm run db:offline`, make changes on both, then `npm run db:online`. Pull to refresh on the group screen to fetch what the other device sent while its realtime connection was down.

## License

Spezio's app and server source code are licensed under the [Mozilla Public License 2.0](LICENSE).

The Spezio logo and app icon are excluded from this license. No trademark rights to the Spezio name are granted.
