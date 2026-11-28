import './Calificaciones.css'
import koraCalificaciones from '../assets/kora-calificaciones.png'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Search, Download, ChevronRight, BarChart3, User, Save, MessageCircle, Award, Plus, X } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { useTranslation } from 'react-i18next'
import SolicitudesNota from '../components/SolicitudesNota'

// --- 1. LÓGICA DE LITERALES Y COLORES (CORREGIDA) ---
const getLiteral = (promedio: number) => {
  if (promedio >= 18) {
    return { code: 'AD', textKey: 'grades.distinguished', textColor: 'text-blue-700', bgColor: 'bg-blue-100', barColor: 'bg-blue-600' }
  }
  if (promedio >= 14) {
    return { code: 'A', textKey: 'grades.achieved', textColor: 'text-green-700', bgColor: 'bg-green-100', barColor: 'bg-green-600' }
  }
  if (promedio >= 11) {
    return { code: 'B', textKey: 'grades.in_progress', textColor: 'text-yellow-700', bgColor: 'bg-yellow-100', barColor: 'bg-yellow-500' }
  }
  return { code: 'C', textKey: 'grades.beginning', textColor: 'text-red-700', bgColor: 'bg-red-100', barColor: 'bg-red-500' }
}

// --- 2. MENSAJES MOTIVACIONALES ---
const MENSAJES_MOTIVACIONALES = {
  AD: ["¡Tu excelencia inspira a toda la clase!", "Has demostrado un dominio total.", "¡Sigue alcanzando las estrellas!"],
  A: ["¡Muy buen trabajo!", "Vas por excelente camino.", "Tu esfuerzo está dando frutos."],
  B: ["Vas avanzando bien, sigue así.", "Estás en proceso de mejora.", "Tienes gran potencial."],
  C: ["Estamos aquí para apoyarte.", "Cada experto fue principiante.", "Vamos a reforzar juntos."]
}

interface EstudianteCalificacion {
  id: string
  nombre: string
  correo: string
  grade: string | null
  section: string | null
  curso: string
  evals: number[]
  obs: string
  mensajeSel: string
}

interface PerfilEstudiante {
  id: string
  email: string
  first_name: string
  last_name: string
  grade: string | null
  section: string | null
}

interface RegistroCalificacion {
  student_id: string
  evaluations: number[]
  observation: string
  motivational_message: string
}

interface ActividadCalificacion {
  id: string
  teacher_id: string
  grade: string
  title: string
  created_at: string
}

interface NotaActividad {
  activity_id: string
  student_id: string
  score: number | null
}

const calcularPromedio = (notas: number[]) => {
  if (notas.length === 0) return 0
  return parseFloat((notas.reduce((a, b) => a + b, 0) / notas.length).toFixed(1))
}

const escaparHtml = (valor: string) => valor.replace(/[&<>"']/g, (caracter) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}[caracter] || caracter))

export default function Calificaciones() {
  const { t, i18n } = useTranslation()
  const { user } = useAuth()
  const [estudiantes, setEstudiantes] = useState<EstudianteCalificacion[]>([])
  const [idSeleccionado, setIdSeleccionado] = useState('')
  const [gradoSeleccionado, setGradoSeleccionado] = useState('Todos')
  const [busqueda, setBusqueda] = useState('')
  const [cargando, setCargando] = useState(true)
  const [guardandoId, setGuardandoId] = useState<string | null>(null)
  const [estado, setEstado] = useState('')
  const [actividades, setActividades] = useState<ActividadCalificacion[]>([])
  const [notasPorAlumno, setNotasPorAlumno] = useState<Record<string, Record<string, number | null>>>({})
  const [modalActividad, setModalActividad] = useState(false)
  const [tituloActividad, setTituloActividad] = useState('')
  const [gradoActividad, setGradoActividad] = useState('')
  const [guardandoActividad, setGuardandoActividad] = useState(false)
  const [guardandoNotaActividad, setGuardandoNotaActividad] = useState<string | null>(null)
  const [revisionSolicitudes, setRevisionSolicitudes] = useState(0)

  useEffect(() => {
    const actualizar = () => setRevisionSolicitudes(version => version + 1)
    window.addEventListener('eduai-grade-requests-changed', actualizar)
    return () => window.removeEventListener('eduai-grade-requests-changed', actualizar)
  }, [])

  // Estados para edición
  const [editandoObs, setEditandoObs] = useState(false)
  const [obsTemporal, setObsTemporal] = useState('')
  const [mensajeTemporal, setMensajeTemporal] = useState('')

  useEffect(() => {
    let cancelado = false

    const cargarEstudiantes = async () => {
      if (!user || user.rol !== 'teacher' || !isSupabaseConfigured) {
        setEstudiantes([])
        setEstado(!isSupabaseConfigured
          ? `${t('grades.error_prefix')} ${t('grades.configure_supabase')}`
          : user?.rol !== 'teacher' ? `${t('grades.error_prefix')} ${t('grades.teachers_only')}` : '')
        setCargando(false)
        return
      }

      setCargando(true)
      setEstado('')
      const [perfilesResult, registrosResult] = await Promise.all([
        supabase
          .from('profiles')
          .select('id,email,first_name,last_name,grade,section')
          .eq('role', 'student')
          .order('last_name', { ascending: true }),
        supabase
          .from('student_gradebooks')
          .select('student_id,evaluations,observation,motivational_message')
          .eq('teacher_id', user.id),
      ])

      if (cancelado) return
      const { data: perfiles, error: errorPerfiles } = perfilesResult
      if (errorPerfiles) {
        setEstado(`${t('grades.error_prefix')} ${t('grades.load_students_error')}: ${errorPerfiles.message}`)
        setEstudiantes([])
        setCargando(false)
        return
      }

      const alumnos = (perfiles || []) as PerfilEstudiante[]
      const { data: registros, error: errorRegistros } = registrosResult
      if (errorRegistros) {
        setEstado(`${t('grades.error_prefix')} ${t('grades.load_grades_error')}: ${errorRegistros.message}. ${t('grades.run_migration')}`)
        if (errorRegistros.code !== 'PGRST205') {
          setEstudiantes([])
          setCargando(false)
          return
        }
      }

      const registrosPorAlumno = new Map(
        ((registros || []) as RegistroCalificacion[]).map((registro) => [registro.student_id, registro]),
      )
      const estudiantesReales = alumnos.map((alumno) => {
        const registro = registrosPorAlumno.get(alumno.id)
        const evaluaciones = Array.isArray(registro?.evaluations) && registro.evaluations.length === 3
          ? registro.evaluations.map((nota) => Number(nota) || 0)
          : [0, 0, 0]
        return {
          id: alumno.id,
          nombre: `${alumno.first_name} ${alumno.last_name}`.trim() || alumno.email,
          correo: alumno.email,
          grade: alumno.grade,
          section: alumno.section,
          curso: alumno.section || t('grades.title'),
          evals: evaluaciones,
          obs: registro?.observation || '',
          mensajeSel: registro?.motivational_message || '',
        }
      })
      setEstudiantes(estudiantesReales)
      setIdSeleccionado((actual) =>
        estudiantesReales.some((alumno) => alumno.id === actual)
          ? actual
          : estudiantesReales[0]?.id || ''
      )
      setCargando(false)
    }

    void cargarEstudiantes()
    return () => { cancelado = true }
  }, [user, t])

  useEffect(() => {
    let cancelado = false

    const cargarActividades = async () => {
      if (!user || user.rol !== 'teacher' || !isSupabaseConfigured) {
        setActividades([])
        setNotasPorAlumno({})
        return
      }

      const { data, error } = await supabase
        .from('gradebook_activities')
        .select('id,teacher_id,grade,title,created_at,student_activity_grades(activity_id,student_id,score)')
        .eq('teacher_id', user.id)
        .order('created_at', { ascending: true })

      if (cancelado) return
      if (error) {
        const detalle = error.code === 'PGRST205'
          ? `${error.message}. Ejecuta supabase/gradebook.sql en Supabase SQL Editor.`
          : error.message
        setEstado(`${t('grades.error_prefix')} ${t('grades.load_activities_error')}: ${detalle}`)
        setActividades([])
          setNotasPorAlumno({})
        return
      }

      const actividadesConNotas = (data || []) as (ActividadCalificacion & {
          student_activity_grades: NotaActividad[]
      })[]
      const notas: Record<string, Record<string, number | null>> = {}
      actividadesConNotas.forEach((actividad) => {
          const notasActividad = actividad.student_activity_grades || []
          notasActividad.forEach((nota) => {
            notas[nota.student_id] = {
              ...notas[nota.student_id],
              [nota.activity_id]: nota.score === null ? null : Number(nota.score),
            }
          })
      })
      setActividades(actividadesConNotas.map((actividad) => ({
          id: actividad.id,
          teacher_id: actividad.teacher_id,
          grade: actividad.grade,
          title: actividad.title,
          created_at: actividad.created_at,
      })))
      setNotasPorAlumno(notas)
    }

    void cargarActividades()
    return () => { cancelado = true }
  }, [user, t, revisionSolicitudes])

  const alumnoActual = estudiantes.find(e => e.id === idSeleccionado) || {
    id: '',
    nombre: t('grades.select_student'),
    correo: '',
    grade: null,
    section: null,
    curso: t('grades.title'),
    evals: [0, 0, 0],
    obs: '',
    mensajeSel: '',
  }
  const notasDinamicasActuales = actividades
    .filter((actividad) => actividad.grade === alumnoActual.grade)
    .map((actividad) => notasPorAlumno[alumnoActual.id]?.[actividad.id])
    .filter((nota): nota is number => typeof nota === 'number')
  const promedioActual = calcularPromedio([...alumnoActual.evals.filter(nota => nota > 0), ...notasDinamicasActuales])
  const literalActual = getLiteral(promedioActual)
  const grados = [...new Set(estudiantes.map((alumno) => alumno.grade).filter((grade): grade is string => Boolean(grade)))].sort()
  const actividadesVisibles = actividades.filter((actividad) =>
    gradoSeleccionado === 'Todos' || actividad.grade === gradoSeleccionado
  )
  const estudiantesVisibles = useMemo(() => estudiantes.filter((alumno) =>
    (gradoSeleccionado === 'Todos' || alumno.grade === gradoSeleccionado)
    && `${alumno.nombre} ${alumno.correo} ${alumno.section || ''}`.toLowerCase().includes(busqueda.toLowerCase())
  ), [estudiantes, gradoSeleccionado, busqueda])

  useEffect(() => {
    if (estudiantesVisibles.length > 0 && !estudiantesVisibles.some((alumno) => alumno.id === idSeleccionado)) {
      setIdSeleccionado(estudiantesVisibles[0].id)
    }
  }, [estudiantesVisibles, idSeleccionado])

  const actualizarNota = (studentId: string, index: number, valor: string) => {
    const num = Math.max(0, Math.min(20, Number.parseInt(valor, 10) || 0))
    setEstudiantes(prev => prev.map(est => 
      est.id === studentId
        ? { ...est, evals: est.evals.map((n, i) => i === index ? num : n) }
        : est
    ))
  }

  const abrirModalActividad = () => {
    setTituloActividad('')
    setGradoActividad(gradoSeleccionado !== 'Todos' ? gradoSeleccionado : grados[0] || '')
    setModalActividad(true)
  }

  const crearActividad = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const titulo = tituloActividad.trim()
    if (!user || user.rol !== 'teacher' || !titulo || !gradoActividad || !isSupabaseConfigured) return

    setGuardandoActividad(true)
    setEstado('')
    try {
      const { data, error } = await supabase
        .from('gradebook_activities')
        .insert({ teacher_id: user.id, grade: gradoActividad, title: titulo })
        .select('id,teacher_id,grade,title,created_at')
        .single()

      if (error) {
        const detalle = error.code === 'PGRST205'
          ? `${error.message}. Ejecuta supabase/gradebook.sql en Supabase SQL Editor.`
          : error.message
        setEstado(`${t('grades.error_prefix')} ${t('grades.create_activity_error')}: ${detalle}`)
        return
      }

      setActividades((prev) => [...prev, data as ActividadCalificacion])
      setEstado(t('grades.activity_created', { title: titulo, grade: gradoActividad }))
      setModalActividad(false)
      setTituloActividad('')
    } catch (error) {
      setEstado(`${t('grades.error_prefix')} ${t('grades.create_activity_error')}: ${error instanceof Error ? error.message : t('grades.connection_error')}`)
    } finally {
      setGuardandoActividad(false)
    }
  }

  const guardarNotaActividad = async (studentId: string, actividad: ActividadCalificacion, rawScore: string) => {
    if (!user || !isSupabaseConfigured) return
    const clave = `${studentId}:${actividad.id}`
    setGuardandoNotaActividad(clave)
    setEstado('')
    try {
      let error: { message: string; code?: string } | null = null
      if (rawScore.trim() === '') {
        const result = await supabase
          .from('student_activity_grades')
          .delete()
          .eq('activity_id', actividad.id)
          .eq('student_id', studentId)
          .eq('teacher_id', user.id)
        error = result.error
      } else {
        const score = Number(rawScore)
        if (!Number.isInteger(score) || score < 0 || score > 20) {
          setEstado(`${t('grades.error_prefix')} ${t('grades.score_range_error')}`)
          return
        }
        const result = await supabase
          .from('student_activity_grades')
          .upsert({
            activity_id: actividad.id,
            teacher_id: user.id,
            student_id: studentId,
            score,
            updated_at: new Date().toISOString(),
          }, { onConflict: 'activity_id,student_id' })
        error = result.error
      }

      if (error) {
        setEstado(`${t('grades.error_prefix')} ${t('grades.save_activity_grade_error')}: ${error.message}`)
        return
      }

      const score = rawScore.trim() === '' ? null : Number(rawScore)
      setNotasPorAlumno((prev) => ({
        ...prev,
        [studentId]: { ...prev[studentId], [actividad.id]: score },
      }))
      setEstado(t('grades.activity_grade_saved', { name: estudiantes.find((estudiante) => estudiante.id === studentId)?.nombre || '' }))
    } catch (error) {
      setEstado(`${t('grades.error_prefix')} ${t('grades.save_activity_grade_error')}: ${error instanceof Error ? error.message : t('grades.connection_error')}`)
    } finally {
      setGuardandoNotaActividad(null)
    }
  }

  const imprimirReporte = () => {
    if (!alumnoActual.id) return
    const popup = window.open('', '_blank')
    if (!popup) {
      setEstado(`${t('grades.error_prefix')} ${t('grades.report_popup_error')}`)
      return
    }

    const actividadesDelAlumno = actividades.filter((actividad) => actividad.grade === alumnoActual.grade)
    const filasNotas = [
      ...alumnoActual.evals.map((nota, index) => ({
        titulo: t('grades.evaluation', { number: index + 1 }),
        nota: `${nota}/20`,
      })),
      ...actividadesDelAlumno.map((actividad) => ({
        titulo: actividad.title,
        nota: notasPorAlumno[alumnoActual.id]?.[actividad.id] == null
          ? '—'
          : `${notasPorAlumno[alumnoActual.id][actividad.id]}/20`,
      })),
    ]
    const notasActividad = actividadesDelAlumno
      .map((actividad) => notasPorAlumno[alumnoActual.id]?.[actividad.id])
      .filter((nota): nota is number => typeof nota === 'number')
    const promedio = calcularPromedio([...alumnoActual.evals.filter(nota => nota > 0), ...notasActividad])
    const literal = getLiteral(promedio)
    const fecha = new Date().toLocaleDateString(i18n.resolvedLanguage)

    popup.onload = () => {
      popup.focus()
      popup.print()
    }
    popup.document.write(`<!doctype html>
      <html lang="${escaparHtml(i18n.resolvedLanguage || 'es')}">
      <head>
        <meta charset="utf-8">
        <title>${escaparHtml(t('grades.report_title'))} - ${escaparHtml(alumnoActual.nombre)}</title>
        <style>
          body{font-family:Arial,sans-serif;color:#1f2937;margin:36px}
          h1{color:#243b64;margin-bottom:6px}p{margin:6px 0}
          table{width:100%;border-collapse:collapse;margin-top:24px}
          th,td{border:1px solid #d1d5db;padding:10px;text-align:left}
          th{background:#f3f4f6}.summary{margin-top:22px;padding:14px;background:#f8fafc}
          @media print{body{margin:18mm}}
        </style>
      </head>
      <body>
        <h1>${escaparHtml(t('grades.report_title'))}</h1>
        <p><strong>${escaparHtml(t('grades.student'))}:</strong> ${escaparHtml(alumnoActual.nombre)}</p>
        <p><strong>${escaparHtml(t('grades.filter_grade'))}:</strong> ${escaparHtml(alumnoActual.grade || t('grades.no_grade'))}${alumnoActual.section ? ` · ${escaparHtml(alumnoActual.section)}` : ''}</p>
        <p><strong>${escaparHtml(t('grades.report_date'))}:</strong> ${escaparHtml(fecha)}</p>
        <table>
          <thead><tr><th>${escaparHtml(t('grades.report_activity'))}</th><th>${escaparHtml(t('grades.report_score'))}</th></tr></thead>
          <tbody>${filasNotas.map((fila) => `<tr><td>${escaparHtml(fila.titulo)}</td><td>${escaparHtml(fila.nota)}</td></tr>`).join('')}</tbody>
        </table>
        <div class="summary">
          <p><strong>${escaparHtml(t('grades.average'))}:</strong> ${promedio.toFixed(1)} / 20 (${escaparHtml(literal.code)})</p>
          ${alumnoActual.mensajeSel ? `<p><strong>${escaparHtml(t('grades.motivational_comments'))}:</strong> ${escaparHtml(alumnoActual.mensajeSel)}</p>` : ''}
          ${alumnoActual.obs ? `<p><strong>${escaparHtml(t('grades.personal_note'))}:</strong> ${escaparHtml(alumnoActual.obs)}</p>` : ''}
        </div>
      </body></html>`)
    popup.document.close()
  }

  const guardarEstudiante = async (estudiante: EstudianteCalificacion) => {
    if (!user || !isSupabaseConfigured || !estudiante.id) return
    setGuardandoId(estudiante.id)
    try {
      const { error } = await supabase
        .from('student_gradebooks')
        .upsert({
          teacher_id: user.id,
          student_id: estudiante.id,
          grade: estudiante.grade,
          section: estudiante.section,
          evaluations: estudiante.evals,
          observation: estudiante.obs,
          motivational_message: estudiante.mensajeSel,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'teacher_id,student_id' })

      if (error) {
        const detalle = error.code === 'PGRST205'
          ? `${error.message}. Ejecuta supabase/gradebook.sql en Supabase SQL Editor.`
          : error.message
        setEstado(`${t('grades.error_prefix')} ${t('grades.save_error')}: ${detalle}`)
      } else {
        setEstado(t('grades.saved_for', { name: estudiante.nombre }))
      }
    } catch (error) {
      setEstado(`${t('grades.error_prefix')} ${t('grades.save_error')}: ${error instanceof Error ? error.message : t('grades.connection_error')}`)
    } finally {
      setGuardandoId(null)
    }
  }

  const guardarFeedback = async () => {
    if (!alumnoActual.id) return
    const actualizado = { ...alumnoActual, obs: obsTemporal, mensajeSel: mensajeTemporal }
    setEstudiantes(prev => prev.map(est => 
      est.id === alumnoActual.id
        ? actualizado
        : est
    ))
    await guardarEstudiante(actualizado)
    setEditandoObs(false)
  }

  const seleccionarAlumno = (id: string) => {
    setIdSeleccionado(id)
    const alum = estudiantes.find(e => e.id === id)
    if (alum) {
      setObsTemporal(alum.obs || '')
      setMensajeTemporal(alum.mensajeSel || '')
    }
    setEditandoObs(false)
  }

  return (
<div className="edu-calificaciones p-6 max-w-7xl mx-auto space-y-6">

  <header className="cal-banner">
    <div className="cal-content">
      <h1 className="cal-title">Calificaciones</h1>
      <div className="cal-line" />
    </div>

    <div className="cal-illustration">
      <img src={koraCalificaciones} alt="" />
    </div>

    <div className="cal-stars" aria-hidden="true">
      <span>✦</span>
      <span>✧</span>
      <span>✦</span>
      <span>✧</span>
      <span>✦</span>
      <span>✧</span>
    </div>
  </header>
      <SolicitudesNota />
      
      {/* ENCABEZADO */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
        <div>
          <h1 className="text-2xl font-bold text-eduai-deep">{t('grades.page_title')}</h1>
          <p className="text-gray-500 text-sm mt-1">{t('grades.description')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
          <div className="relative flex-1 md:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              placeholder={t('grades.search_student')}
              value={busqueda}
              onChange={(event) => setBusqueda(event.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-gray-50 border border-gray-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-eduai-primary"
            />
          </div>
          <select
            value={gradoSeleccionado}
            onChange={(event) => setGradoSeleccionado(event.target.value)}
            aria-label={t('grades.filter_grade')}
            className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-700"
          >
            <option value="Todos">{t('grades.all_grades')}</option>
            {grados.map((grado) => <option key={grado} value={grado}>{grado}</option>)}
          </select>
          {user?.rol === 'teacher' && (
            <button
              type="button"
              onClick={abrirModalActividad}
              disabled={grados.length === 0}
              className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition text-sm font-medium disabled:opacity-50"
            >
              <Plus className="w-4 h-4" /> {t('grades.add_activity')}
            </button>
          )}
          <button
            type="button"
            onClick={imprimirReporte}
            disabled={!alumnoActual.id}
            className="flex items-center gap-2 px-4 py-2 bg-eduai-primary text-white rounded-lg hover:bg-eduai-deep transition text-sm font-medium disabled:opacity-50"
          >
            <Download className="w-4 h-4" /> {t('grades.report')}
          </button>
        </div>
      </div>

      {modalActividad && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="presentation">
          <form
            onSubmit={(event) => void crearActividad(event)}
            className="w-full max-w-md space-y-5 rounded-2xl bg-white p-6 shadow-xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="grade-activity-title"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="grade-activity-title" className="text-lg font-bold text-eduai-deep">{t('grades.add_activity')}</h2>
                <p className="mt-1 text-sm text-gray-500">{t('grades.add_activity_description')}</p>
              </div>
              <button type="button" onClick={() => setModalActividad(false)} aria-label={t('grades.close')} className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700">
                <X className="h-5 w-5" />
              </button>
            </div>
            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-gray-700">{t('grades.activity_name')}</span>
              <input
                autoFocus
                required
                maxLength={120}
                value={tituloActividad}
                onChange={(event) => setTituloActividad(event.target.value)}
                placeholder={t('grades.activity_name_placeholder')}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-eduai-primary focus:ring-2 focus:ring-eduai-primary/20"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-gray-700">{t('grades.filter_grade')}</span>
              <select
                required
                value={gradoActividad}
                onChange={(event) => setGradoActividad(event.target.value)}
                className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-eduai-primary focus:ring-2 focus:ring-eduai-primary/20"
              >
                {grados.map((grado) => <option key={grado} value={grado}>{grado}</option>)}
              </select>
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setModalActividad(false)} className="rounded-lg px-4 py-2 text-sm text-gray-600 hover:bg-gray-100">
                {t('grades.cancel')}
              </button>
              <button type="submit" disabled={guardandoActividad || !tituloActividad.trim() || !gradoActividad} className="flex items-center gap-2 rounded-lg bg-eduai-primary px-4 py-2 text-sm font-semibold text-white hover:bg-eduai-deep disabled:opacity-50">
                <Save className="h-4 w-4" /> {guardandoActividad ? t('profile.saving') : t('grades.create_activity')}
              </button>
            </div>
          </form>
        </div>
      )}

      {estado && (
        <p role="status" className={`rounded-xl px-4 py-3 text-sm ${
          estado.startsWith(t('grades.error_prefix'))
            ? 'bg-red-50 text-red-700'
            : 'bg-green-50 text-green-700'
        }`}>
          {estado}
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* TABLA IZQUIERDA */}
        <div className="lg:col-span-2 bg-white rounded-2xl shadow-sm border border-gray-100 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 text-gray-500 uppercase text-xs font-semibold">
              <tr>
                <th className="px-6 py-4">{t('grades.student')}</th>
                <th className="px-6 py-4">{t('grades.editable_grades')}</th>
                {actividadesVisibles.map((actividad) => (
                  <th key={actividad.id} className="min-w-32 px-4 py-4 text-center normal-case">
                    <span className="block font-semibold text-gray-700">{actividad.title}</span>
                    <span className="mt-1 block text-[10px] font-medium text-gray-400">{actividad.grade}</span>
                  </th>
                ))}
                <th className="px-6 py-4 text-center">{t('grades.rating')}</th>
                <th className="px-6 py-4"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
  {cargando ? (
    <tr><td colSpan={4 + actividadesVisibles.length} className="px-6 py-10 text-center text-sm text-gray-500">{t('grades.loading')}</td></tr>
  ) : estudiantesVisibles.length === 0 ? (
    <tr><td colSpan={4 + actividadesVisibles.length} className="px-6 py-10 text-center text-sm text-gray-500">{t('grades.empty')}</td></tr>
  ) : estudiantesVisibles.map((est) => {
    const notasActividad = actividades
      .filter((actividad) => actividad.grade === est.grade)
      .map((actividad) => notasPorAlumno[est.id]?.[actividad.id])
      .filter((nota): nota is number => typeof nota === 'number')
    const prom = calcularPromedio([...est.evals.filter(nota => nota > 0), ...notasActividad])
    const lit = getLiteral(prom) 
    const isSelected = est.id === idSeleccionado
    
    return (
      <tr 
        key={est.id} 
        onClick={() => seleccionarAlumno(est.id)}
        className={`cursor-pointer transition-colors ${isSelected ? 'bg-blue-50 border-l-4 border-eduai-primary' : 'hover:bg-gray-50'}`}
      >
        <td className="px-6 py-4 font-medium text-gray-800 flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-gray-200 flex items-center justify-center text-xs font-bold text-gray-600">
            {est.nombre.charAt(0)}
          </div>
          <div>
            <p>{est.nombre}</p>
            <p className="mt-1 text-xs font-normal text-gray-500">{est.grade || t('grades.no_grade')}{est.section ? ` · ${est.section}` : ''}</p>
          </div>
        </td>
        
        {/* INPUTS DE NOTAS */}
        <td className="px-6 py-4">
          <div className="flex gap-2">
            {est.evals.map((nota, idx) => (
              <input
                key={idx}
                type="number" min="0" max="20"
                value={nota}
                aria-label={t('grades.evaluation', { number: idx + 1 })}
                onChange={(e) => actualizarNota(est.id, idx, e.target.value)}
                onClick={(e) => { e.stopPropagation(); seleccionarAlumno(est.id) }}
                onBlur={() => void guardarEstudiante(est)}
                className="w-12 p-1 text-center border border-gray-200 rounded text-xs font-mono focus:border-eduai-primary outline-none"
              />
            ))}
          </div>
        </td>

        {actividadesVisibles.map((actividad) => {
          const esDelGrado = actividad.grade === est.grade
          const claveGuardado = `${est.id}:${actividad.id}`
          const nota = notasPorAlumno[est.id]?.[actividad.id]
          return (
            <td key={actividad.id} className="px-4 py-4 text-center" onClick={(event) => event.stopPropagation()}>
              {esDelGrado ? (
                <input
                  type="number"
                  min="0"
                  max="20"
                  step="1"
                  value={nota ?? ''}
                  aria-label={`${actividad.title} - ${est.nombre}`}
                  onFocus={() => seleccionarAlumno(est.id)}
                  onChange={(event) => {
                    const valor = event.target.value
                    const numero = valor === '' ? null : Number(valor)
                    if (numero === null || Number.isInteger(numero)) {
                      setNotasPorAlumno((prev) => ({
                        ...prev,
                        [est.id]: { ...prev[est.id], [actividad.id]: numero },
                      }))
                    }
                  }}
                  onBlur={(event) => void guardarNotaActividad(est.id, actividad, event.currentTarget.value)}
                  disabled={guardandoNotaActividad === claveGuardado}
                  className="w-16 rounded border border-gray-200 p-1 text-center text-xs font-mono outline-none focus:border-eduai-primary disabled:opacity-50"
                />
              ) : (
                <span className="text-gray-300">—</span>
              )}
            </td>
          )
        })}

        {/* COLUMNA LITERAL CORREGIDA */}
        <td className="px-6 py-4 text-center">
          <span className={`inline-block px-3 py-1 rounded-full text-xs font-bold ${lit.bgColor} ${lit.textColor}`}>
            {lit.code}
          </span>
        </td>

        <td className="px-6 py-4 text-right">
          <ChevronRight className={`w-4 h-4 inline ${isSelected ? 'text-eduai-primary' : 'text-gray-300'}`} />
        </td>
      </tr>
    )
  })}
</tbody>
          </table>
        </div>

        {/* PANEL DERECHO: DETALLE DINÁMICO */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 h-fit sticky top-6">
          <h3 className="text-lg font-bold text-eduai-deep mb-6 flex items-center gap-2">
            <User className="w-5 h-5" /> {t('grades.student_details')}
          </h3>

          {/* PERFIL Y PROMEDIO */}
          <div className="text-center mb-6 pb-6 border-b border-gray-100">
            <div className="w-20 h-20 bg-gradient-to-br from-eduai-primary to-eduai-lavender rounded-full mx-auto mb-3 flex items-center justify-center text-white text-2xl font-bold shadow-md">
              {alumnoActual.nombre.charAt(0)}
            </div>
            <h4 className="text-xl font-bold text-gray-800">{alumnoActual.nombre}</h4>
            <p className="text-sm text-gray-500 mb-4">
              {alumnoActual.grade || t('grades.no_grade')}{alumnoActual.section ? ` • ${alumnoActual.section}` : ''}
            </p>
            
            <div className="inline-block bg-eduai-light px-6 py-3 rounded-xl border border-eduai-primary/20">
              <p className="text-xs text-eduai-deep font-semibold uppercase tracking-wider mb-1">{t('grades.average')}</p>
              <div className="flex items-baseline justify-center gap-2">
                <p className="text-3xl font-black text-eduai-primary">{promedioActual.toFixed(1)}</p>
                <span className={`text-sm font-bold px-2 py-0.5 rounded ${literalActual.bgColor} ${literalActual.textColor}`}>
                  {literalActual.code}
                </span>
              </div>
            </div>
          </div>

          {/* RENDIMIENTO DEL CURSO (BARRA CORREGIDA) */}
          <div className="mb-6">
            <h5 className="text-sm font-bold text-gray-700 mb-3 flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-eduai-primary" /> {t('grades.course_performance')}
            </h5>
            <div className="space-y-3">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-medium text-gray-600">{alumnoActual.curso}</span>
                  <span className="font-bold text-gray-800">{t(literalActual.textKey)}</span>
                </div>
                <div className="w-full bg-gray-200 rounded-full h-3 overflow-hidden">
                  <div 
                    className={`h-3 rounded-full transition-all duration-500 ${literalActual.barColor}`} 
                    style={{ width: `${(promedioActual / 20) * 100}%` }}
                  ></div>
                </div>
              </div>
            </div>
          </div>

          {/* SECCIÓN DE FEEDBACK Y MOTIVACIÓN */}
          <div className="bg-yellow-50/50 p-4 rounded-xl border border-yellow-100">
            <div className="flex justify-between items-center mb-3">
              <h5 className="text-sm font-bold text-yellow-800 flex items-center gap-2">
                <MessageCircle className="w-4 h-4 fill-yellow-500 text-yellow-500" /> {t('grades.motivational_comments')}
              </h5>
              {!editandoObs && (
                <button
                  type="button"
                  disabled={!alumnoActual.id}
                  onClick={() => setEditandoObs(true)}
                  className="text-xs text-eduai-primary hover:underline font-medium disabled:opacity-50"
                >
                  {t('grades.edit')}
                </button>
              )}
            </div>

            {editandoObs ? (
              <div className="space-y-4 animate-in fade-in slide-in-from-top-2 duration-300">
                
                {/* Selector de Mensaje Automático */}
                <div>
                  <label className="block text-xs font-bold text-gray-600 mb-2 flex items-center gap-1">
                    <Award className="w-3 h-3" /> {t('grades.choose_message', { code: literalActual.code })}
                  </label>
                  <select 
                    value={mensajeTemporal}
                    onChange={(e) => setMensajeTemporal(e.target.value)}
                    className="w-full p-2 text-sm border border-yellow-300 rounded-lg bg-white focus:ring-2 focus:ring-yellow-400 outline-none"
                  >
                    <option value="">{t('grades.choose_motivational_phrase')}</option>
                    {MENSAJES_MOTIVACIONALES[literalActual.code as keyof typeof MENSAJES_MOTIVACIONALES]?.map((msg, i) => (
                      <option key={i} value={msg}>{msg}</option>
                    ))}
                  </select>
                </div>

                {/* Observación Personalizada */}
                <div>
                  <label className="block text-xs font-bold text-gray-600 mb-2">{t('grades.additional_observation')}</label>
                  <textarea 
                    value={obsTemporal}
                    onChange={(e) => setObsTemporal(e.target.value)}
                    placeholder={t('grades.write_personalized')}
                    className="w-full p-2 text-sm border border-yellow-300 rounded-lg bg-white focus:ring-2 focus:ring-yellow-400 outline-none resize-none h-20"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setObsTemporal(alumnoActual.obs)
                      setMensajeTemporal(alumnoActual.mensajeSel)
                      setEditandoObs(false)
                    }}
                    className="text-xs text-gray-500 hover:text-gray-700 px-3 py-1.5"
                  >
                    {t('grades.cancel')}
                  </button>
                  <button
                    type="button"
                    onClick={() => void guardarFeedback()}
                    disabled={guardandoId === alumnoActual.id}
                    className="flex items-center gap-1 bg-eduai-primary text-white text-xs px-4 py-1.5 rounded-lg hover:bg-eduai-deep transition shadow-sm disabled:opacity-50"
                  >
                    <Save className="w-3 h-3" /> {guardandoId === alumnoActual.id ? t('profile.saving') : t('grades.save_feedback')}
                  </button>
                </div>
              </div>
            ) : (
              // VISTA DE LECTURA
              <div className="space-y-3">
                {alumnoActual.mensajeSel ? (
                  <div className="bg-white p-3 rounded-lg border-l-4 border-eduai-primary shadow-sm">
                    <p className="text-sm text-gray-700 italic">"{alumnoActual.mensajeSel}"</p>
                  </div>
                ) : (
                  <p className="text-xs text-gray-400 italic">{t('grades.no_message')}</p>
                )}
                
                {alumnoActual.obs && (
                  <div className="text-sm text-gray-600 bg-white/50 p-2 rounded">
                    <span className="font-bold text-gray-700">{t('grades.personal_note')}</span> {alumnoActual.obs}
                  </div>
                )}
              </div>
            )}
          </div>

        </div>
      </div>
    </div>
  )
}