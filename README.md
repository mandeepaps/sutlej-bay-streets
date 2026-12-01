# Sutlej Bay Streets

GTA-style open-world browser game for 2-4 players with a lobby and room codes, on Cloudflare Workers and Durable Objects.

**Live:** https://gta.itsmandeep.in

## Structure

- `public/` - the game (static files served by Workers Static Assets)
- `src/worker.js` - Worker + Durable Object that relays real-time room traffic over WebSockets
- `wrangler.jsonc` - Cloudflare Workers config

## Run and deploy

```bash
npx wrangler dev      # local preview
npx wrangler deploy   # deploy to Cloudflare
```

## Source note

This repository was exported from the live deployment on 2 December 2026. Front-end files are the exact files served at the live URL; the Worker source was recovered from the deployed source map. `wrangler.jsonc` was reconstructed, so confirm its settings before redeploying.

---

Built by **Mandeep Singh** - [itsmandeep.in](https://itsmandeep.in) · [lab.itsmandeep.in](https://lab.itsmandeep.in) · [Instagram](https://instagram.com/itsmandeep.in)
