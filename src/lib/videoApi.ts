import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types'
import type { VideoSource } from '../components/VideoPlayer'

export type StreamRequest =
  | { mediaType: 'movie'; tmdbId: number }
  | { mediaType: 'tv'; tmdbId: number; season: number; episode: number }

export type StreamResult = StreamRequest & {
  expiresAt: string
  sources: VideoSource[]
}

const apiBase = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '')

async function request(
  path: string,
  supabase: SupabaseClient<Database>,
  init?: RequestInit,
): Promise<StreamResult> {
  if (!apiBase) throw new Error('VITE_API_BASE_URL is not configured')
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new Error('Connecte-toi pour accéder à la lecture vidéo.')

  const response = await fetch(`${apiBase}${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
      ...init?.headers,
    },
  })
  const body = await response.json()
  if (!response.ok) throw new Error(body.error ?? 'Impossible de charger les sources vidéo.')
  return body as StreamResult
}

export function getStreams(input: StreamRequest, supabase: SupabaseClient<Database>) {
  if (input.mediaType === 'movie') {
    return request(`/api/stream/movie/${input.tmdbId}`, supabase)
  }
  return request(
    `/api/stream/tv/${input.tmdbId}?season=${input.season}&episode=${input.episode}`,
    supabase,
  )
}

export function refreshStreams(input: StreamRequest, supabase: SupabaseClient<Database>) {
  return request('/api/stream/refresh', supabase, {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function subtitleProxyUrl(sourceUrl: string) {
  if (!apiBase) throw new Error('VITE_API_BASE_URL is not configured')
  return `${apiBase}/api/proxy/subtitle?url=${encodeURIComponent(sourceUrl)}`
}
