# FlyBox

FlyBox is a React + TypeScript streaming-platform frontend backed by Supabase.

## Stack
- React 18 + TypeScript
- Vite
- Supabase Auth, Postgres and Storage
- Custom CSS

## Local development
1. Install Node.js 20+.
2. Copy `.env.example` to `.env.local` and fill in the Supabase project URL and publishable key.
3. Run `npm install` then `npm run dev`.

## Environment variables
- `VITE_SUPABASE_URL`: Supabase project URL.
- `VITE_SUPABASE_PUBLISHABLE_KEY`: Supabase publishable key. Never put a service-role or secret key in frontend variables.

## Backend
The initial database schema is managed in `supabase/migrations`. It includes profiles, genres, movies/series, seasons, episodes, favorites, watch progress, user settings, private video-source records, and Row Level Security policies.

Only publish content you own or are licensed to distribute. Video-source URLs are stored in a private schema and must be delivered through a trusted server-side playback flow.
