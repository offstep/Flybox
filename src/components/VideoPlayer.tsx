import { useCallback, useEffect, useRef, useState } from 'react'
import Hls from 'hls.js'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../lib/database.types'

export type VideoSource = {
  id: string
  label: string
  type: 'hls' | 'mp4'
  url: string
  needsProxy: boolean
  subtitles: { label: string; language: string; url: string }[]
  fallbackEmbedUrl?: string
}

type Props = {
  sources: VideoSource[]
  titleId: string
  episodeId?: string | null
  supabase: SupabaseClient<Database>
  onRefresh?: () => Promise<VideoSource[]>
}

export function VideoPlayer({ sources, titleId, episodeId = null, supabase, onRefresh }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const hlsRef = useRef<Hls | null>(null)
  const [selected, setSelected] = useState(0)
  const [busy, setBusy] = useState(true)
  const [message, setMessage] = useState('')
  const active = sources[selected]

  const saveProgress = useCallback(async (video: HTMLVideoElement) => {
    const userResult = await supabase.auth.getUser()
    const user = userResult.data.user
    if (!user || !Number.isFinite(video.duration)) return
    const position = Math.floor(video.currentTime)
    const duration = Math.floor(video.duration)
    const completed = duration > 0 && position / duration >= 0.92
    const payload = {
      position_seconds: position,
      duration_seconds: duration,
      completed,
      updated_at: new Date().toISOString(),
    } as never
    let lookup = supabase.from('watch_progress').select('id')
      .eq('user_id', user.id).eq('title_id', titleId)
    lookup = episodeId ? lookup.eq('episode_id', episodeId) : lookup.is('episode_id', null)
    const existing = await lookup.maybeSingle()
    if (existing.data?.id) {
      await supabase.from('watch_progress').update(payload).eq('id', existing.data.id)
    } else {
      await supabase.from('watch_progress').insert({
        user_id: user.id, title_id: titleId, episode_id: episodeId,
        position_seconds: position, duration_seconds: duration, completed,
      } as never)
    }
  }, [episodeId, supabase, titleId])

  useEffect(() => {
    const video = videoRef.current
    if (!video || !active) return
    setBusy(true)
    setMessage('')
    hlsRef.current?.destroy()
    hlsRef.current = null

    if (active.type === 'hls' && Hls.isSupported()) {
      const hls = new Hls({ enableWorker: true, lowLatencyMode: false })
      hlsRef.current = hls
      hls.loadSource(active.url)
      hls.attachMedia(video)
      hls.on(Hls.Events.MANIFEST_PARSED, () => setBusy(false))
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) setMessage('La source vidéo est indisponible. Essaie une autre source.')
      })
    } else {
      video.src = active.url
      video.onloadedmetadata = () => setBusy(false)
      video.onerror = () => setMessage('Impossible de lire cette source vidéo.')
    }

    return () => {
      hlsRef.current?.destroy()
      hlsRef.current = null
    }
  }, [active])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const { data } = await supabase.auth.getUser()
      if (!data.user || cancelled) return
      const history = supabase as unknown as { from: (table: string) => { insert: (value: unknown) => Promise<unknown> } }
      await history.from('watch_history').insert({
        user_id: data.user.id, title_id: titleId, episode_id: episodeId,
      })
    })()
    return () => { cancelled = true }
  }, [episodeId, supabase, titleId])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    const timer = window.setInterval(() => {
      if (!video.paused && video.readyState >= 2) void saveProgress(video)
    }, 15_000)
    const onPause = () => void saveProgress(video)
    const onEnded = () => void saveProgress(video)
    video.addEventListener('pause', onPause)
    video.addEventListener('ended', onEnded)
    return () => {
      window.clearInterval(timer)
      video.removeEventListener('pause', onPause)
      video.removeEventListener('ended', onEnded)
    }
  }, [saveProgress])

  const refresh = async () => {
    if (!onRefresh) return
    setBusy(true)
    try {
      const next = await onRefresh()
      if (next.length) setSelected(0)
      else setMessage('Aucune source de remplacement disponible.')
    } catch {
      setMessage('Impossible de renouveler la source.')
    } finally { setBusy(false) }
  }

  if (!active) return <div role="status">Aucune source vidéo disponible.</div>

  return (
    <section className="flybox-player">
      <div className="flybox-video-wrap">
        <video ref={videoRef} controls playsInline preload="metadata" />
        {busy && <div className="flybox-player-overlay">Chargement…</div>}
        {message && <div className="flybox-player-error" role="alert">{message}<button onClick={refresh}>Réessayer</button></div>}
      </div>
      <div className="flybox-player-controls">
        <label>Source <select value={selected} onChange={e => setSelected(Number(e.target.value))}>
          {sources.map((source, index) => <option key={source.id} value={index}>{source.label}</option>)}
        </select></label>
        {active.subtitles.length > 0 && <label>Sous-titres <select defaultValue="" onChange={e => {
          const track = videoRef.current?.textTracks
          if (track) for (let i = 0; i < track.length; i++) track[i].mode = 'disabled'
          const url = e.target.value
          if (!url || !videoRef.current) return
          const trackElement = document.createElement('track')
          trackElement.kind = 'subtitles'
          trackElement.src = url
          trackElement.default = true
          videoRef.current.appendChild(trackElement)
        }}><option value="">Désactivés</option>{active.subtitles.map(sub => <option key={sub.url} value={sub.url}>{sub.label}</option>)}</select></label>}
      </div>
    </section>
  )
}
