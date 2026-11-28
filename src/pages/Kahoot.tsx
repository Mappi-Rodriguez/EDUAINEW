import { useEffect, useRef, useState } from 'react'
import { Gamepad2, Maximize, Minimize } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { isSupabaseConfigured } from '../lib/supabase'

export default function Kahoot() {
  const { t, i18n } = useTranslation()
  const kahootUrl = `${import.meta.env.BASE_URL}kahoot/index.html`
  const frame = useRef<HTMLIFrameElement>(null)
  const container = useRef<HTMLDivElement>(null)
  const [fullscreen, setFullscreen] = useState(false)
  const [error, setError] = useState(false)
  const language = i18n.resolvedLanguage === 'en' ? 'en' : 'es'

  const sendLanguage = () => frame.current?.contentWindow?.postMessage({
    type: 'eduai-edunix-language', language,
  }, window.location.origin)

  useEffect(() => {
    sendLanguage()
  }, [language])

  useEffect(() => {
    const update = () => setFullscreen(document.fullscreenElement === container.current)
    document.addEventListener('fullscreenchange', update)
    return () => document.removeEventListener('fullscreenchange', update)
  }, [])

  const toggleFullscreen = async () => {
    setError(false)
    try {
      if (document.fullscreenElement === container.current) await document.exitFullscreen()
      else if (container.current) await container.current.requestFullscreen()
    } catch (caught) {
      console.error('No se pudo cambiar la pantalla completa de Edunix:', caught)
      setError(true)
    }
  }

  return (
    <div ref={container} className="flex h-full flex-col bg-white">
      <div className="flex shrink-0 items-center justify-between border-b border-blue-900 bg-blue-700 px-6 py-3 text-white">
        <div className="flex items-center gap-3">
          <Gamepad2 className="h-5 w-5" />
          <span className="text-sm font-bold uppercase tracking-wide">Edunix</span>
        </div>
        <button type="button" onClick={() => void toggleFullscreen()} className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold hover:bg-white/10">
          {fullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
          {t(fullscreen ? 'edunix.exit_fullscreen' : 'edunix.fullscreen')}
        </button>
      </div>
      {error && <p role="alert" className="bg-red-50 px-4 py-2 text-sm text-red-700">{t('edunix.fullscreen_error')}</p>}
      <div className="relative min-h-[calc(100vh-180px)] w-full flex-1 bg-gray-50">
        <iframe ref={frame} src={kahootUrl} className="absolute inset-0 h-full w-full border-none"
          onLoad={() => {
            frame.current?.contentWindow?.postMessage({
              type: 'eduai-kahoot-config',
              url: isSupabaseConfigured ? import.meta.env.VITE_SUPABASE_URL : '',
              key: isSupabaseConfigured ? import.meta.env.VITE_SUPABASE_ANON_KEY : '',
            }, window.location.origin)
            sendLanguage()
          }}
          title="Edunix" allow="camera; microphone; fullscreen; autoplay" allowFullScreen
          sandbox="allow-same-origin allow-scripts allow-forms allow-modals allow-popups allow-top-navigation" />
      </div>
    </div>
  )
}
