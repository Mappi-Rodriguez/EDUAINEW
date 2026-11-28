import './Ruleta.css'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ListOrdered, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../contexts/AuthContext'
import { CLASES_EDUAI } from '../data/clases'
import { cargarEstudiantesDocente, type EstudianteDocente } from '../lib/estudiantesDocente'
import { isSupabaseConfigured } from '../lib/supabase'

const colors = ['#7c3aed', '#2563eb', '#0891b2', '#059669', '#d97706', '#db2777']
const spinDuration = 4500

function randomIndex(count: number) {
  const limit = Math.floor(0x100000000 / count) * count
  const value = new Uint32Array(1)
  do { crypto.getRandomValues(value) } while (value[0] >= limit)
  return value[0] % count
}

export default function Ruleta() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const [classId, setClassId] = useState('')
  const [students, setStudents] = useState<EstudianteDocente[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [spinning, setSpinning] = useState(false)
  const [rotation, setRotation] = useState(0)
  const [winner, setWinner] = useState<EstudianteDocente | null>(null)
  const [history, setHistory] = useState<Record<string, EstudianteDocente[]>>({})
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const selectedClass = CLASES_EDUAI.find(clase => String(clase.id) === classId)

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])

  useEffect(() => {
    let cancelled = false
    setStudents([])
    setWinner(null)
    setError('')
    setLoading(false)
    if (!selectedClass || user?.rol !== 'teacher') return
    if (!isSupabaseConfigured) {
      setError(t('roulette.configure'))
      return
    }
    setLoading(true)
    cargarEstudiantesDocente([{ grade: selectedClass.grado, section: selectedClass.seccion }], [])
      .then(result => {
        if (cancelled) return
        if (result.error) {
          setError(t('roulette.load_error', { error: result.error }))
          setStudents([])
        } else {
          setStudents(result.estudiantes.sort((a, b) =>
            `${a.first_name} ${a.last_name}`.localeCompare(`${b.first_name} ${b.last_name}`)))
        }
      })
      .catch(caught => {
        if (!cancelled) setError(t('roulette.load_error', { error: caught instanceof Error ? caught.message : String(caught) }))
      })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [selectedClass, user?.rol, t])

  const background = useMemo(() => {
    if (!students.length) return '#e2e8f0'
    return `conic-gradient(${students.map((_, index) =>
      `${colors[index % colors.length]} ${index * 100 / students.length}% ${(index + 1) * 100 / students.length}%`).join(', ')})`
  }, [students])

  const spin = () => {
    if (!students.length || spinning) return
    try {
      const index = randomIndex(students.length)
      const target = (360 - (index + 0.5) * 360 / students.length) % 360
      const current = ((rotation % 360) + 360) % 360
      const delta = ((target - current + 360) % 360) + 1800
      setWinner(null)
      setSpinning(true)
      setRotation(rotation + delta)
      timer.current = setTimeout(() => {
        setWinner(students[index])
        setHistory(currentHistory => ({
          ...currentHistory,
          [classId]: [...(currentHistory[classId] ?? []), students[index]],
        }))
        setSpinning(false)
        timer.current = null
      }, spinDuration)
    } catch (caught) {
      setError(t('roulette.random_error'))
      console.error('No se pudo iniciar el sorteo:', caught)
    }
  }

  if (user?.rol !== 'teacher') return <p role="status">{t('roulette.teacher_only')}</p>

  return (
   <div className="edu-ruleta mx-auto max-w-6xl space-y-6 p-4 sm:p-6">

  <header className="ru-banner">

    <div className="ru-content">
      <h1 className="ru-title">
        Ruleta de <span>estudiantes</span>
      </h1>
      <div className="ru-line" />
    </div>

    <div className="ru-stars" aria-hidden="true">
      <span>✦</span>
      <span>✧</span>
      <span>✦</span>
      <span>✧</span>
      <span>✦</span>
      <span>✧</span>
    </div>

  </header>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section className="rounded-3xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-eduai-surface sm:p-7">
          <label className="block text-sm font-semibold text-gray-700 dark:text-gray-200">
            {t('roulette.choose_class')}
            <select value={classId} disabled={spinning} onChange={event => setClassId(event.target.value)} className="mt-2 block w-full rounded-xl border border-gray-200 bg-white px-3 py-3 dark:border-gray-600 dark:bg-eduai-surface">
              <option value="">{t('roulette.select_class')}</option>
              {CLASES_EDUAI.map(clase => <option key={clase.id} value={clase.id}>{clase.etiqueta} · {clase.materia}</option>)}
            </select>
          </label>
          {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-200">{error}</p>}
          {loading && <p role="status" className="mt-4 text-sm text-gray-500">{t('roulette.loading')}</p>}
          {classId && !loading && !error && !students.length && <p className="mt-4 text-sm text-gray-500">{t('roulette.empty')}</p>}
          <div className="relative mx-auto mt-8 w-full max-w-[360px]">
            <div aria-hidden="true" className="absolute left-1/2 top-[-10px] z-10 -translate-x-1/2 border-x-[12px] border-t-[22px] border-x-transparent border-t-gray-900 dark:border-t-white" />
            <div aria-hidden="true" className="relative aspect-square overflow-hidden rounded-full border-[8px] border-white shadow-xl dark:border-gray-700" style={{ background, transform: `rotate(${rotation}deg)`, transition: spinning ? `transform ${spinDuration}ms cubic-bezier(.15,.7,.15,1)` : 'none' }}>
              {students.length <= 24 && students.map((student, index) => {
                const angle = (index + 0.5) * 360 / students.length
                return <span key={student.id} className="absolute left-1/2 top-1/2 w-[40%] origin-left truncate pl-5 text-xs font-bold text-white" style={{ transform: `rotate(${angle - 90}deg) translateY(-50%)` }}>{student.first_name}</span>
              })}
              <div className="absolute left-1/2 top-1/2 h-10 w-10 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-white bg-eduai-deep" />
            </div>
          </div>
          <div className="mt-6 text-center">
            <button type="button" disabled={!students.length || loading || spinning || !!error} onClick={spin} className="rounded-xl bg-eduai-primary px-8 py-3 font-bold text-white shadow disabled:cursor-not-allowed disabled:opacity-50">{spinning ? t('roulette.spinning') : t('roulette.spin')}</button>
            <p aria-live="polite" className="mt-4 min-h-7 text-lg font-bold text-eduai-deep dark:text-white">{winner && t('roulette.winner', { name: `${winner.first_name} ${winner.last_name}` })}</p>
          </div>
        </section>
        <div className="space-y-5">
        <section className="rounded-3xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
          <h2 className="flex items-center gap-2 font-bold text-eduai-deep dark:text-white"><Users className="h-5 w-5 text-eduai-primary" />{t('roulette.participants', { count: students.length })}</h2>
          <ul className="mt-4 max-h-96 space-y-2 overflow-auto text-sm text-gray-700 dark:text-gray-200">
            {students.map(student => <li key={student.id} className="rounded-lg bg-gray-50 px-3 py-2 dark:bg-white/5">{student.first_name} {student.last_name}</li>)}
          </ul>
        </section>
        <section className="rounded-3xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
          <h2 className="flex items-center gap-2 font-bold text-eduai-deep dark:text-white"><ListOrdered className="h-5 w-5 text-eduai-primary" />{t('roulette.history')}</h2>
          <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">{t('roulette.history_note')}</p>
          {!(history[classId]?.length) ? <p className="mt-4 text-sm text-gray-500 dark:text-gray-400">{t('roulette.history_empty')}</p>
            : <ol className="mt-4 max-h-96 space-y-2 overflow-auto text-sm text-gray-700 dark:text-gray-200">
              {history[classId].map((student, index) => <li key={index} className="flex items-center gap-3 rounded-lg bg-gray-50 px-3 py-2 dark:bg-white/5">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-200">{index + 1}</span>
                <span>{student.first_name} {student.last_name}</span>
              </li>)}
            </ol>}
        </section>
        </div>
      </div>
    </div>
  )
}
