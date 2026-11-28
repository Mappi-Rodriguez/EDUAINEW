
import './PausaSonora.css'
import koraMusical from '../assets/kora-musical.png'
import { useEffect, useState } from 'react'
import { Bookmark, Headphones, MoreVertical, Play, Plus, Radio} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { extraerRecursoYoutube, urlRecursoYoutube } from '../lib/youtube'
import { useAuth } from '../contexts/AuthContext'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { useVideoPlayer, type VideoSelection } from '../contexts/VideoPlayerContext'
import SoundClassPlaylists from '../components/SoundClassPlaylists'

type Categoria = 'focus' | 'soft' | 'relax'
type Favorito = { id: string; title: string; youtube_id: string; is_playlist: boolean; category: Categoria }
const categorias: { id: Categoria; color: string }[] = [
  { id: 'focus', color: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-200' },
  { id: 'soft', color: 'bg-fuchsia-50 text-fuchsia-700 dark:bg-fuchsia-950 dark:text-fuchsia-200' },
  { id: 'relax', color: 'bg-teal-50 text-teal-700 dark:bg-teal-950 dark:text-teal-200' },
]

function Favoritos({ userId, onPlay }: { userId: string; onPlay: (seleccion: VideoSelection) => void }) {
  const { t } = useTranslation()
  const [favoritos, setFavoritos] = useState<Favorito[]>([])
  const [cargando, setCargando] = useState(true)
  const [reintento, setReintento] = useState(0)
  const [errorCarga, setErrorCarga] = useState('')
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [titulo, setTitulo] = useState('')
  const [enlace, setEnlace] = useState('')
  const [categoria, setCategoria] = useState<Categoria>('focus')
  const [guardado, setGuardado] = useState(false)
  const [editando, setEditando] = useState<string | null>(null)
  const [menu, setMenu] = useState<string | null>(null)

  useEffect(() => {
    let vigente = true
    async function cargar() {
      setCargando(true)
      setErrorCarga('')
      try {
        if (!isSupabaseConfigured) throw new Error(t('sound.database_required'))
        const { data, error: fallo } = await supabase.from('sound_favorites')
          .select('id,title,youtube_id,is_playlist,category').eq('user_id', userId)
          .order('created_at', { ascending: false }).returns<Favorito[]>()
        if (fallo) throw new Error(fallo.message)
        if (vigente) setFavoritos(data ?? [])
      } catch (fallo) {
        if (vigente) setErrorCarga(t('sound.load_error', { error: fallo instanceof Error ? fallo.message : t('sound.unknown_error') }))
      } finally {
        if (vigente) setCargando(false)
      }
    }
    void cargar()
    return () => { vigente = false }
  }, [userId, reintento, t])

  async function guardar() {
    setError('')
    setGuardado(false)
    const recurso = extraerRecursoYoutube(enlace.trim())
    if (!recurso) { setError(t('sound.invalid_link')); return }
    if (!titulo.trim()) { setError(t('sound.title_required')); return }
    setOcupado(true)
    try {
      const datos = { title: titulo.trim(), youtube_id: recurso.id, is_playlist: recurso.esPlaylist, category: categoria }
      const consulta = editando
        ? supabase.from('sound_favorites').update(datos).eq('id', editando).eq('user_id', userId)
        : supabase.from('sound_favorites').insert({ ...datos, user_id: userId })
      const { data, error: fallo } = await consulta.select('id,title,youtube_id,is_playlist,category').single<Favorito>()
      if (fallo) throw new Error(fallo.code === '23505' ? t('sound.duplicate') : fallo.message)
      setFavoritos(actuales => editando ? actuales.map(item => item.id === editando ? data : item) : [data, ...actuales])
      setTitulo('')
      setEnlace('')
      setEditando(null)
      setGuardado(true)
    } catch (fallo) {
      setError(t('sound.save_error', { error: fallo instanceof Error ? fallo.message : t('sound.unknown_error') }))
    } finally { setOcupado(false) }
  }

  async function modificar(favorito: Favorito, nuevaCategoria?: Categoria) {
    if (!nuevaCategoria && !window.confirm(t('sound.delete_confirm', { title: favorito.title }))) return
    setOcupado(true)
    setError('')
    setGuardado(false)
    try {
      const consulta = nuevaCategoria
        ? supabase.from('sound_favorites').update({ category: nuevaCategoria })
        : supabase.from('sound_favorites').delete()
      const { error: fallo } = await consulta.eq('id', favorito.id).eq('user_id', userId).select('id').single()
      if (fallo) throw new Error(fallo.message)
      setFavoritos(actuales => nuevaCategoria
        ? actuales.map(item => item.id === favorito.id ? { ...item, category: nuevaCategoria } : item)
        : actuales.filter(item => item.id !== favorito.id))
      if (nuevaCategoria && editando === favorito.id) setCategoria(nuevaCategoria)
      setMenu(null)
      if (!nuevaCategoria && editando === favorito.id) { setEditando(null); setTitulo(''); setEnlace('') }
    } catch (fallo) {
      setError(t('sound.save_error', { error: fallo instanceof Error ? fallo.message : t('sound.unknown_error') }))
    } finally { setOcupado(false) }
  }

  return <section className="space-y-5 rounded-3xl border border-violet-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-eduai-surface sm:p-6">
    <div className="flex items-center gap-3">
      <span className="rounded-2xl bg-violet-100 p-3 text-violet-600 dark:bg-violet-950"><Bookmark className="h-6 w-6" /></span>
      <div><h2 className="text-xl font-extrabold text-eduai-deep dark:text-white">{t('sound.favorites')}</h2>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{t('sound.reminder')}</p></div>
    </div>
    {cargando ? <p role="status" className="text-sm text-gray-500">{t('sound.loading')}</p>
      : errorCarga ? <div role="alert" className="rounded-2xl bg-red-50 p-4 text-sm text-red-700 dark:bg-red-950 dark:text-red-200">
        <p>{errorCarga}</p><button type="button" onClick={() => setReintento(valor => valor + 1)} className="mt-2 font-bold underline">{t('sound.retry')}</button>
      </div> : <>
        <form onSubmit={event => { event.preventDefault(); void guardar() }} className="rounded-2xl bg-violet-50/60 p-4 dark:bg-gray-800">
          <fieldset disabled={ocupado} className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-semibold text-gray-600 dark:text-gray-300">{t('sound.video_title')}
            <input required maxLength={100} value={titulo} onChange={event => { setTitulo(event.target.value); setGuardado(false) }} placeholder={t('sound.title_placeholder')}
              className="mt-1 w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-900 dark:text-white" /></label>
          <label className="text-xs font-semibold text-gray-600 dark:text-gray-300">{t('sound.link')}
            <input required value={enlace} onChange={event => { setEnlace(event.target.value); setGuardado(false) }} placeholder="https://www.youtube.com/..."
              className="mt-1 w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-900 dark:text-white" /></label>
          <label className="text-xs font-semibold text-gray-600 dark:text-gray-300">{t('sound.category')}
            <select value={categoria} onChange={event => {
              const opcion = categorias.find(item => item.id === event.target.value)
              if (opcion) setCategoria(opcion.id)
            }} className="mt-1 w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-900 dark:text-white">
              {categorias.map(item => <option key={item.id} value={item.id}>{t(`sound.categories.${item.id}`)}</option>)}
            </select></label>
          <div className="flex items-center gap-2 self-end">
            <button disabled={ocupado} type="submit" className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-violet-700 disabled:opacity-50">
              <Plus className="h-4 w-4" />{t(ocupado ? 'sound.saving' : editando ? 'sound.save_changes' : 'sound.save_favorite')}</button>
            {editando && <button type="button" onClick={() => { setEditando(null); setTitulo(''); setEnlace(''); setError('') }} className="rounded-xl px-3 py-2 text-sm text-gray-600 dark:text-gray-300">{t('sound.cancel_edit')}</button>}
          </div>
          </fieldset>
        </form>
        {guardado && <p role="status" className="text-sm text-teal-700 dark:text-teal-300">{t('sound.saved')}</p>}
        <div className="grid gap-4 lg:grid-cols-3">
          {categorias.map(item => {
            const lista = favoritos.filter(favorito => favorito.category === item.id)
            return <div key={item.id} className="min-w-0 space-y-3">
              <h3 className={`flex items-center justify-between rounded-xl px-4 py-3 text-sm font-bold ${item.color}`}>
                {t(`sound.categories.${item.id}`)}<span className="rounded-lg bg-white/60 px-2 py-0.5 text-xs dark:bg-white/10">{lista.length}</span>
              </h3>
              {lista.length === 0 && <p className="rounded-2xl border border-dashed border-gray-200 p-5 text-center text-xs text-gray-500 dark:border-gray-600">{t('sound.empty_category')}</p>}
              {lista.map(favorito => <article key={favorito.id} className="relative rounded-2xl border border-gray-100 p-4 dark:border-gray-700">
                <div className="flex items-start gap-2">
                  <button type="button" onClick={() => onPlay({ id: favorito.youtube_id, esPlaylist: favorito.is_playlist, title: favorito.title })}
                    aria-label={t('sound.play_favorite', { title: favorito.title })} className="shrink-0 rounded-full bg-violet-100 p-2 text-violet-700 hover:bg-violet-200"><Play className="h-4 w-4" /></button>
                  <h4 className="min-w-0 flex-1 break-words text-sm font-bold text-gray-800 dark:text-white">{favorito.title}</h4>
                  <div className="relative"
                    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setMenu(null) }}
                    onKeyDown={event => { if (event.key === 'Escape') { setMenu(null); event.currentTarget.querySelector('button')?.focus() } }}>
                    <button type="button" disabled={ocupado} aria-label={t('youtube.video_options', { title: favorito.title })} aria-expanded={menu === favorito.id}
                      onClick={() => setMenu(menu === favorito.id ? null : favorito.id)}
                      className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 disabled:opacity-50 dark:hover:bg-gray-700"><MoreVertical className="h-4 w-4" /></button>
                    {menu === favorito.id && <div className="absolute right-0 top-full z-10 mt-1 w-36 rounded-xl border border-gray-200 bg-white p-1 text-sm shadow-lg dark:border-gray-600 dark:bg-gray-800">
                      <button type="button" onClick={() => {
                        setEditando(favorito.id); setTitulo(favorito.title); setEnlace(urlRecursoYoutube(favorito.youtube_id, favorito.is_playlist))
                        setCategoria(favorito.category); setMenu(null); setError(''); setGuardado(false)
                      }} className="block w-full rounded-lg px-3 py-2 text-left text-gray-700 hover:bg-gray-100 dark:text-white dark:hover:bg-gray-700">{t('youtube.edit')}</button>
                      <button type="button" onClick={() => void modificar(favorito)} className="block w-full rounded-lg px-3 py-2 text-left text-red-600 hover:bg-red-50 dark:text-red-300 dark:hover:bg-gray-700">{t('youtube.delete')}</button>
                    </div>}
                  </div>
                </div>
                <label className="mt-3 block"><span className="sr-only">{t('sound.move_favorite', { title: favorito.title })}</span>
                  <select disabled={ocupado} value={favorito.category} onChange={event => {
                    const opcion = categorias.find(c => c.id === event.target.value)
                    if (opcion) void modificar(favorito, opcion.id)
                  }} className="w-full rounded-lg border border-gray-200 bg-transparent p-2 text-xs text-gray-600 dark:border-gray-600 dark:bg-eduai-surface dark:text-gray-200">
                    {categorias.map(c => <option key={c.id} value={c.id}>{t(`sound.categories.${c.id}`)}</option>)}
                  </select></label>
              </article>)}
            </div>
          })}
        </div>
      </>}
    {error && <p role="alert" className="text-sm text-red-600 dark:text-red-300">{error}</p>}
  </section>
}

const estaciones = [
  { id: 'VzmtIUmjkTo', key: 'suggested', color: 'from-blue-500 to-cyan-600', icon: Headphones },
  { id: '4xDzrJKXOOY', key: 'synthwave', color: 'from-fuchsia-500 to-indigo-600', icon: Radio },
]

export default function PausaSonora() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const { activo, abrir } = useVideoPlayer()
  const [enlace, setEnlace] = useState('')
  const [error, setError] = useState('')
  return (
<div className="edu-musical mx-auto max-w-6xl space-y-6">
<header className="ps-banner">

  <div className="ps-banner-content">

    <h1 className="ps-title">
      Rincón <span>musical</span>
    </h1>

    <div className="ps-line" />

    <h2 className="ps-phrase">
      Encuentra tu propio ritmo.
    </h2>

    <p className="ps-description">
      {t('sound.description')}
    </p>

  </div>

  {/* Ilustración musical */}

  <div className="ps-illustration">

    <div className="ps-image-glow" />

    <img
      src={koraMusical}
      alt=""
      className="ps-banner-image"
    />

  </div>

  {/* Notas musicales animadas */}

  <div className="ps-notes" aria-hidden="true">
    <span>♫</span>
    <span>♪</span>
    <span>♬</span>
    <span>♪</span>
    <span>♫</span>
    <span>♩</span>
    <span>✦</span>
    <span>✧</span>
    <span>✦</span>
    <span>♪</span>
    <span>♬</span>
    <span>✧</span>
  </div>

</header>
      <SoundClassPlaylists />
      {user?.rol === 'student' && <Favoritos key={user.id} userId={user.id} onPlay={abrir} />}
      <div className="grid gap-4 sm:grid-cols-2">
        {estaciones.map(({ id, key, color, icon: Icon }) => <button key={id} type="button" onClick={() => abrir({ id, esPlaylist: false, title: t(`sound.${key}`), autoplay: true })}
          aria-pressed={activo?.id === id} className={`group rounded-3xl bg-gradient-to-br ${color} p-6 text-left text-white shadow-sm transition hover:-translate-y-1 hover:shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-violet-500`}>
          <div className="flex items-center justify-between"><Icon className="h-8 w-8 text-white/80" /><Play className="h-5 w-5" /></div>
          <h2 className="mt-6 font-bold">{t(`sound.${key}`)}</h2>
          <p className="mt-1 text-xs text-white/75">{key === 'suggested' ? 'YouTube' : 'YouTube · Lofi Girl'}</p>
        </button>)}
      </div>
      <form onSubmit={(event) => {
        event.preventDefault()
        const resource = extraerRecursoYoutube(enlace.trim())
        if (!resource) { setError(t('sound.invalid_link')); return }
        setError('')
        abrir({ ...resource, title: t('sound.your_selection') })
      }} className="flex flex-wrap gap-3 rounded-2xl border border-gray-100 bg-white p-4 dark:border-gray-700 dark:bg-eduai-surface">
        <label className="min-w-0 flex-1"><span className="sr-only">{t('sound.link')}</span><input value={enlace} onChange={(event) => setEnlace(event.target.value)} required placeholder={t('sound.link')} className="w-full rounded-xl border border-gray-200 bg-transparent px-4 py-2.5 text-sm dark:border-gray-600 dark:text-white" /></label>
        <button type="submit" className="rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-bold text-white">{t('sound.listen')}</button>
        {error && <p role="alert" className="w-full text-xs text-red-600">{error}</p>}
      </form>
    </div>
  )
}
