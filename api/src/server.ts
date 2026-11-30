import express, { type NextFunction, type Request, type Response } from 'express'
import cors from 'cors'
import helmet from 'helmet'
import { createClient } from '@supabase/supabase-js'
import { LRUCache } from 'lru-cache'
import { z } from 'zod'

const app = express()
const port = Number(process.env.PORT ?? 8787)
const supabaseUrl = process.env.SUPABASE_URL
const supabaseKey = process.env.SUPABASE_ANON_KEY
const providerUrl = process.env.STREAM_PROVIDER_URL?.replace(/\/$/, '')
const providerToken = process.env.STREAM_PROVIDER_TOKEN
const mediaHosts = new Set((process.env.MEDIA_ALLOWED_HOSTS ?? '').split(',').map(v => v.trim().toLowerCase()).filter(Boolean))
const subtitleHosts = new Set((process.env.SUBTITLE_ALLOWED_HOSTS ?? '').split(',').map(v => v.trim().toLowerCase()).filter(Boolean))

if (!supabaseUrl || !supabaseKey) throw new Error('SUPABASE_URL and SUPABASE_ANON_KEY are required')

const supabase = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false, autoRefreshToken: false } })
const cache = new LRUCache<string, StreamResponse>({ max: 250, ttl: 45_000 })
const appOrigin = process.env.CORS_ORIGIN?.split(',').map(v => v.trim()) ?? true

app.disable('x-powered-by')
app.use(helmet())
app.use(cors({ origin: appOrigin, credentials: true }))
app.use(express.json({ limit: '32kb' }))

const requestSchema = z.object({
  mediaType: z.enum(['movie', 'tv']),
  tmdbId: z.coerce.number().int().positive(),
  season: z.coerce.number().int().min(1).max(99).optional(),
  episode: z.coerce.number().int().min(1).max(999).optional(),
}).superRefine((value, ctx) => {
  if (value.mediaType === 'tv' && (value.season == null || value.episode == null)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'season and episode are required for TV' })
  }
})

const streamSchema = z.object({
  id: z.string().min(1).max(80),
  label: z.string().min(1).max(80),
  type: z.enum(['hls', 'mp4']),
  url: z.string().url(),
  needsProxy: z.boolean().default(false),
  subtitles: z.array(z.object({
    label: z.string().max(80),
    language: z.string().max(12),
    url: z.string().url(),
  })).default([]),
  fallbackEmbedUrl: z.string().url().optional(),
})
type Stream = z.infer<typeof streamSchema>
type StreamResponse = {
  mediaType: 'movie' | 'tv'
  tmdbId: number
  season?: number
  episode?: number
  expiresAt: string
  sources: Stream[]
}

function safeRemoteUrl(raw: string, allowlist: Set<string>): URL | null {
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' || !allowlist.has(url.hostname.toLowerCase())) return null
    return url
  } catch {
    return null
  }
}

async function requireUser(req: Request, res: Response, next: NextFunction) {
  const header = req.header('authorization')
  const token = header?.startsWith('Bearer ') ? header.slice(7) : ''
  if (!token) return res.status(401).json({ error: 'Missing bearer token' })
  const { data, error } = await supabase.auth.getUser(token)
  if (error || !data.user) return res.status(401).json({ error: 'Invalid or expired session' })
  res.locals.user = data.user
  next()
}

async function providerHealth() {
  if (!providerUrl) return { configured: false, healthy: false }
  try {
    const response = await fetch(`${providerUrl}/health`, { signal: AbortSignal.timeout(3500) })
    return { configured: true, healthy: response.ok }
  } catch {
    return { configured: true, healthy: false }
  }
}

async function resolveStream(input: z.infer<typeof requestSchema>): Promise<StreamResponse> {
  const key = [input.mediaType, input.tmdbId, input.season ?? '', input.episode ?? ''].join(':')
  const cached = cache.get(key)
  if (cached) return cached
  if (!providerUrl) throw Object.assign(new Error('No authorized video provider configured'), { status: 503 })

  const response = await fetch(`${providerUrl}/stream`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(providerToken ? { authorization: `Bearer ${providerToken}` } : {}),
    },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(9000),
  })
  if (!response.ok) throw Object.assign(new Error(`Provider returned ${response.status}`), { status: 502 })
  const payload: unknown = await response.json()
  const parsed = z.object({
    sources: z.array(streamSchema).max(12),
    expiresAt: z.string().datetime().optional(),
  }).parse(payload)

  const sources = parsed.sources.filter(source => {
    const allowed = safeRemoteUrl(source.url, mediaHosts)
    if (!allowed) return false
    source.subtitles = source.subtitles.filter(sub => safeRemoteUrl(sub.url, subtitleHosts))
    if (source.fallbackEmbedUrl) {
      const embed = safeRemoteUrl(source.fallbackEmbedUrl, mediaHosts)
      if (!embed) delete source.fallbackEmbedUrl
    }
    return true
  })

  const result: StreamResponse = {
    ...input,
    expiresAt: parsed.expiresAt ?? new Date(Date.now() + 60_000).toISOString(),
    sources,
  }
  cache.set(key, result)
  return result
}

app.get('/api/health', async (_req, res) => {
  const provider = await providerHealth()
  res.json({ status: 'ok', service: 'flybox-api', provider, timestamp: new Date().toISOString() })
})

app.get('/api/stream/movie/:tmdbId', requireUser, async (req, res, next) => {
  try {
    const input = requestSchema.parse({ mediaType: 'movie', tmdbId: req.params.tmdbId })
    res.json(await resolveStream(input))
  } catch (error) { next(error) }
})

app.get('/api/stream/tv/:tmdbId', requireUser, async (req, res, next) => {
  try {
    const input = requestSchema.parse({
      mediaType: 'tv', tmdbId: req.params.tmdbId,
      season: req.query.season, episode: req.query.episode,
    })
    res.json(await resolveStream(input))
  } catch (error) { next(error) }
})

app.post('/api/stream/refresh', requireUser, async (req, res, next) => {
  try {
    const input = requestSchema.parse(req.body)
    cache.delete([input.mediaType, input.tmdbId, input.season ?? '', input.episode ?? ''].join(':'))
    res.json(await resolveStream(input))
  } catch (error) { next(error) }
})

app.get('/api/proxy/subtitle', requireUser, async (req, res, next) => {
  try {
    const raw = z.string().url().parse(req.query.url)
    const url = safeRemoteUrl(raw, subtitleHosts)
    if (!url) return res.status(403).json({ error: 'Subtitle host is not allowlisted' })
    const upstream = await fetch(url, { signal: AbortSignal.timeout(7000) })
    if (!upstream.ok) return res.status(502).json({ error: 'Subtitle source unavailable' })
    const body = await upstream.arrayBuffer()
    if (body.byteLength > 2_000_000) return res.status(413).json({ error: 'Subtitle file too large' })
    res.setHeader('content-type', upstream.headers.get('content-type') ?? 'text/vtt; charset=utf-8')
    res.setHeader('cache-control', 'private, max-age=300')
    res.send(Buffer.from(body))
  } catch (error) { next(error) }
})

app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const status = typeof error === 'object' && error && 'status' in error ? Number(error.status) : 400
  const message = error instanceof Error ? error.message : 'Unexpected API error'
  res.status(Number.isFinite(status) ? status : 400).json({ error: message })
})

app.listen(port, () => console.log(`FlyBox API listening on :${port}`))
