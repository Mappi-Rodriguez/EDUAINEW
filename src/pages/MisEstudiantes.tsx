import './MisEstudiantes.css'
import koraEstudiantes from '../assets/kora-estudiantes.png'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Search, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../contexts/AuthContext'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { cargarEstudiantesDocente, type EstudianteDocente } from '../lib/estudiantesDocente'
import { CLASES_EDUAI } from '../data/clases'

interface LibroCalificaciones {
  student_id: string
  evaluations: number[]
  grade: string | null
  section: string | null
}

function promedioEstudiante(evaluaciones: number[] | undefined) {
  const notas = (evaluaciones || []).map(Number).filter((nota) => nota > 0 && nota <= 20)
  return notas.length ? notas.reduce((suma, nota) => suma + nota, 0) / notas.length : null
}

export default function MisEstudiantes() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const [estudiantes, setEstudiantes] = useState<EstudianteDocente[]>([])
  const [libros, setLibros] = useState<Record<string, number[]>>({})
  const [busqueda, setBusqueda] = useState('')
  const [cursoId, setCursoId] = useState('all')
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelado = false

    const cargar = async () => {
      if (!user || user.rol !== 'teacher') {
        setError(t('students.teacher_only'))
        setEstudiantes([])
        setLibros({})
        setCargando(false)
        return
      }
      if (!isSupabaseConfigured) {
        setError(t('students.supabase_required'))
        setEstudiantes([])
        setLibros({})
        setCargando(false)
        return
      }

      setCargando(true)
      setError('')
      setEstudiantes([])
      setLibros({})
      const [contenidosResult, librosResult] = await Promise.all([
        supabase
          .from('class_contents')
          .select('class_grade,class_section')
          .eq('teacher_id', user.id)
          .is('archived_at', null),
        supabase
          .from('student_gradebooks')
          .select('student_id,evaluations,grade,section')
          .eq('teacher_id', user.id),
      ])

      if (cancelado) return

      const librosDocente = (librosResult.data || []) as LibroCalificaciones[]
      const perfilesResult = await cargarEstudiantesDocente(
        [
          ...((contenidosResult.data || []) as { class_grade: string; class_section: string }[])
            .map((contenido) => ({ grade: contenido.class_grade, section: contenido.class_section })),
          ...librosDocente.map((libro) => ({ grade: libro.grade, section: libro.section })),
        ],
        librosDocente.map((libro) => libro.student_id),
      )
      if (cancelado) return

      const clasesValidas = new Set(CLASES_EDUAI.map((clase) => `${clase.grado}:${clase.seccion}`))
      const listaEstudiantes = perfilesResult.estudiantes.filter((estudiante) =>
        estudiante.grade !== null
        && estudiante.section !== null
        && clasesValidas.has(`${estudiante.grade}:${estudiante.section}`)
      )
      setEstudiantes(listaEstudiantes)

      const errores = [
        contenidosResult.error
          ? t('students.load_error', { error: contenidosResult.error.message })
          : '',
        perfilesResult.error
          ? t('students.load_error', { error: perfilesResult.error })
          : '',
      ].filter(Boolean)

      if (librosResult.error) {
        errores.push(t('students.grades_unavailable', { error: librosResult.error.message }))
        setLibros({})
      } else {
        setLibros(Object.fromEntries(
          librosDocente.map((libro) => [libro.student_id, libro.evaluations]),
        ))
      }
      setError(errores.join(' · '))
      setCargando(false)
    }

    void cargar()
    return () => { cancelado = true }
  }, [user?.id, user?.rol, t])

  const estudiantesFiltrados = useMemo(() => {
    const termino = busqueda.trim().toLocaleLowerCase()
    return estudiantes.filter((estudiante) => {
      const clase = CLASES_EDUAI.find((opcion) =>
        opcion.grado === estudiante.grade && opcion.seccion === estudiante.section
      )
      const coincideCurso = cursoId === 'all' || String(clase?.id) === cursoId
      const nombre = `${estudiante.first_name} ${estudiante.last_name}`.toLocaleLowerCase()
      return coincideCurso && (!termino || nombre.includes(termino))
    })
  }, [busqueda, cursoId, estudiantes])

  return (
  <div className="edu-mis-estudiantes mx-auto max-w-7xl space-y-6">

  <header className="me-banner">

    <div className="me-banner-content">

      <h1 className="me-title">
        Mis <span>estudiantes</span>
      </h1>

      <div className="me-line" />

      <h2 className="me-phrase">
        Cada estudiante, una nueva historia.
      </h2>

      <p className="me-description">
        {t('students.description')}
      </p>

      <div className="me-count">
        <Users size={19} />
        {cargando ? '…' : t('students.count', {
          count: estudiantes.length
        })}
      </div>

    </div>

    <div className="me-illustration">
      <img src={koraEstudiantes} alt="" />
    </div>

    <div className="me-stars" aria-hidden="true">
      <span>✦</span>
      <span>✧</span>
      <span>✦</span>
      <span>✧</span>
      <span>✦</span>
      <span>✧</span>
      <span>✦</span>
      <span>✧</span>
    </div>

  </header>

      {error && (
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-900/20 dark:text-amber-200">
          {error}
        </p>
      )}

      <section className="grid gap-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-eduai-surface sm:grid-cols-[1fr_260px]">
        <label className="relative block">
          <span className="sr-only">{t('students.search')}</span>
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="search"
            value={busqueda}
            onChange={(event) => setBusqueda(event.target.value)}
            placeholder={t('students.search')}
            className="w-full rounded-xl border border-gray-200 bg-white py-2.5 pl-10 pr-3 text-sm dark:border-gray-600 dark:bg-eduai-deep/30 dark:text-white"
          />
        </label>
        <label className="text-sm font-semibold text-gray-700 dark:text-gray-200">
          <span className="sr-only">{t('students.course_filter')}</span>
          <select
            value={cursoId}
            onChange={(event) => setCursoId(event.target.value)}
            className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 dark:border-gray-600 dark:bg-eduai-deep/30 dark:text-white"
          >
            <option value="all">{t('students.all_courses')}</option>
            {CLASES_EDUAI.map((clase) => (
              <option key={clase.id} value={String(clase.id)}>{clase.etiqueta} · {clase.materia}</option>
            ))}
          </select>
        </label>
      </section>

      {cargando ? (
        <p role="status" className="rounded-2xl bg-white p-10 text-center text-sm text-gray-500 dark:bg-eduai-surface">
          {t('students.loading')}
        </p>
      ) : estudiantesFiltrados.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-gray-300 bg-white p-10 text-center text-sm text-gray-500 dark:border-gray-700 dark:bg-eduai-surface">
          {busqueda || cursoId !== 'all' ? t('students.no_results') : t('students.empty')}
        </p>
      ) : (
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {estudiantesFiltrados.map((estudiante) => {
            const clase = CLASES_EDUAI.find((opcion) =>
              opcion.grado === estudiante.grade && opcion.seccion === estudiante.section
            )
            const promedio = promedioEstudiante(libros[estudiante.id])
            const estadoPromedio = promedio === null
              ? 'no_grades'
              : promedio >= 14
                ? 'high_performance'
                : promedio < 11
                  ? 'needs_support'
                  : 'in_progress'

            return (
              <article key={estudiante.id} className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
                <div className="flex items-start gap-3">
                  <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full bg-blue-100 font-bold text-eduai-primary dark:bg-blue-900/40 dark:text-blue-200">
                    {`${estudiante.first_name.charAt(0)}${estudiante.last_name.charAt(0)}`.toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <h2 className="truncate font-bold text-gray-800 dark:text-white">
                      {estudiante.first_name} {estudiante.last_name}
                    </h2>
                    <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                      {clase ? `${clase.etiqueta} · ${clase.materia}` : t('students.class_unassigned')}
                    </p>
                  </div>
                </div>
                <div className="mt-5 flex items-center justify-between gap-3 border-t border-gray-100 pt-4 dark:border-gray-700">
                  <div>
                    <p className="text-xs text-gray-500 dark:text-gray-400">{t('students.objective_average')}</p>
                    <p className="mt-1 font-bold text-eduai-deep dark:text-white">
                      {promedio === null ? '—' : `${promedio.toFixed(1)} / 20`}
                    </p>
                    <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{t(`students.${estadoPromedio}`)}</p>
                  </div>
                  <Link
                    to="/calificaciones"
                    className="rounded-lg bg-blue-50 px-3 py-2 text-xs font-bold text-eduai-primary transition hover:bg-blue-100 dark:bg-blue-900/30 dark:text-blue-200"
                  >
                    {t('students.follow_up')}
                  </Link>
                </div>
              </article>
            )
          })}
        </section>
      )}
    </div>
  )
}
