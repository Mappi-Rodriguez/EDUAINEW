import './MisClases.css';
import clasesBanner from '../assets/mis-clases-banner.png';
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { BookOpen, Users, Clock, Plus } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { CLASES_EDUAI } from '../data/clases'
import { useTranslation } from 'react-i18next'

interface AlumnoClase {
  id: string
  first_name: string
  last_name: string
  grade: string | null
  section: string | null
}

interface CursoAsignado {
  id: string
  name: string
  description: string | null
  color: string | null
  class_grade?: string | null
  class_section?: string | null
}

export default function MisClases() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { user } = useAuth()
  const [filtroActivo, setFiltroActivo] = useState('Todos')
  const [alumnos, setAlumnos] = useState<AlumnoClase[]>([])
  const [cursosAsignados, setCursosAsignados] = useState<CursoAsignado[]>([])
  const [cargando, setCargando] = useState(true)
  const [estado, setEstado] = useState('')
  const [crearAbierto, setCrearAbierto] = useState(false)
  const [nombreCurso, setNombreCurso] = useState('')
  const [descripcionCurso, setDescripcionCurso] = useState('')
  const [salonCurso, setSalonCurso] = useState('')
  const [guardandoCurso, setGuardandoCurso] = useState(false)
  const [errorCurso, setErrorCurso] = useState('')
  const [mensajeCurso, setMensajeCurso] = useState('')
  const [recarga, setRecarga] = useState(0)

  useEffect(() => {
    let cancelado = false

    const cargarAlumnos = async () => {
      if (!user || !isSupabaseConfigured) {
        setAlumnos([])
        setEstado(t('classes.configure_supabase'))
        setCargando(false)
        return
      }

      setCargando(true)
      try {
        let consultaCursos = supabase.from('courses').select('*').order('created_at', { ascending: false })
        if (user.rol !== 'student') consultaCursos = consultaCursos.eq('teacher_id', user.id)
        const { data: cursos, error: errorCursos } = await consultaCursos.returns<CursoAsignado[]>()
        if (cancelado) return
        if (errorCursos) {
          setCursosAsignados([])
          setEstado(t('classes.load_courses_error', { error: errorCursos.message }))
          return
        }
        setCursosAsignados(cursos ?? [])
        if (user.rol === 'student') {
          setAlumnos([])
          setEstado('')
          return
        }

        const { data, error } = await supabase
          .from('profiles')
          .select('id,first_name,last_name,grade,section')
          .eq('role', 'student')

        if (cancelado) return
        if (error) {
          setEstado(t('classes.load_students_error', { error: error.message }))
          setAlumnos([])
        } else {
          setEstado('')
          setAlumnos((data || []) as AlumnoClase[])
        }
      } catch (error) {
        if (!cancelado) {
          setEstado(user.rol === 'student'
            ? t('classes.load_courses_error', { error: error instanceof Error ? error.message : t('classes.connection_error') })
            : t('classes.load_students_error', { error: error instanceof Error ? error.message : t('classes.connection_error') }))
          setAlumnos([])
          setCursosAsignados([])
        }
      } finally {
        if (!cancelado) setCargando(false)
      }
    }

    void cargarAlumnos()
    return () => { cancelado = true }
  }, [user, t, recarga])

  async function crearCurso(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (user?.rol !== 'teacher' || guardandoCurso) return
    const salon = CLASES_EDUAI.find(clase => String(clase.id) === salonCurso)
    if (!salon || !nombreCurso.trim()) { setErrorCurso(t('classes.course_required')); return }
    if (!isSupabaseConfigured) { setErrorCurso(t('classes.configure_supabase')); return }
    setGuardandoCurso(true)
    setErrorCurso('')
    setMensajeCurso('')
    try {
      const { error } = await supabase.rpc('create_class_course', {
        p_name: nombreCurso.trim(), p_description: descripcionCurso.trim(),
        p_grade: salon.grado, p_section: salon.seccion,
      })
      if (error) throw new Error(error.message)
      setNombreCurso(''); setDescripcionCurso(''); setSalonCurso(''); setCrearAbierto(false)
      setMensajeCurso(t('classes.course_created'))
      setRecarga(value => value + 1)
    } catch (error) {
      setErrorCurso(t('classes.create_error', { error: error instanceof Error ? error.message : t('classes.connection_error') }))
    } finally { setGuardandoCurso(false) }
  }

  const clasesUsuario = CLASES_EDUAI.filter((clase) =>
    user?.rol !== 'student' || clase.grado === user.grado
  ).map((clase) => ({
    ...clase,
    estudiantes: alumnos.filter((alumno) =>
      alumno.grade === clase.grado && alumno.section === clase.seccion
    ).length,
  }))

  const clasesFiltradas = (filtroActivo === 'Todos'
    ? clasesUsuario
    : clasesUsuario.filter((clase) => clase.filtro === filtroActivo))
  const cursosEstudiante = [
    ...cursosAsignados.map((curso) => ({
      ...curso,
      claseId: curso.class_grade && curso.class_section ? curso.id : CLASES_EDUAI.find((clase) =>
        clase.materia.toLowerCase() === curso.name.toLowerCase()
        && clase.grado === user?.grado
      )?.id,
    })),
    ...clasesUsuario.filter(clase => !cursosAsignados.some(curso =>
      !curso.class_grade && curso.name.toLowerCase() === clase.materia.toLowerCase(),
    )).map((clase) => ({
      id: String(clase.id),
      name: clase.materia,
      description: null,
      color: null,
      claseId: clase.id,
    })),
  ]

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">

<header className="mc-banner">

  <div className="mc-aurora mc-aurora-1" />
  <div className="mc-aurora mc-aurora-2" />

  <span className="mc-star mc-star-1">✦</span>
  <span className="mc-star mc-star-2">✧</span>
  <span className="mc-star mc-star-3">✦</span>
  <span className="mc-star mc-star-4">✧</span>
  <span className="mc-star mc-star-5">✦</span>

  <div className="mc-banner-content">


<h1
  className="mc-title"
  style={{
    fontFamily: "'Sora', sans-serif",
    fontSize: "56px",
    fontWeight: 800,
    letterSpacing: "-2px",
    lineHeight: 1.2,
    color: "#f1faff"
  }}
>
  Mis{" "}
  <b
    className="mc-clases-texto"
    style={{
      fontFamily: "'Sora', sans-serif",
      fontSize: "inherit",
      fontWeight: 800,
      fontStyle: "normal",
      letterSpacing: "inherit",
      color: "#80eaff",
      background: "linear-gradient(110deg, #c5ffff, #6ef2ff, #70bfff)",
      WebkitBackgroundClip: "text",
      WebkitTextFillColor: "transparent"
    }}
  >
    clases
  </b>
</h1>


    <div className="mc-title-line" />

    <h2 className="mc-subtitle">
      Aprende, explora y descubre.
    </h2>

    <p className="mc-description">
      {user?.rol === 'student'
        ? t('classes.student_description')
        : t('classes.teacher_description')}
    </p>

  </div>

  <div className="mc-illustration">

    <div className="mc-halo" />
    <div className="mc-orbit mc-orbit-1" />
    <div className="mc-orbit mc-orbit-2" />

    <img
      src={clasesBanner}
      alt="Mis clases"
      className="mc-banner-image"
    />

  </div>

</header>

      {user?.rol === 'teacher' && <button type="button" onClick={() => { setCrearAbierto(open => !open); setErrorCurso('') }}
        className="inline-flex items-center gap-2 rounded-xl bg-eduai-primary px-5 py-3 text-sm font-bold text-white"><Plus className="h-5 w-5" />{t('classes.create_course')}</button>}
      {crearAbierto && user?.rol === 'teacher' && <form onSubmit={event => void crearCurso(event)} className="space-y-4 rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-eduai-surface">
        <fieldset disabled={guardandoCurso} className="grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-semibold dark:text-white">{t('classes.course_name')}<input required maxLength={100} value={nombreCurso} onChange={event => setNombreCurso(event.target.value)} className="mt-2 w-full rounded-xl border border-gray-200 bg-transparent p-3 dark:border-gray-600" /></label>
          <label className="text-sm font-semibold dark:text-white">{t('classes.course_class')}<select required value={salonCurso} onChange={event => setSalonCurso(event.target.value)} className="mt-2 w-full rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-600 dark:bg-eduai-surface">
            <option value="">{t('roulette.select_class')}</option>{CLASES_EDUAI.map(clase => <option key={clase.id} value={clase.id}>{clase.etiqueta} · {clase.seccion}</option>)}
          </select></label>
          <label className="text-sm font-semibold dark:text-white sm:col-span-2">{t('classes.course_description')}<textarea maxLength={2000} value={descripcionCurso} onChange={event => setDescripcionCurso(event.target.value)} className="mt-2 w-full rounded-xl border border-gray-200 bg-transparent p-3 dark:border-gray-600" /></label>
          <button type="submit" className="rounded-xl bg-eduai-primary px-4 py-3 font-bold text-white">{t(guardandoCurso ? 'classes.creating' : 'classes.create_course')}</button>
        </fieldset>
      </form>}
      {errorCurso && <p role="alert" className="text-sm text-red-600 dark:text-red-300">{errorCurso}</p>}
      {mensajeCurso && <p role="status" className="text-sm text-teal-700 dark:text-teal-300">{mensajeCurso}</p>}
      {user?.rol === 'teacher' && !!cursosAsignados.filter(curso => curso.class_grade && curso.class_section).length && <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {cursosAsignados.filter(curso => curso.class_grade && curso.class_section).map(curso => <button key={curso.id} type="button" onClick={() => navigate(`/clases/${curso.id}`)} className="rounded-2xl border border-gray-100 bg-white p-6 text-left shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
          <BookOpen className="mb-3 h-8 w-8 text-eduai-primary" /><h2 className="text-xl font-bold dark:text-white">{curso.name}</h2>
          <p className="mt-2 text-sm text-gray-500">{curso.class_grade} · {curso.class_section}</p>{curso.description && <p className="mt-2 text-sm text-gray-500">{curso.description}</p>}
        </button>)}
      </div>}

      {user?.rol !== 'student' && (
        <div className="flex gap-2 overflow-x-auto pb-2">
          {['Todos', '8vo', '9vo'].map((filtro) => (
            <button
              key={filtro}
              type="button"
              onClick={() => setFiltroActivo(filtro)}
              className={`whitespace-nowrap rounded-full px-5 py-2 text-sm font-bold transition-all ${
                filtroActivo === filtro
                  ? 'bg-eduai-deep text-white shadow-md'
                  : 'border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:bg-eduai-surface dark:text-gray-200'
              }`}
            >
              {filtro === 'Todos' ? t('classes.all') : filtro === '9vo' ? '9.°' : '8.°'}
            </button>
          ))}
        </div>
      )}

      {estado && (
        <p role="status" className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:bg-amber-900/20 dark:text-amber-200">
          {estado}
        </p>
      )}

      {cargando ? (
        <p className="py-8 text-center text-sm text-gray-500">{t('classes.loading')}</p>
      ) : user?.rol === 'student' ? (
        cursosEstudiante.length > 0 ? (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {cursosEstudiante.map((curso) => (
              <article key={curso.id} className="rounded-2xl border border-gray-100 bg-white p-6 shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
                <BookOpen className="mb-4 h-8 w-8 text-eduai-primary" />
                <h2 className="text-xl font-bold text-eduai-deep dark:text-white">{curso.name}</h2>
                {curso.description && (
                  <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">{curso.description}</p>
                )}
                {curso.claseId !== undefined && (
                  <button
                    type="button"
                    onClick={() => navigate(`/clases/${curso.claseId}`)}
                    className="mt-5 text-sm font-semibold text-eduai-primary hover:underline"
                  >
                    {t('classes.open_course')}
                  </button>
                )}
              </article>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-10 text-center dark:border-gray-700 dark:bg-eduai-surface">
            <p className="text-gray-500 dark:text-gray-400">{t('classes.unassigned_class')}</p>
          </div>
        )
      ) : clasesFiltradas.length > 0 ? (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {clasesFiltradas.map((clase) => (
            <button
              key={clase.id}
              type="button"
              onClick={() => navigate(`/clases/${clase.id}`)}
              className="group relative overflow-hidden rounded-2xl border border-gray-100 bg-white p-6 text-left shadow-sm transition-all hover:-translate-y-1 hover:shadow-lg dark:border-gray-700 dark:bg-eduai-surface"
            >
              <span className={`mb-4 inline-flex rounded-full border px-3 py-1 text-xs font-bold ${clase.color}`}>
                {clase.etiqueta} · {clase.seccion}
              </span>
              <div className="mb-6 flex items-center gap-3">
                <BookOpen className="h-8 w-8 text-eduai-primary transition-colors" />
                <h2 className="text-2xl font-bold text-gray-800 dark:text-white">{clase.materia}</h2>
              </div>
              <div className="space-y-3 border-t border-gray-100 pt-4 dark:border-gray-700">
                <div className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
                  <Users className="h-4 w-4" />
                  <span>{clase.estudiantes} {t('classes.enrolled_students')}</span>
                </div>
                {user?.rol !== 'student' && (
                  <div className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
                    <Clock className="h-4 w-4" />
                    <span>{clase.horario}</span>
                  </div>
                )}
              </div>
            </button>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-10 text-center dark:border-gray-700 dark:bg-eduai-surface">
          <p className="text-gray-500 dark:text-gray-400">
            {t('classes.no_filtered_classes')}
          </p>
        </div>
      )}
    </div>
  )
}
