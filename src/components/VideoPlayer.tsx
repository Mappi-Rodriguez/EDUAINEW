import { useState } from 'react'
import { ExternalLink, Maximize2, Minimize2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useVideoPlayer } from '../contexts/VideoPlayerContext'

export default function VideoPlayer() {
  const { t } = useTranslation()
  const { activo, cerrar } = useVideoPlayer()
  const [ampliado, setAmpliado] = useState(false)

  if (!activo) return null

  const id = encodeURIComponent(activo.id)
  const parametros = new URLSearchParams()
  if (activo.autoplay) parametros.set('autoplay', '1')
  if (!activo.esPlaylist && activo.siguientes?.length) parametros.set('playlist', activo.siguientes.join(','))
  const query = parametros.toString()
  const src = activo.esPlaylist
    ? `https://www.youtube-nocookie.com/embed/videoseries?list=${id}${query ? `&${query}` : ''}`
    : `https://www.youtube-nocookie.com/embed/${id}${query ? `?${query}` : ''}`
  const youtubeUrl = activo.esPlaylist
    ? `https://www.youtube.com/playlist?list=${id}`
    : `https://www.youtube.com/watch?v=${id}`

  return <section aria-label={t('video_player.label')} className={`fixed bottom-24 right-4 z-20 w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-gray-700 bg-gray-900 shadow-2xl transition-[max-width] ${ampliado ? 'max-w-[640px]' : 'max-w-[320px]'}`}>
    <header className="flex items-center gap-2 px-3 py-2 text-white">
      <span className="min-w-0 flex-1 truncate text-sm font-semibold" title={activo.title}>{activo.title}</span>
      <a href={youtubeUrl} target="_blank" rel="noopener noreferrer" aria-label={t('sound.open_youtube')} title={t('sound.open_youtube')} className="rounded-lg p-2 text-gray-300 hover:bg-white/10 hover:text-white"><ExternalLink className="h-4 w-4" /></a>
      <button type="button" onClick={() => setAmpliado(value => !value)} aria-label={t(ampliado ? 'video_player.minimize' : 'video_player.expand')} title={t(ampliado ? 'video_player.minimize' : 'video_player.expand')} className="rounded-lg p-2 text-gray-300 hover:bg-white/10 hover:text-white">
        {ampliado ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
      </button>
      <button type="button" onClick={cerrar} aria-label={t('video_player.stop')} title={t('video_player.stop')} className="rounded-lg p-2 text-gray-300 hover:bg-red-600 hover:text-white"><X className="h-4 w-4" /></button>
    </header>
    <iframe title={activo.title} src={src} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowFullScreen
      referrerPolicy="strict-origin-when-cross-origin" className="aspect-video min-h-[200px] w-full border-0 bg-black" />
    <p className="px-3 py-2 text-xs text-gray-300">{t('video_player.notice')}</p>
  </section>
}
