import { useState } from 'react'
import { Heart, Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'

const emociones = [
  { id: 'happy', icono: '😊' },
  { id: 'calm', icono: '😌' },
  { id: 'tired', icono: '😴' },
  { id: 'worried', icono: '😟' },
  { id: 'sad', icono: '💙' },
] as const

type Emocion = typeof emociones[number]['id']

export default function MotivacionEstudiante() {
  const { t } = useTranslation()
  const [emocion, setEmocion] = useState<Emocion | null>(null)
  const hoy = new Date()
  const dia = Math.floor(Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()) / 86400000)
  const mensajes = [0, 1, 2].map((desplazamiento) => (dia + desplazamiento) % 6 + 1)

  return (
    <section aria-labelledby="student-motivation-title" className="rounded-3xl border border-violet-100 bg-gradient-to-br from-white via-violet-50/60 to-blue-50 p-5 shadow-sm dark:border-gray-700 dark:from-eduai-surface dark:via-eduai-surface dark:to-indigo-950/30 sm:p-6">
      <div className="flex items-start gap-3">
        <span className="rounded-2xl bg-violet-100 p-3 text-violet-600 dark:bg-violet-900/40 dark:text-violet-300"><Heart className="h-5 w-5" /></span>
        <div>
          <h2 id="student-motivation-title" className="text-lg font-bold text-eduai-deep dark:text-white">{t('motivation.title')}</h2>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">{t('motivation.description')}</p>
        </div>
      </div>
      <div role="group" aria-label={t('motivation.choose')} className="mt-4 flex flex-wrap gap-2">
        {emociones.map((opcion) => (
          <button key={opcion.id} type="button" aria-pressed={emocion === opcion.id} onClick={() => setEmocion(opcion.id)} className={`rounded-full border px-3 py-2 text-sm font-semibold transition ${emocion === opcion.id ? 'border-violet-600 bg-violet-600 text-white' : 'border-violet-100 bg-white text-gray-700 hover:border-violet-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200'}`}>
            <span aria-hidden="true">{opcion.icono}</span> {t(`motivation.emotions.${opcion.id}`)}
          </button>
        ))}
      </div>
      {emocion ? (
        <div aria-live="polite" className="mt-4 grid gap-2 md:grid-cols-3">
          {mensajes.map((numero) => (
            <p key={numero} className="flex gap-2 rounded-2xl bg-white/90 p-3 text-sm leading-relaxed text-gray-700 dark:bg-gray-800 dark:text-gray-200">
              <Sparkles className="mt-0.5 h-4 w-4 flex-shrink-0 text-violet-500" />
              {t(`motivation.messages.${emocion}_${numero}`)}
            </p>
          ))}
        </div>
      ) : <p className="mt-4 text-sm text-gray-500 dark:text-gray-400">{t('motivation.prompt')}</p>}
      <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">{t('motivation.privacy')}</p>
    </section>
  )
}
