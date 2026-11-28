import { useEffect, useRef, useState } from 'react'
import { Mic, MicOff, Volume2, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { understandVoice, type VoiceLanguage } from '../data/voiceGuide'

interface Recognition {
  lang: string
  continuous: boolean
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition
  webkitSpeechRecognition?: new () => Recognition
}

export default function KoraVoice({ role, setDarkMode }: {
  role: 'student' | 'teacher' | 'admin'
  setDarkMode: (dark: boolean) => void
}) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const [language, setLanguage] = useState<VoiceLanguage>(i18n.resolvedLanguage === 'en' ? 'en' : 'es')
  const [open, setOpen] = useState(false)
  const [listening, setListening] = useState(false)
  const [message, setMessage] = useState('')
  const recognitionRef = useRef<Recognition | null>(null)

  useEffect(() => () => {
    const recognition = recognitionRef.current
    if (recognition) {
      recognition.onresult = null
      recognition.onerror = null
      recognition.onend = null
      recognition.abort()
    }
    window.speechSynthesis?.cancel()
  }, [])

  const speak = (text: string) => {
    setMessage(text)
    if (!window.speechSynthesis) return
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = language === 'en' ? 'en-US' : 'es-ES'
    window.speechSynthesis.speak(utterance)
  }

  const start = () => {
    const speechWindow = window as SpeechWindow
    const Constructor = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition
    if (!Constructor) {
      setMessage(t('voice.unsupported'))
      return
    }
    const recognition = new Constructor()
    recognition.lang = language === 'en' ? 'en-US' : 'es-ES'
    recognition.continuous = false
    recognitionRef.current = recognition
    recognition.onresult = event => {
      const text = event.results[0]?.[0]?.transcript || ''
      const normalized = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      const themeCommand = /^(activa|activar|pon|cambia a|enable|turn on|switch to)\s+/.test(normalized) || /^(modo oscuro|modo claro|dark mode|light mode)[.!?]*$/.test(normalized)
      if (themeCommand && /\b(modo oscuro|dark mode)\b/.test(normalized)) {
        setDarkMode(true)
        speak(language === 'es' ? 'Modo oscuro activado.' : 'Dark mode enabled.')
      } else if (themeCommand && /\b(modo claro|light mode)\b/.test(normalized)) {
        setDarkMode(false)
        speak(language === 'es' ? 'Modo claro activado.' : 'Light mode enabled.')
      } else {
        const result = understandVoice(text, role, language)
        if (!result) {
          speak(language === 'es' ? 'No entendí. Di, por ejemplo, abre mis clases o cómo funcionan las calificaciones.' : 'I did not understand. Try open my classes or how do grades work.')
          return
        }
        speak(result.message)
        if (result.path) navigate(result.path)
      }
    }
    recognition.onerror = event => {
      setMessage(event.error === 'not-allowed' || event.error === 'service-not-allowed'
        ? t('voice.permission_error')
        : t('voice.recognition_error', { error: event.error }))
    }
    recognition.onend = () => {
      if (recognitionRef.current === recognition) recognitionRef.current = null
      setListening(false)
    }
    try {
      window.speechSynthesis?.cancel()
      recognition.start()
      setListening(true)
      setMessage('')
    } catch (error) {
      recognitionRef.current = null
      setListening(false)
      setMessage(t('voice.start_error', { error: error instanceof Error ? error.message : String(error) }))
    }
  }

  const close = () => {
    const recognition = recognitionRef.current
    if (recognition) {
      recognition.onresult = null
      recognition.onerror = null
      recognition.onend = null
      recognition.abort()
      recognitionRef.current = null
      setListening(false)
    }
    window.speechSynthesis?.cancel()
    setOpen(false)
  }

  return (
    <div className="pointer-events-none fixed bottom-6 right-6 z-50 flex flex-col items-end gap-3">
      {open && <section aria-label={t('voice.title')} className="pointer-events-auto w-80 max-w-[calc(100vw-3rem)] rounded-2xl border border-violet-100 bg-white p-4 shadow-xl dark:border-gray-700 dark:bg-gray-800">
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-eduai-deep dark:text-white">{t('voice.title')}</h2>
          <button type="button" onClick={close} aria-label={t('voice.close')} className="rounded-lg p-1 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700"><X className="h-5 w-5" /></button>
        </div>
        <label className="mt-3 block text-xs font-semibold text-gray-600 dark:text-gray-300">
          {t('voice.language')}
          <select value={language} disabled={listening} onChange={event => setLanguage(event.target.value === 'en' ? 'en' : 'es')} className="mt-1 w-full rounded-lg border border-gray-200 bg-white p-2 text-sm dark:border-gray-600 dark:bg-gray-700">
            <option value="es">Español</option><option value="en">English</option>
          </select>
        </label>
        <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">{t('voice.example')}</p>
        <button type="button" onClick={() => listening ? recognitionRef.current?.stop() : start()} className={`mt-3 flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-white ${listening ? 'bg-red-500' : 'bg-violet-600 hover:bg-violet-700'}`}>
          {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          {t(listening ? 'voice.stop_listening' : 'voice.listen')}
        </button>
        <p role="status" aria-live="polite" className="mt-2 text-sm text-gray-700 dark:text-gray-200">{listening ? t('voice.listening') : message}</p>
        <p className="mt-2 text-[10px] leading-relaxed text-gray-500 dark:text-gray-400">{t('voice.privacy')}</p>
      </section>}
      {!open && <button type="button" onClick={() => setOpen(true)} aria-label={t('voice.title')} title={t('voice.title')} className="pointer-events-auto flex h-14 w-14 items-center justify-center rounded-full bg-eduai-primary text-white shadow-xl transition hover:scale-105">
        <Volume2 className="h-6 w-6" />
      </button>}
    </div>
  )
}
