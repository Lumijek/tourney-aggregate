# Poker Tournament Dashboard

A multi-site poker tournament dashboard that pulls tournaments into one clean interface with filters, sorting, and a dark-mode UI.

Current site coverage:

- CoinPoker
- ACR
- Massiv Union
- Ignition
- BetOnline

## Run locally

```bash
cd /Users/aayush/Documents/Codex/2026-04-17-i-want-to-create-a-program
npm start
```

Then open [http://127.0.0.1:3030](http://127.0.0.1:3030).

## Deploy Fast On Render

This repo is set up to deploy as a simple Node web service on [Render](https://render.com/docs/free), which currently supports free web services for hobby/testing use.

Steps:

1. Push this folder to a GitHub repo.
2. Sign in to [Render](https://render.com/).
3. Click `New` -> `Blueprint`.
4. Select your GitHub repo.
5. Render will detect [`render.yaml`](/Users/aayush/Documents/Codex/2026-04-17-i-want-to-create-a-program/render.yaml) and create the service automatically.

After deploy, Render will give you a public URL for the dashboard.

## Notes

- The server binds to `0.0.0.0` and respects `PORT`, so it works in local and hosted environments.
- CoinPoker, ACR, and Massiv Union are the main live sources right now.
- Ignition and BetOnline can stay on fallback data until you wire their real feeds later.
