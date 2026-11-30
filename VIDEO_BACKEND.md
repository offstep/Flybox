# FlyBox video backend

## What is included
- A standalone Node API in `api/`, designed to deploy separately from the static Vite frontend (for example, as a Railway service).
- Supabase access-token verification on stream and subtitle routes.
- Health endpoint, normalized stream response, short in-memory cache, timeout handling, refresh endpoint, and allowlisted subtitle relay.
- A React MP4/HLS player component in `src/components/VideoPlayer.tsx`.
- A Supabase migration for playback duration, watch history, and per-user download metadata.

## Provider contract
Set `STREAM_PROVIDER_URL` to an authorized provider implementing:
- `GET /health`
- `POST /stream` with `{ mediaType, tmdbId, season?, episode? }`
- Response: `{ expiresAt?, sources: [{ id, label, type: "hls"|"mp4", url, needsProxy?, subtitles?, fallbackEmbedUrl? }] }`

Only HTTPS media hosts listed in `MEDIA_ALLOWED_HOSTS` and subtitle hosts listed in `SUBTITLE_ALLOWED_HOSTS` are returned. The API does not scrape websites, extract protected streams, or bypass authentication/DRM/paywalls. No provider is configured by default, so stream routes return 503 until a permitted provider is connected.

## Run locally
```sh
cd api
cp .env.example .env
npm install
npm run dev
```

Deploy the API as a separate Node 20+ service. The React site can remain on GitHub Pages; set `VITE_API_BASE_URL` to the deployed API origin when adding the playback screen.

## Player integration
Install the pinned frontend dependency with `npm install` after the package manifest update. Render `VideoPlayer` from a title/episode page after requesting the relevant stream endpoint with the current Supabase access token. Pass the title UUID and episode UUID so progress writes can satisfy the existing RLS policies.

## Downloads: important platform limit
The migration stores download *metadata only*. A normal browser cannot guarantee YouTube-style protected offline files: users/devtools/extensions may inspect browser storage, browser storage can be evicted, and cross-origin media servers may block downloading. WebCrypto can encrypt blobs, but it cannot make a web app tamper-proof or guarantee that keys remain inaccessible to the device owner. For robust private offline downloads, package FlyBox (Capacitor/React Native) and use the OS app sandbox plus Keychain/Keystore-backed encryption. Do not download or retain media unless the source license explicitly permits offline copies.