import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import type { Session } from '@supabase/supabase-js'
import { isSupabaseConfigured, supabase } from './lib/supabase'

type Title = {
  id: string
  title: string
  type: 'movie' | 'series'
  synopsis: string | null
  release_year: number | null
  poster_path: string | null
  featured: boolean
}

type Genre = { id: string; name: string; slug: string }

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [titles, setTitles] = useState<Title[]>([])
  const [genres, setGenres] = useState<Genre[]>([])
  const [loading, setLoading] = useState(true)
  const [authOpen, setAuthOpen] = useState(false)
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [authMessage, setAuthMessage] = useState('')
  const [authBusy, setAuthBusy] = useState(false)
  const [search, setSearch] = useState('')

  useEffect(() => {
    if (!supabase) {
      setLoading(false)
      return
    }

    const client = supabase
    client.auth.getSession().then(({ data }) => setSession(data.session))
    const { data: listener } = client.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
    })

    async function loadCatalog() {
      setLoading(true)
      const [titleResult, genreResult] = await Promise.all([
        client.from('titles')
          .select('id,title,type,synopsis,release_year,poster_path,featured')
          .eq('status', 'published')
          .order('published_at', { ascending: false })
          .limit(24),
        client.from('genres').select('id,name,slug').order('name'),
      ])
      if (!titleResult.error) setTitles((titleResult.data ?? []) as Title[])
      if (!genreResult.error) setGenres(genreResult.data ?? [])
      setLoading(false)
    }

    void loadCatalog()
    return () => listener.subscription.unsubscribe()
  }, [])

  const filteredTitles = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    if (!query) return titles
    return titles.filter((item) => item.title.toLocaleLowerCase().includes(query))
  }, [search, titles])

  async function handleAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) return
    setAuthBusy(true)
    setAuthMessage('')
    const result = authMode === 'signin'
      ? await supabase.auth.signInWithPassword({ email, password })
      : await supabase.auth.signUp({ email, password })
    setAuthBusy(false)
    if (result.error) {
      setAuthMessage(result.error.message)
      return
    }
    if (authMode === 'signup' && !result.data.session) {
      setAuthMessage('Vérifie ta boîte mail pour confirmer ton inscription.')
    } else {
      setAuthOpen(false)
      setPassword('')
    }
  }

  async function signOut() {
    if (!supabase) return
    await supabase.auth.signOut()
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="FlyBox accueil"><span className="brand-mark">F</span>flybox</a>
        <nav className="main-nav" aria-label="Navigation principale">
          <a className="active" href="#accueil">Accueil</a>
          <a href="#catalogue">Explorer</a>
          <a href="#genres">Genres</a>
        </nav>
        <div className="top-actions">
          <label className="search-box">
            <span aria-hidden="true">⌕</span>
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Rechercher un titre" aria-label="Rechercher un titre" />
          </label>
          {session ? (
            <button className="profile-button" onClick={signOut} title="Se déconnecter">
              <span className="avatar">{(session.user.email?.[0] ?? 'U').toUpperCase()}</span>
              <span className="profile-label">Déconnexion</span>
            </button>
          ) : (
            <button className="sign-in-button" onClick={() => { setAuthMode('signin'); setAuthOpen(true) }}>Connexion</button>
          )}
        </div>
      </header>

      <section className="hero" id="accueil">
        <div className="hero-glow" />
        <div className="hero-content">
          <p className="eyebrow"><span className="eyebrow-dot" /> TON UNIVERS, SANS LIMITE</p>
          <h1>Le prochain<br /><span>grand film</span> t’attend.</h1>
          <p className="hero-copy">Retrouve tes films et séries préférés dans un seul espace. Découvre, explore et reprends ta lecture quand tu veux.</p>
          <div className="hero-actions">
            <a className="primary-button" href="#catalogue">Explorer le catalogue <span>→</span></a>
            <a className="secondary-button" href="#genres">Voir les genres</a>
          </div>
          <div className="hero-footnote"><span className="tiny-line" /> Films · Séries · Découvertes</div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="art-orbit orbit-one" />
          <div className="art-orbit orbit-two" />
          <div className="art-panel panel-back"><span>F</span></div>
          <div className="art-panel panel-front"><div className="play-symbol">▶</div><span>FLYBOX ORIGINAL</span></div>
          <div className="floating-tag tag-top">NOUVELLES SORTIES</div>
          <div className="floating-tag tag-bottom"><span className="tag-dot" /> À DÉCOUVRIR</div>
        </div>
      </section>

      <section className="genre-section" id="genres">
        <div className="section-heading">
          <div><p className="section-kicker">À TON RYTHME</p><h2>Explore par univers</h2></div>
          <span className="section-note">Trouve ton prochain coup de cœur</span>
        </div>
        <div className="genre-list">
          {genres.length ? genres.map((genre) => <button className="genre-chip" key={genre.id} onClick={() => setSearch(genre.name)}>{genre.name}<span>↗</span></button>) : <span className="muted-copy">Les genres apparaîtront ici dès qu’ils seront ajoutés au catalogue.</span>}
        </div>
      </section>

      <section className="catalog-section" id="catalogue">
        <div className="section-heading">
          <div><p className="section-kicker">LE CATALOGUE</p><h2>{search ? 'Résultats de recherche' : 'À découvrir'}</h2></div>
          <span className="section-note">{filteredTitles.length} titre{filteredTitles.length > 1 ? 's' : ''}</span>
        </div>
        {loading ? <div className="empty-state">Chargement du catalogue…</div> : filteredTitles.length ? (
          <div className="title-grid">
            {filteredTitles.map((item) => (
              <article className="title-card" key={item.id}>
                <div className="poster">
                  {item.poster_path ? <img src={item.poster_path} alt={item.title} /> : <div className="poster-placeholder"><span>F</span><small>FLYBOX</small></div>}
                  <span className="type-pill">{item.type === 'movie' ? 'FILM' : 'SÉRIE'}</span>
                </div>
                <div className="title-meta"><h3>{item.title}</h3><span>{item.release_year ?? '—'}</span></div>
                {item.synopsis && <p className="synopsis">{item.synopsis}</p>}
              </article>
            ))}
          </div>
        ) : (
          <div className="empty-state">
            <div className="empty-icon">✦</div>
            <h3>{search ? 'Aucun résultat pour le moment' : 'Le catalogue se prépare'}</h3>
            <p>{search ? 'Essaie un autre titre.' : 'Les films et séries ajoutés depuis l’administration apparaîtront ici.'}</p>
            {search && <button className="text-button" onClick={() => setSearch('')}>Effacer la recherche</button>}
          </div>
        )}
      </section>

      <footer className="footer"><a className="brand footer-brand" href="#"><span className="brand-mark">F</span>flybox</a><span>Ton prochain visionnage commence ici.</span><span>© {new Date().getFullYear()} FlyBox</span></footer>

      {authOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setAuthOpen(false) }}>
          <section className="auth-modal" role="dialog" aria-modal="true" aria-labelledby="auth-title">
            <button className="modal-close" onClick={() => setAuthOpen(false)} aria-label="Fermer">×</button>
            <div className="modal-brand"><span className="brand-mark">F</span></div>
            <p className="section-kicker">BIENVENUE SUR FLYBOX</p>
            <h2 id="auth-title">{authMode === 'signin' ? 'Heureux de te revoir.' : 'Crée ton compte.'}</h2>
            <p className="modal-copy">Connecte-toi pour retrouver tes favoris et ta progression.</p>
            <form onSubmit={handleAuth}>
              <label className="field-label">Adresse e-mail<input type="email" required autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="toi@exemple.com" /></label>
              <label className="field-label">Mot de passe<input type="password" required minLength={6} autoComplete={authMode === 'signin' ? 'current-password' : 'new-password'} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="6 caractères minimum" /></label>
              {authMessage && <p className="auth-message">{authMessage}</p>}
              <button className="primary-button modal-submit" disabled={authBusy}>{authBusy ? 'Patiente…' : authMode === 'signin' ? 'Se connecter' : 'Créer mon compte'}</button>
            </form>
            <p className="switch-auth">{authMode === 'signin' ? 'Pas encore de compte ?' : 'Tu as déjà un compte ?'} <button onClick={() => { setAuthMode(authMode === 'signin' ? 'signup' : 'signin'); setAuthMessage('') }}>{authMode === 'signin' ? 'Inscription' : 'Connexion'}</button></p>
          </section>
        </div>
      )}

      {!isSupabaseConfigured && <div className="config-notice">Configuration requise : ajoute les variables Supabase dans <code>.env.local</code>.</div>}
    </main>
  )
}
