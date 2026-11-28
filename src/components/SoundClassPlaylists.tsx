import { useEffect, useState, type FormEvent } from 'react'
import { ListMusic, Play, Plus, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../contexts/AuthContext'
import { useVideoPlayer } from '../contexts/VideoPlayerContext'
import { CLASES_EDUAI } from '../data/clases'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { extraerRecursoYoutube } from '../lib/youtube'

type Person = { first_name: string; last_name: string } | null
type ClassPlaylist = { id: string; class_grade: string; class_section: string; teacher: Person }
type Track = { id: string; title: string; youtube_id: string; status: 'pending' | 'approved'; added_by: string; author: Person }

export default function SoundClassPlaylists() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const { abrir } = useVideoPlayer()
  const [playlists, setPlaylists] = useState<ClassPlaylist[]>([])
  const [playlistId, setPlaylistId] = useState('')
  const [classId, setClassId] = useState('')
  const [tracks, setTracks] = useState<Track[]>([])
  const [title, setTitle] = useState('')
  const [link, setLink] = useState('')
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [refresh, setRefresh] = useState(0)
  const teacher = user?.rol === 'teacher'
  const approved = tracks.filter(track => track.status === 'approved')

  useEffect(() => {
    let active = true
    async function load() {
      setLoading(true)
      setError('')
      setTracks([])
      if (!isSupabaseConfigured) {
        setError(t('class_sound.configure'))
        setLoading(false)
        return
      }
      if (!teacher && (!user?.grado || !user.seccion)) {
        setError(t('class_sound.missing_class'))
        setLoading(false)
        return
      }
      let query = supabase.from('sound_class_playlists')
        .select('id,class_grade,class_section,teacher:profiles!sound_class_playlists_teacher_id_fkey(first_name,last_name)')
        .order('created_at', { ascending: true })
      if (teacher) query = query.eq('teacher_id', user!.id)
      else query = query.eq('class_grade', user!.grado!).eq('class_section', user!.seccion!)
      const { data, error: failure } = await query.returns<ClassPlaylist[]>()
      if (!active) return
      if (failure) {
        setPlaylists([])
        setError(t('class_sound.load_error', { error: failure.message }))
        setLoading(false)
        return
      }
      setPlaylists(data ?? [])
      setPlaylistId(current => (data ?? []).some(list => list.id === current) ? current : (data?.[0]?.id ?? ''))
      setLoading(false)
    }
    if (user && user.rol !== 'admin') void load()
    return () => { active = false }
  }, [user, teacher, refresh, t])

  useEffect(() => {
    let active = true
    setTracks([])
    if (!playlistId) return
    async function loadTracks() {
      setLoading(true)
      const { data, error: failure } = await supabase.from('sound_class_tracks')
        .select('id,title,youtube_id,status,added_by,author:profiles!sound_class_tracks_added_by_fkey(first_name,last_name)')
        .eq('playlist_id', playlistId).order('created_at', { ascending: true }).returns<Track[]>()
      if (!active) return
      if (failure) setError(t('class_sound.load_error', { error: failure.message }))
      else setTracks(data ?? [])
      setLoading(false)
    }
    void loadTracks()
    return () => { active = false }
  }, [playlistId, refresh, t])

  if (!user || user.rol === 'admin') return null

  async function createPlaylist(event: FormEvent) {
    event.preventDefault()
    const selected = CLASES_EDUAI.find(clase => String(clase.id) === classId)
    if (!selected || !user) return
    setBusy(true); setError(''); setMessage('')
    const { data, error: failure } = await supabase.from('sound_class_playlists')
      .insert({ teacher_id: user.id, class_grade: selected.grado, class_section: selected.seccion })
      .select('id').single()
    if (failure) setError(t('class_sound.save_error', { error: failure.code === '23505' ? t('class_sound.already_exists') : failure.message }))
    else {
      setPlaylistId(data.id)
      setClassId('')
      setMessage(t('class_sound.created'))
      setRefresh(value => value + 1)
    }
    setBusy(false)
  }

  async function addTrack(event: FormEvent) {
    event.preventDefault()
    const resource = extraerRecursoYoutube(link.trim())
    if (!resource || resource.esPlaylist) { setError(t('class_sound.video_required')); return }
    if (!user || !playlistId || !title.trim()) return
    setBusy(true); setError(''); setMessage('')
    const { error: failure } = await supabase.from('sound_class_tracks').insert({
      playlist_id: playlistId, added_by: user.id, title: title.trim(), youtube_id: resource.id,
      status: teacher ? 'approved' : 'pending',
    })
    if (failure) setError(t('class_sound.save_error', { error: failure.message }))
    else {
      setTitle(''); setLink('')
      setMessage(t(teacher ? 'class_sound.added' : 'class_sound.suggested'))
      setRefresh(value => value + 1)
    }
    setBusy(false)
  }

  async function changeTrack(track: Track, action: 'approve' | 'delete') {
    if (action === 'delete' && !window.confirm(t('class_sound.confirm_delete', { title: track.title }))) return
    setBusy(true); setError(''); setMessage('')
    const query = action === 'approve'
      ? supabase.from('sound_class_tracks').update({ status: 'approved' })
      : supabase.from('sound_class_tracks').delete()
    const { error: failure } = await query.eq('id', track.id).eq('playlist_id', playlistId).select('id').single()
    if (failure) setError(t('class_sound.save_error', { error: failure.message }))
    else {
      setMessage(t(action === 'approve' ? 'class_sound.approved' : 'class_sound.deleted'))
      setRefresh(value => value + 1)
    }
    setBusy(false)
  }

  function play(startIndex = 0) {
    const remaining = approved.slice(startIndex)
    if (!remaining.length) return
    abrir({ id: remaining[0].youtube_id, title: remaining[0].title, esPlaylist: false, autoplay: true, siguientes: remaining.slice(1).map(track => track.youtube_id) })
  }

  return <section className="space-y-5 rounded-3xl border border-violet-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-eduai-surface sm:p-6">
    <div className="flex items-start gap-3">
      <span className="rounded-2xl bg-violet-100 p-3 text-violet-600"><ListMusic className="h-6 w-6" /></span>
      <div><h2 className="text-xl font-extrabold text-eduai-deep dark:text-white">{t('class_sound.title')}</h2>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{t(teacher ? 'class_sound.teacher_description' : 'class_sound.student_description')}</p></div>
    </div>
    {teacher && <form onSubmit={event => void createPlaylist(event)} className="flex flex-wrap gap-2">
      <label className="min-w-[220px] flex-1 text-sm font-semibold text-gray-700 dark:text-gray-200">{t('class_sound.choose_class')}
        <select required value={classId} onChange={event => setClassId(event.target.value)} className="mt-1 w-full rounded-xl border border-gray-200 bg-white p-2.5 dark:border-gray-600 dark:bg-gray-800">
          <option value="">{t('class_sound.select_class')}</option>
          {CLASES_EDUAI.map(clase => <option key={clase.id} value={clase.id}>{clase.etiqueta} · {clase.materia}</option>)}
        </select>
      </label>
      <button disabled={busy || loading || !classId} type="submit" className="self-end rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{t('class_sound.create')}</button>
    </form>}
    {loading && <p role="status" className="text-sm text-gray-500">{t('class_sound.loading')}</p>}
    {error && <div role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-200">{error} <button type="button" className="font-bold underline" onClick={() => setRefresh(value => value + 1)}>{t('sound.retry')}</button></div>}
    {message && <p role="status" className="text-sm text-teal-700 dark:text-teal-300">{message}</p>}
    {!loading && !error && !playlists.length && <p className="text-sm text-gray-500">{t(teacher ? 'class_sound.no_teacher_lists' : 'class_sound.no_student_lists')}</p>}
    {!!playlists.length && <>
      <label className="block text-sm font-semibold text-gray-700 dark:text-gray-200">{t('class_sound.select_playlist')}
        <select value={playlistId} disabled={busy} onChange={event => { setPlaylistId(event.target.value); setError(''); setMessage('') }} className="mt-1 w-full rounded-xl border border-gray-200 bg-white p-2.5 dark:border-gray-600 dark:bg-gray-800">
          {playlists.map(list => <option key={list.id} value={list.id}>{list.class_grade} · {list.class_section} {list.teacher ? `— ${list.teacher.first_name} ${list.teacher.last_name}` : ''}</option>)}
        </select>
      </label>
      <form onSubmit={event => void addTrack(event)} className="grid gap-3 rounded-2xl bg-violet-50/60 p-4 dark:bg-gray-800 sm:grid-cols-2">
        <label className="text-xs font-semibold text-gray-600 dark:text-gray-300">{t('class_sound.track_title')}<input required maxLength={100} value={title} onChange={event => setTitle(event.target.value)} className="mt-1 w-full rounded-xl border border-gray-200 bg-white p-2.5 text-sm dark:border-gray-600 dark:bg-gray-900" /></label>
        <label className="text-xs font-semibold text-gray-600 dark:text-gray-300">{t('class_sound.video_link')}<input required value={link} onChange={event => setLink(event.target.value)} placeholder="https://www.youtube.com/watch?v=..." className="mt-1 w-full rounded-xl border border-gray-200 bg-white p-2.5 text-sm dark:border-gray-600 dark:bg-gray-900" /></label>
        <button disabled={busy || loading || !playlistId} type="submit" className="inline-flex items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"><Plus className="h-4 w-4" />{t(teacher ? 'class_sound.add' : 'class_sound.suggest')}</button>
      </form>
      <div className="flex items-center justify-between gap-3"><h3 className="font-bold text-eduai-deep dark:text-white">{t('class_sound.approved_tracks', { count: approved.length })}</h3>
        <button type="button" disabled={!approved.length || loading} onClick={() => play()} className="inline-flex items-center gap-2 rounded-full bg-violet-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"><Play className="h-4 w-4" />{t('class_sound.play_all')}</button>
      </div>
      {!approved.length && !loading && <p className="text-sm text-gray-500">{t('class_sound.empty')}</p>}
      <ol className="space-y-2">{approved.map((track, index) => <li key={track.id} className="flex items-center gap-3 rounded-xl bg-gray-50 p-3 dark:bg-gray-800">
        <button type="button" onClick={() => play(index)} aria-label={t('sound.play_favorite', { title: track.title })} className="rounded-full bg-violet-100 p-2 text-violet-700"><Play className="h-4 w-4" /></button>
        <span className="min-w-0 flex-1 break-words text-sm font-semibold dark:text-white">{track.title}</span>
        {teacher && <button type="button" disabled={busy} onClick={() => void changeTrack(track, 'delete')} aria-label={t('class_sound.remove', { title: track.title })} className="rounded-lg p-2 text-red-600 disabled:opacity-50"><Trash2 className="h-4 w-4" /></button>}
      </li>)}</ol>
      {tracks.some(track => track.status === 'pending') && <div className="space-y-2"><h3 className="font-bold text-eduai-deep dark:text-white">{t('class_sound.pending')}</h3>
        {tracks.filter(track => track.status === 'pending').map(track => <div key={track.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 p-3 text-sm dark:border-amber-800">
          <div className="min-w-0 flex-1"><strong className="break-words dark:text-white">{track.title}</strong>{teacher && track.author && <p className="text-xs text-gray-500">{track.author.first_name} {track.author.last_name}</p>}</div>
          {teacher && <><button type="button" onClick={() => abrir({ id: track.youtube_id, title: track.title, esPlaylist: false, autoplay: true })} className="rounded-lg px-2 py-1 text-violet-700 dark:text-violet-300">{t('class_sound.preview')}</button>
            <button type="button" disabled={busy} onClick={() => void changeTrack(track, 'approve')} className="rounded-lg bg-teal-600 px-3 py-1.5 font-bold text-white disabled:opacity-50">{t('class_sound.approve')}</button></>}
          {(teacher || track.added_by === user.id) && <button type="button" disabled={busy} onClick={() => void changeTrack(track, 'delete')} className="rounded-lg px-2 py-1 text-red-600 disabled:opacity-50">{t(teacher ? 'class_sound.reject' : 'class_sound.withdraw')}</button>}
        </div>)}
      </div>}
      <p className="text-xs text-gray-500">{t('class_sound.youtube_notice')}</p>
    </>}
  </section>
}
