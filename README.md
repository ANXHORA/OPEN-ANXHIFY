<div align="center">

<img src="Logo.png" alt="ANXHIFY" width="140" />

# OPEN ANXHIFY

<a href="https://open.anxhify.anxhora.shop">
  <img src="https://readme-typing-svg.demolab.com?font=Plus+Jakarta+Sans&weight=800&size=26&pause=1200&color=C6FF4D&center=true&vCenter=true&width=620&lines=Music%2C+made+liquid.;Listen+in+any+browser.;PC+%C2%B7+macOS+%C2%B7+Linux+%C2%B7+Android+%C2%B7+iOS;No+install.+No+account+needed+to+play." alt="OPEN ANXHIFY" />
</a>

<p>
  <a href="https://open.anxhify.anxhora.shop"><img src="https://img.shields.io/badge/LISTEN-open.anxhify.anxhora.shop-C6FF4D?style=for-the-badge&labelColor=0d1117" alt="Listen"></a>
  <a href="https://web.anxhify.anxhora.shop"><img src="https://img.shields.io/badge/DOWNLOAD-web.anxhify.anxhora.shop-0d1117?style=for-the-badge" alt="Download"></a>
  <a href="https://github.com/ANXHORA/anxhify-releases/releases"><img src="https://img.shields.io/badge/RELEASES-anxhify--releases-0d1117?style=for-the-badge&logo=github" alt="Releases"></a>
</p>

<p>
  <img src="https://img.shields.io/github/v/release/ANXHORA/anxhify-releases?style=for-the-badge&label=latest&labelColor=0d1117&color=C6FF4D" alt="Latest release">
  <img src="https://img.shields.io/github/downloads/ANXHORA/anxhify-releases/total?style=for-the-badge&label=downloads&labelColor=0d1117" alt="Downloads">
  <img src="https://img.shields.io/github/license/ANXHORA/OPEN-ANXHIFY?style=for-the-badge&labelColor=0d1117" alt="License">
  <img src="https://img.shields.io/github/last-commit/ANXHORA/OPEN-ANXHIFY/main?style=for-the-badge&labelColor=0d1117" alt="Last commit">
</p>

</div>

---

## The three doorways

| | Go to | What happens |
|---|---|---|
| **Listen** | **[open.anxhify.anxhora.shop](https://open.anxhify.anxhora.shop)** | OPEN ANXHIFY — the web player, in any browser, PC or phone |
| **Download** | **[web.anxhify.anxhora.shop](https://web.anxhify.anxhora.shop)** | The download site — Android, Android TV, PC |
| **Play in the app** | **anxhify.anxhora.shop** (share links) | Installed → the app opens on the song · not installed → the browser |

> Share links are always `https://anxhify.anxhora.shop/song/<videoId>` — never a YouTube Music link.

---

## Releases live in one place

Every APK, ABI split, TV build and desktop build is published **only** in
➡️ **[ANXHORA/anxhify-releases](https://github.com/ANXHORA/anxhify-releases/releases)**.
`latest.json` and `changelog.json` on each release drive the in-app updater.

This repo (`OPEN-ANXHIFY`) is the **source** of the web player and the desktop shell — it is not a release channel.

---

## What's inside

<table>
<tr><td width="50%">

**Look**
- Liquid glass UI, ANXHIFY monogram, round brand icons
- Apple-Music-style animated mesh backdrop
- "OLD ANXHIFY PLAYER STYLE" player theme
- Compact, low-chrome layout · dark by default

</td><td width="50%">

**Play**
- Lossless / hi-res, bit-perfect USB DAC output (Android app)
- In-browser playback via the extension bridge
- Queue, Automix, crossfade, smart buffering
- Lyrics: word-by-word, translation, Hinglish

</td></tr>
<tr><td>

**Surfaces**
- Web player (this repo · `app/`)
- Browser extension — Chrome & Firefox (`extension/`)
- Desktop shell — Electron (`desktop/`)
- Android phone, TV, Wear (same ANXHIFY source)

</td><td>

**Account & sync**
- ANXHORA ID sign-in (Google) via `id.anxhora.shop`
- Settings / playlists sync through the `anxhify_sync` document
- Listen Together / Jam, comments, set-as-ringtone

</td></tr>
</table>

---

## Repository map

```text
app/        OPEN ANXHIFY web player — React + Vite + TypeScript
extension/  Browser extension (Chrome / Firefox, WXT)
shared/     Shared protocol + types between app and extension
desktop/    Electron shell (ANXHIFY for PC)
docs/       Design notes
```

## Run it locally

```bash
pnpm install
pnpm --filter @anxhify/app dev      # http://localhost:5173
pnpm --filter @anxhify/app build    # production bundle -> app/dist
pnpm --dir extension package        # chrome + firefox zips -> app/public/downloads
```

Node 22+, pnpm 12 (`corepack enable`). Copy `app/.env.example` to `app/.env.local`.

## Deploy

| Target | Command / config |
|---|---|
| Vercel | `app/vercel.json` (build in `app/`, output `dist`, SPA rewrites) |
| Cloudflare Pages | `wrangler.toml` -> `pages_build_output_dir = "app/dist"` |
| Any static host | serve `app/dist` — `_redirects` handles SPA fallback |

`app/.env.production` carries the public build-time values (`VITE_PARTY_SERVER_URL`, `VITE_ANDROID_APP_URL`, `VITE_EXTENSION_ID_CHROMIUM`) so CI builds need no dashboard env.

## Licence

GPL-3.0 — see [LICENSE](LICENSE). Copyright notices of the open-source code this builds on are kept.

---

<div align="center">

**ANXHIFY is an independent project by ANXHORA.** Not affiliated with YouTube, Google or Apple.

<a href="https://github.com/ANXHORA/anxhify-releases/releases"><b>Download ANXHIFY</b></a> · <a href="https://open.anxhify.anxhora.shop"><b>Listen in the browser</b></a>

</div>
