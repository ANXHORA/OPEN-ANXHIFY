<div align="center">

<img src="Logo.png" alt="ANXHIFY" width="160" />

# OPEN ANXHIFY

### The open web player — listen in any browser, on PC or phone

[![License](https://img.shields.io/github/license/ANXHORA/OPEN-ANXHIFY?style=for-the-badge&labelColor=0d1117)](https://github.com/ANXHORA/OPEN-ANXHIFY/blob/main/LICENSE)
[![Downloads](https://img.shields.io/github/downloads/ANXHORA/OPEN-ANXHIFY/total?style=for-the-badge&labelColor=0d1117)](https://github.com/ANXHORA/OPEN-ANXHIFY/releases)

**Listen:** https://open.anxhify.anxhora.shop
**Download the app:** https://web.anxhify.anxhora.shop
**Open in the app:** https://anxhify.anxhora.shop

</div>

---

## The three doorways

| You want to… | Go to | What happens |
|---|---|---|
| **Listen now, in the browser** | **open.anxhify.anxhora.shop** | The OPEN ANXHIFY web player loads — no install, works on PC and mobile |
| **Download ANXHIFY** (Android / PC / TV) | **web.anxhify.anxhora.shop** | The download site — APKs, desktop builds, release notes |
| **Play in the app** | **anxhify.anxhora.shop** (share links) | If ANXHIFY is installed the app opens directly on the song; if not, the browser player takes over |

Shared song links always look like
`https://anxhify.anxhora.shop/song/<videoId>` — never a YouTube Music link.

## What is in this repository

| Path | What it is |
|---|---|
| `app/` | The OPEN ANXHIFY web player (React + Vite + TypeScript) — the thing served at open.anxhify.anxhora.shop |
| `extension/` | The browser extension (Chrome / Firefox, WXT) that lets the browser player reach your library |
| `shared/` | Shared protocol / types between app and extension |
| `desktop/` | Electron shell (ANXHIFY for PC) that wraps the same `app/` |
| `docs/` | Design notes and architecture |

## Run it locally

```bash
pnpm install
pnpm --filter @anxhify/app dev      # http://localhost:5173
pnpm --filter @anxhify/app build    # production bundle -> app/dist
pnpm --dir extension package        # chrome + firefox zips into app/public/downloads
```

Node 22+, pnpm 12 (via corepack). Copy `app/.env.example` to `app/.env.local` first.

## Disclaimer

ANXHIFY / OPEN ANXHIFY is an independent project by ANXHORA. It is not affiliated with,
endorsed by, or connected to YouTube, Google or Apple. Use it at your own discretion.

## Licence

GPL-3.0 — see [LICENSE](LICENSE). The project keeps the copyright notices of the open-source
code it builds on.
