import './InicioEstudiante.css'
import './InicioDocente.css'
import koraBanner from '../assets/kora-banner.png'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle, ArrowDownRight, ArrowRight, ArrowUpRight, BarChart3, BookOpen,
  Bot, CalendarDays, ClipboardCheck, ClipboardList, Clock3, Lightbulb, Minus,
  Sparkles, Users, RefreshCw, CheckCircle2, Circle,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../contexts/AuthContext'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { cargarEstudiantesDocente } from '../lib/estudiantesDocente'
import { useCalendarEvents } from '../contexts/CalendarEventsContext'
import { CLASES_EDUAI } from '../data/clases'
import { textoPlanoEnriquecido } from '../lib/contenidoEnriquecido'
import AvisosEscolares from '../components/AvisosEscolares'

interface EstudiantePanel {
  id: string
  grade: string | null
  section: string | null
}

interface ContenidoPanel {
  id: string
  title: string
  class_grade: string
  class_section: string
  due_at: string | null
  is_private: boolean
}

interface AsignacionPanel {
  id: string
  title: string
  due_at: string | null
}

interface EntregaAsignacion {
  id: string
  assignment_id: string
  student_id: string
  status: string
}

interface EntregaContenido {
  content_id: string
  student_id: string
  responded_at: string | null
}

interface ReflexionPanel {
  student_id: string
  comprehension: string
  difficulty: string
  reinforcement_topic: string
}

interface LibroPanel {
  student_id: string
  evaluations: number[]
  grade: string | null
  section: string | null
}

interface CalificacionPanel {
  submission_id?: string
  activity_id?: string
  student_id: string
  score: number | null
  updated_at: string
}

interface DatosPanel {
  estudiantes: EstudiantePanel[]
  contenidos: ContenidoPanel[]
  asignaciones: AsignacionPanel[]
  entregasAsignacion: EntregaAsignacion[]
  entregasContenido: EntregaContenido[]
  reflexiones: ReflexionPanel[]
  libros: LibroPanel[]
  calificaciones: CalificacionPanel[]
  calificacionesActividades: CalificacionPanel[]
}

interface SemanaRendimiento {
  etiqueta: string
  inicio: Date
  porcentaje: number | null
  cantidad: number
}

interface PuntoRendimiento {
  x: number
  y: number | null
  semana: SemanaRendimiento
  indice: number
}

const DATOS_VACIOS: DatosPanel = {
  estudiantes: [],
  contenidos: [],
  asignaciones: [],
  entregasAsignacion: [],
  entregasContenido: [],
  reflexiones: [],
  libros: [],
  calificaciones: [],
  calificacionesActividades: [],
}

const puntajeComprension: Record<string, number> = {
  reexplain: 1,
  some_doubts: 2,
  most: 3,
  very_well: 4,
}

type FuentePanel =
  | 'students'
  | 'contents'
  | 'assignments'
  | 'assignmentSubmissions'
  | 'contentSubmissions'
  | 'reflections'
  | 'gradebooks'
  | 'grades'
  | 'activityGrades'

function inicioSemana(fecha: Date) {
  const inicio = new Date(fecha)
  inicio.setHours(0, 0, 0, 0)
  inicio.setDate(inicio.getDate() - ((inicio.getDay() + 6) % 7))
  return inicio
}

function puntuacionesObjetivas(datos: DatosPanel) {
  const notasLibro = datos.libros.flatMap((libro) =>
    libro.evaluations
      .map(Number)
      .filter((nota) => nota > 0 && nota <= 20)
      .map((score) => ({ student_id: libro.student_id, score }))
  )
  const notasTareas = [...datos.calificaciones, ...datos.calificacionesActividades]
    .flatMap((nota) => {
      const score = nota.score === null ? Number.NaN : Number(nota.score)
      return Number.isFinite(score) && score >= 0 && score <= 20
        ? [{ student_id: nota.student_id, score }]
        : []
    })

  return [...notasLibro, ...notasTareas]
}

function promedio(valores: number[]) {
  return valores.length ? valores.reduce((total, valor) => total + valor, 0) / valores.length : null
}

function fechaLocal(fecha: Date) {
  return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`
}

export default function InicioDocente() {
  const { t, i18n } = useTranslation()
  const { user } = useAuth()
  const { events, loading: cargandoCalendario, error: errorCalendario, completedActivityIds, completionReady, completionError, savingActivityId, setActivityCompleted, reload: recargarCalendario } = useCalendarEvents()
  const [datos, setDatos] = useState<DatosPanel>(DATOS_VACIOS)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [fuentesNoDisponibles, setFuentesNoDisponibles] = useState<FuentePanel[]>([])
  const [claseFiltro, setClaseFiltro] = useState('all')
  const [gradoFiltro, setGradoFiltro] = useState('all')
  const [periodoSemanas, setPeriodoSemanas] = useState(4)
  const [ultimaActualizacion, setUltimaActualizacion] = useState<Date | null>(null)
  const [revisionDatos, setRevisionDatos] = useState(0)

  useEffect(() => {
    let cancelado = false
    let consultando = false

    const cargar = async (mostrarCarga = false) => {
      if (!user || user.rol !== 'teacher') {
        setDatos(DATOS_VACIOS)
        setCargando(false)
        return
      }
      if (!isSupabaseConfigured) {
        setDatos(DATOS_VACIOS)
        setError(t('dashboard.configure_supabase'))
        setFuentesNoDisponibles([
          'students', 'contents', 'assignments', 'assignmentSubmissions',
          'contentSubmissions', 'reflections', 'gradebooks', 'grades', 'activityGrades',
        ])
        setCargando(false)
        return
      }

      if (consultando) return
      consultando = true
      if (mostrarCarga) setCargando(true)
      const fuentesFallidas: FuentePanel[] = []
      const errores: string[] = []
      const registrarError = (fuente: FuentePanel, detalle: string | null | undefined) => {
        if (!detalle) return
        fuentesFallidas.push(fuente)
        errores.push(detalle)
      }

      try {
        const [
          contenidosResult,
          asignacionesResult,
          librosResult,
          calificacionesResult,
          calificacionesActividadesResult,
          solicitudesCalificadasResult,
        ] = await Promise.all([
          supabase
            .from('class_contents')
            .select('id,title,class_grade,class_section,due_at,is_private')
            .eq('teacher_id', user.id)
            .is('archived_at', null),
          supabase
            .from('assignments')
            .select('id,title,due_at')
            .eq('teacher_id', user.id)
            .eq('published', true),
          supabase
            .from('student_gradebooks')
            .select('student_id,evaluations,grade,section')
            .eq('teacher_id', user.id),
          supabase
            .from('grades')
            .select('submission_id,student_id,score,updated_at')
            .eq('teacher_id', user.id),
          supabase
            .from('student_activity_grades')
            .select('activity_id,student_id,score,updated_at')
            .eq('teacher_id', user.id),
          supabase
            .from('grade_requests')
            .select('student_id,target_id,activity_id')
            .eq('teacher_id', user.id)
            .eq('source', 'assignment')
            .not('activity_id', 'is', null),
        ])

        if (cancelado) return
        registrarError('contents', contenidosResult.error?.message)
        registrarError('assignments', asignacionesResult.error?.message)
        registrarError('gradebooks', librosResult.error?.message)
        registrarError('grades', calificacionesResult.error?.message)
        registrarError('activityGrades', calificacionesActividadesResult.error?.message)
        registrarError('activityGrades', solicitudesCalificadasResult.error?.message)

        const contenidos = (contenidosResult.data || []) as ContenidoPanel[]
        const asignaciones = (asignacionesResult.data || []) as AsignacionPanel[]
        const idsContenido = contenidos.map((contenido) => contenido.id)
        const idsAsignacion = asignaciones.map((asignacion) => asignacion.id)
        let entregasContenido: EntregaContenido[] = []
        let reflexiones: ReflexionPanel[] = []
        let entregasAsignacion: EntregaAsignacion[] = []

        if (idsContenido.length > 0 && !contenidosResult.error) {
          const [entregasResult, reflexionesResult] = await Promise.all([
            supabase
              .from('class_content_activity')
              .select('content_id,student_id,responded_at')
              .in('content_id', idsContenido),
            supabase
              .from('class_content_reflections')
              .select('student_id,comprehension,difficulty,reinforcement_topic')
              .in('content_id', idsContenido),
          ])
          if (cancelado) return
          registrarError('contentSubmissions', entregasResult.error?.message)
          registrarError('reflections', reflexionesResult.error?.message)
          entregasContenido = (entregasResult.data || []) as EntregaContenido[]
          reflexiones = (reflexionesResult.data || []) as ReflexionPanel[]
        } else if (contenidosResult.error) {
          fuentesFallidas.push('contentSubmissions', 'reflections')
        }

        if (idsAsignacion.length > 0 && !asignacionesResult.error) {
          const entregasResult = await supabase
            .from('submissions')
            .select('id,assignment_id,student_id,status')
            .in('assignment_id', idsAsignacion)
          if (cancelado) return
          registrarError('assignmentSubmissions', entregasResult.error?.message)
          entregasAsignacion = (entregasResult.data || []) as EntregaAsignacion[]
        } else if (asignacionesResult.error) {
          fuentesFallidas.push('assignmentSubmissions')
        }

        const libros = (librosResult.data || []) as LibroPanel[]
        const calificacionesActividades = (calificacionesActividadesResult.data || []) as CalificacionPanel[]
        const solicitudesCalificadas = (solicitudesCalificadasResult.data || []) as { student_id: string; target_id: string; activity_id: string }[]
        const entregasConNotaSolicitada = new Set(solicitudesCalificadas
          .filter(solicitud => calificacionesActividades.some(nota =>
            nota.activity_id === solicitud.activity_id && nota.student_id === solicitud.student_id && nota.score !== null))
          .map(solicitud => `${solicitud.student_id}:${solicitud.target_id}`))
        const calificaciones = ((calificacionesResult.data || []) as CalificacionPanel[])
          .filter(nota => !nota.submission_id || !entregasConNotaSolicitada.has(`${nota.student_id}:${nota.submission_id}`))
        const estudiantesResult = await cargarEstudiantesDocente(
          [
            ...contenidos.map((contenido) => ({
              grade: contenido.class_grade,
              section: contenido.class_section,
            })),
            ...libros.map((libro) => ({ grade: libro.grade, section: libro.section })),
          ],
          [
            ...libros.map((libro) => libro.student_id),
            ...calificaciones.map((nota) => nota.student_id),
            ...calificacionesActividades.map((nota) => nota.student_id),
            ...entregasAsignacion.map((entrega) => entrega.student_id),
            ...entregasContenido.map((entrega) => entrega.student_id),
          ],
        )
        if (cancelado) return
        registrarError('students', estudiantesResult.error)

        setDatos({
          estudiantes: estudiantesResult.estudiantes,
          contenidos,
          asignaciones,
          entregasAsignacion,
          entregasContenido,
          reflexiones,
          libros,
          calificaciones,
          calificacionesActividades,
        })
        setFuentesNoDisponibles(fuentesFallidas)
        setUltimaActualizacion(new Date())
        setError(errores.length > 0
          ? t('dashboard.partial_data_error', { error: [...new Set(errores)].join(' · ') })
          : '')
      } catch (caught) {
        if (!cancelado) {
          setDatos(DATOS_VACIOS)
          setFuentesNoDisponibles([
            'students', 'contents', 'assignments', 'assignmentSubmissions',
            'contentSubmissions', 'reflections', 'gradebooks', 'grades', 'activityGrades',
          ])
          setError(t('dashboard.load_error', {
            error: caught instanceof Error ? caught.message : t('common.connection_error'),
          }))
        }
      } finally {
        consultando = false
        if (!cancelado) setCargando(false)
      }
    }

    void cargar(true)
    const actualizar = () => { void cargar() }
    const intervalo = window.setInterval(actualizar, 30000)
    window.addEventListener('focus', actualizar)
    return () => {
      cancelado = true
      window.clearInterval(intervalo)
      window.removeEventListener('focus', actualizar)
    }
  }, [user?.id, user?.rol, t, revisionDatos])

  const estudiantesDeCursos = useMemo(() =>
    datos.estudiantes.filter((estudiante) =>
      CLASES_EDUAI.some((clase) =>
        clase.grado === estudiante.grade && clase.seccion === estudiante.section
      )
    ), [datos.estudiantes])

  const clasesConAlumnos = useMemo(() => CLASES_EDUAI.map((clase) => ({
    ...clase,
    estudiantes: estudiantesDeCursos.filter((estudiante) =>
      estudiante.grade === clase.grado && estudiante.section === clase.seccion
    ).length,
  })), [estudiantesDeCursos])

  const clasesActivasDocente = useMemo(() =>
    clasesConAlumnos.filter((clase) =>
      clase.estudiantes > 0
      || datos.contenidos.some((contenido) =>
        contenido.class_grade === clase.grado && contenido.class_section === clase.seccion
      )
    ), [clasesConAlumnos, datos.contenidos])
  const clasesActivas = clasesActivasDocente.length

  const clasesDelDocente = useMemo(() => {
    const activas = new Set(clasesActivasDocente.map((clase) => clase.id))
    return CLASES_EDUAI.filter((clase) => activas.has(clase.id))
  }, [clasesActivasDocente])

  const calificacionesObjetivas = useMemo(() => puntuacionesObjetivas(datos), [datos])
  const promediosPorEstudiante = useMemo(() => {
    const porEstudiante = new Map<string, number[]>()
    calificacionesObjetivas.forEach(({ student_id, score }) => {
      porEstudiante.set(student_id, [...(porEstudiante.get(student_id) || []), score])
    })
    const medias = new Map<string, number>()
    porEstudiante.forEach((notas, id) => {
      const media = promedio(notas)
      if (media !== null) medias.set(id, media)
    })
    return medias
  }, [calificacionesObjetivas])

  const avanceObjetivo = promedio(calificacionesObjetivas.map((nota) => nota.score))
  const progresoPorcentaje = avanceObjetivo === null ? null : Math.round((avanceObjetivo / 20) * 100)
  const estudiantesAltoRendimiento = [...promediosPorEstudiante.values()].filter((nota) => nota >= 14).length
  const estudiantesBajoRendimiento = [...promediosPorEstudiante.values()].filter((nota) => nota < 11).length

  const entregasConNota = useMemo(() => new Set(
    datos.calificaciones
      .filter((nota) => nota.score !== null)
      .map((nota) => nota.submission_id)
      .filter((id): id is string => Boolean(id))
  ), [datos.calificaciones])
  const revisionesPendientes = useMemo(() =>
    datos.entregasAsignacion.filter((entrega) =>
      ['submitted', 'late'].includes(entrega.status) && !entregasConNota.has(entrega.id)
    ).length + datos.entregasContenido.filter((entrega) => Boolean(entrega.responded_at)).length,
  [datos.entregasAsignacion, datos.entregasContenido, entregasConNota])

  const promedioComprension = promedio(datos.reflexiones
    .map((reflexion) => puntajeComprension[reflexion.comprehension])
    .filter((nota): nota is number => typeof nota === 'number'))
  const estudiantesQuePidenRefuerzo = new Set(datos.reflexiones
    .filter((reflexion) =>
      reflexion.reinforcement_topic !== 'none'
      || ['some_doubts', 'reexplain'].includes(reflexion.comprehension)
      || reflexion.difficulty === 'difficult'
    )
    .map((reflexion) => reflexion.student_id)).size
  const estudiantesConCalificacion = promediosPorEstudiante.size
  const idsEstudiantesActuales = new Set(estudiantesDeCursos.map((estudiante) => estudiante.id))
  const respondieronActuales = new Set(datos.reflexiones
    .filter((respuesta) => idsEstudiantesActuales.has(respuesta.student_id))
    .map((respuesta) => respuesta.student_id)).size
  const participacionEncuesta = estudiantesDeCursos.length
    ? Math.round(respondieronActuales / estudiantesDeCursos.length * 100) : null
  const promediosActuales = [...promediosPorEstudiante]
    .filter(([id]) => idsEstudiantesActuales.has(id)).map(([, media]) => media)
  const promedioActual = promedio(promediosActuales)
  const estudiantesConOnce = promediosActuales.filter((media) => Math.round(media) === 11).length

  const mapaEstudiantes = useMemo(() => new Map(
    estudiantesDeCursos.map((estudiante) => [estudiante.id, estudiante] as const)
  ), [estudiantesDeCursos])

  const serieRendimiento = useMemo<SemanaRendimiento[]>(() => {
    const notasFechadas = [...datos.calificaciones, ...datos.calificacionesActividades]
      .flatMap((nota) => {
        const score = nota.score === null ? Number.NaN : Number(nota.score)
        const estudiante = mapaEstudiantes.get(nota.student_id)
        if (
          !Number.isFinite(score)
          || score < 0
          || score > 20
          || !estudiante
          || !CLASES_EDUAI.some((clase) => clase.grado === estudiante.grade && clase.seccion === estudiante.section)
        ) return []
        if (claseFiltro !== 'all') {
          const clase = CLASES_EDUAI.find((item) => String(item.id) === claseFiltro)
          if (!clase || estudiante.grade !== clase.grado || estudiante.section !== clase.seccion) return []
        }
        if (gradoFiltro !== 'all' && estudiante.grade !== gradoFiltro) return []
        return [{ score, fecha: new Date(nota.updated_at) }]
      })
    const semanaActual = inicioSemana(new Date())

    return Array.from({ length: periodoSemanas }, (_, indice) => {
      const inicio = new Date(semanaActual)
      inicio.setDate(inicio.getDate() - (periodoSemanas - indice - 1) * 7)
      const fin = new Date(inicio)
      fin.setDate(fin.getDate() + 7)
      const notasSemana = notasFechadas.filter((nota) =>
        nota.fecha >= inicio && nota.fecha < fin
      )
      return {
        etiqueta: new Intl.DateTimeFormat(i18n.resolvedLanguage, { day: 'numeric', month: 'short' }).format(inicio),
        inicio,
        porcentaje: notasSemana.length
          ? Math.round((notasSemana.reduce((total, nota) => total + nota.score, 0) / notasSemana.length / 20) * 100)
          : null,
        cantidad: notasSemana.length,
      }
    })
  }, [datos.calificaciones, datos.calificacionesActividades, gradoFiltro, claseFiltro, periodoSemanas, mapaEstudiantes, i18n.resolvedLanguage])

  const semanasConDatos = serieRendimiento
    .map((semana, indice) => ({ semana, indice }))
    .filter((registro) => registro.semana.porcentaje !== null)
  const ultimaSemana = semanasConDatos[semanasConDatos.length - 1]
  const semanaAnterior = semanasConDatos[semanasConDatos.length - 2]
  const cambioRendimiento = ultimaSemana && semanaAnterior && ultimaSemana.indice - semanaAnterior.indice === 1
    ? (ultimaSemana.semana.porcentaje || 0) - (semanaAnterior.semana.porcentaje || 0)
    : null

  const chartWidth = Math.max(520, 48 + Math.max(serieRendimiento.length - 1, 1) * 72 + 24)
  const chartHeight = 220
  const chartPadding = { top: 24, right: 16, bottom: 34, left: 44 }
  const chartPlotHeight = chartHeight - chartPadding.top - chartPadding.bottom
  const chartPlotWidth = chartWidth - chartPadding.left - chartPadding.right
  const chartPoints: PuntoRendimiento[] = serieRendimiento.map((semana, indice) => ({
    x: chartPadding.left + (serieRendimiento.length === 1
      ? chartPlotWidth / 2
      : indice * chartPlotWidth / (serieRendimiento.length - 1)),
    y: semana.porcentaje === null
      ? null
      : chartPadding.top + ((100 - semana.porcentaje) / 100) * chartPlotHeight,
    semana,
    indice,
  }))
  const chartSegments: PuntoRendimiento[][] = []
  let chartSegment: PuntoRendimiento[] = []
  chartPoints.forEach((point) => {
    if (point.y === null) {
      if (chartSegment.length > 0) chartSegments.push(chartSegment)
      chartSegment = []
    } else {
      chartSegment.push(point)
    }
  })
  if (chartSegment.length > 0) chartSegments.push(chartSegment)
  const chartLinePath = chartSegments.map((segment) => segment
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`)
    .join(' ')).join(' ')
  const chartAreaPath = chartSegments.map((segment) => {
    const first = segment[0]
    const last = segment[segment.length - 1]
    const line = segment.map((point) => `L ${point.x} ${point.y}`).join(' ')
    return `M ${first.x} ${chartHeight - chartPadding.bottom} ${line} L ${last.x} ${chartHeight - chartPadding.bottom} Z`
  }).join(' ')

  const entregasVencidasPendientes = useMemo(() => {
    if (
      fuentesNoDisponibles.includes('students')
      || fuentesNoDisponibles.includes('contents')
      || fuentesNoDisponibles.includes('contentSubmissions')
    ) return null

    const ahora = Date.now()
    return datos.contenidos.reduce((total, contenido) => {
      if (contenido.is_private || !contenido.due_at || new Date(contenido.due_at).getTime() >= ahora) return total
      const inscritos = estudiantesDeCursos.filter((estudiante) =>
        estudiante.grade === contenido.class_grade && estudiante.section === contenido.class_section
      )
      if (inscritos.length === 0) return total
      const entregaron = new Set(datos.entregasContenido
        .filter((entrega) => entrega.content_id === contenido.id && entrega.responded_at)
        .map((entrega) => entrega.student_id))
      return total + Math.max(inscritos.length - entregaron.size, 0)
    }, 0)
  }, [datos.contenidos, datos.entregasContenido, estudiantesDeCursos, fuentesNoDisponibles])

  const eventosDeHoy = useMemo(() => {
    const hoy = fechaLocal(new Date())
    return events
      .filter((evento) => fechaLocal(new Date(evento.dueAt)) === hoy)
      .sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime())
  }, [events])

  const alertas = useMemo(() => {
    const items: { id: string; titulo: string; detalle: string; href: string }[] = []
    if (
      !fuentesNoDisponibles.some((fuente) =>
        ['assignments', 'assignmentSubmissions', 'grades', 'contents', 'contentSubmissions'].includes(fuente)
      )
      && revisionesPendientes > 0
    ) {
      items.push({
        id: 'review',
        titulo: t('dashboard.alert_pending_reviews', { count: revisionesPendientes }),
        detalle: t('dashboard.alert_review_detail'),
        href: '/entregas',
      })
    }
    if (entregasVencidasPendientes !== null && entregasVencidasPendientes > 0) {
      items.push({
        id: 'missing',
        titulo: t('dashboard.alert_missing_deliveries', { count: entregasVencidasPendientes }),
        detalle: t('dashboard.alert_missing_detail'),
        href: '/actividades',
      })
    }
    if (!fuentesNoDisponibles.includes('reflections') && estudiantesQuePidenRefuerzo > 0) {
      items.push({
        id: 'reinforcement',
        titulo: t('dashboard.alert_reflections', { count: estudiantesQuePidenRefuerzo }),
        detalle: t('dashboard.alert_reflections_detail'),
        href: '/analitica-educativa',
      })
    }
    if (cambioRendimiento !== null && cambioRendimiento < 0) {
      items.push({
        id: 'trend',
        titulo: t('dashboard.alert_declining', { value: Math.abs(cambioRendimiento) }),
        detalle: t('dashboard.alert_trend_detail'),
        href: '/analitica-educativa',
      })
    }
    return items
  }, [fuentesNoDisponibles, revisionesPendientes, entregasVencidasPendientes, estudiantesQuePidenRefuerzo, cambioRendimiento, t])

  const estudiantesNoDisponibles = fuentesNoDisponibles.includes('students')
  const clasesNoDisponibles = estudiantesNoDisponibles || fuentesNoDisponibles.includes('contents')
  const pendientesNoDisponibles = fuentesNoDisponibles.some((fuente) =>
    ['assignments', 'assignmentSubmissions', 'grades', 'contents', 'contentSubmissions'].includes(fuente)
  )
  const progresoNoDisponible = fuentesNoDisponibles.some((fuente) =>
    ['gradebooks', 'grades', 'activityGrades'].includes(fuente)
  )
  const totalEstudiantes = estudiantesNoDisponibles ? null : estudiantesDeCursos.length
  const totalClases = clasesNoDisponibles ? null : clasesActivas
  const totalPendientes = pendientesNoDisponibles ? null : revisionesPendientes
  const totalProgreso = progresoNoDisponible || progresoPorcentaje === null ? null : progresoPorcentaje

  const metricas = [
    {
      titulo: t('dashboard.registered_students'),
      valor: cargando ? '…' : totalEstudiantes === null ? '—' : totalEstudiantes,
      detalle: t('dashboard.students_metric_detail'),
      href: '/estudiantes',
      Icono: Users,
      color: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-200',
      fondo: 'border-blue-100 bg-blue-50/80 dark:border-blue-900/50 dark:bg-blue-950/25',
    },
    {
      titulo: t('dashboard.active_classes'),
      valor: cargando ? '…' : totalClases === null ? '—' : totalClases,
      detalle: t('dashboard.classes_metric_detail'),
      href: '/clases',
      Icono: BookOpen,
      color: 'bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-200',
      fondo: 'border-violet-100 bg-violet-50/80 dark:border-violet-900/50 dark:bg-violet-950/25',
    },
    {
      titulo: t('dashboard.pending_review'),
      valor: cargando ? '…' : totalPendientes === null ? '—' : totalPendientes,
      detalle: t('dashboard.pending_metric_detail'),
      href: '/entregas',
      Icono: ClipboardCheck,
      color: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-200',
      fondo: 'border-emerald-100 bg-emerald-50/80 dark:border-emerald-900/50 dark:bg-emerald-950/25',
    },
    {
      titulo: t('dashboard.overall_progress'),
      valor: cargando ? '…' : totalProgreso === null ? '—' : `${totalProgreso}%`,
      detalle: progresoPorcentaje === null ? t('dashboard.no_scores_yet') : t('dashboard.objective_progress_detail'),
      href: '/analitica-educativa',
      Icono: BarChart3,
      color: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-200',
      fondo: 'border-orange-100 bg-orange-50/80 dark:border-orange-900/50 dark:bg-orange-950/25',
    },
  ]

  const nombre = user?.nombre?.trim() || t('login.teacher')
  const fechaHoy = new Intl.DateTimeFormat(i18n.resolvedLanguage, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date())
  const formatoHora = (valor: string) => new Intl.DateTimeFormat(i18n.resolvedLanguage, {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(valor))

  const accesos = [
    { titulo: t('dashboard.create_activity'), detalle: t('dashboard.create_activity_detail'), href: '/actividades', Icono: ClipboardList, fondo: 'bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-200' },
    { titulo: t('dashboard.my_students'), detalle: t('dashboard.my_students_detail'), href: '/estudiantes', Icono: Users, fondo: 'bg-violet-50 text-violet-700 dark:bg-violet-900/30 dark:text-violet-200' },
    { titulo: t('dashboard.educational_material'), detalle: t('dashboard.material_detail'), href: '/materiales', Icono: BookOpen, fondo: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-200' },
    { titulo: t('dashboard.open_cora'), detalle: t('dashboard.cora_access_detail'), href: '/asistente-kora', Icono: Bot, fondo: 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-200' },
  ]

  const sourceChartUnavailable = fuentesNoDisponibles.some((fuente) =>
    ['grades', 'activityGrades'].includes(fuente)
  )
  const fuentesCalificacionNoDisponibles = fuentesNoDisponibles.some((fuente) =>
    ['gradebooks', 'grades', 'activityGrades'].includes(fuente)
  )

  if (user?.rol !== 'teacher') {
    return null
  }

  return (
    <div className="edu-student-home edu-teacher-home mx-auto max-w-7xl space-y-6 px-4 py-5 sm:px-6">
<header className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-eduai-deep to-eduai-primary p-6 text-white shadow-lg sm:p-8">

  <div className="relative z-10 min-w-0">

    <div>

      <p className="mb-1 text-sm font-semibold uppercase tracking-wider text-blue-200">
        {t('layout.teacher')}
      </p>

<h1 className="edu-saludo">
  <span className="edu-hola">¡Hola, </span>
  <span className="edu-nombre">
    {nombre}
  </span>
  <span className="edu-hola">!</span>
</h1>

<h2 className="edu-bienvenida">
  Bienvenid@ a <span>EDUAI</span>
</h2>

      <p className="mt-2 text-sm text-blue-100 sm:text-base">
        {t('dashboard.teacher_summary')}
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-2 text-xs font-medium text-blue-50 sm:text-sm">

        <span className="rounded-full bg-white/10 px-3 py-1.5 capitalize">
          {fechaHoy}
        </span>

      </div>

    </div>

  </div>

  <div className="absolute -right-8 -top-12 h-40 w-40 rounded-full bg-white/10" />

  <div className="absolute -bottom-16 right-24 h-32 w-32 rounded-full bg-white/5" />

<div className="relative z-10 edu-proxima-actividad">

    <Link to="/actividades" className="flex min-w-0 items-center gap-3 rounded-2xl border border-white/15 bg-white/10 p-4 text-left backdrop-blur-sm transition">
      <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl bg-white/15"><CalendarDays className="h-5 w-5" /></span>
      <span className="min-w-0">
        <span className="block text-xs font-semibold uppercase tracking-wide text-blue-100">{t('dashboard.today_title')}</span>
        <span className="mt-1 block text-sm font-bold">{t('dashboard.view_all_activities')}</span>
      </span>
      <ArrowRight className="ml-auto h-4 w-4" />
    </Link>

  </div>


<div className="edu-universo" aria-hidden="true">

  <div className="edu-halo halo-uno" />
  <div className="edu-halo halo-dos" />
  <div className="edu-halo halo-tres" />

  <div className="edu-orbita orbita-uno" />
  <div className="edu-orbita orbita-dos" />

<img
  src={koraBanner}
  alt=""
  className="edu-kora-banner"
/>

  <span className="edu-estrella estrella-uno">✦</span>
  <span className="edu-estrella estrella-dos">✧</span>
  <span className="edu-estrella estrella-tres">✦</span>
  <span className="edu-estrella estrella-cuatro">✧</span>
  <span className="edu-estrella estrella-cinco">✦</span>

  <div className="edu-particula particula-uno" />
  <div className="edu-particula particula-dos" />
  <div className="edu-particula particula-tres" />

</div>

</header>

      <AvisosEscolares />

      {error && (
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-900/20 dark:text-amber-200">
          {error}
        </p>
      )}

      <section aria-label={t('dashboard.summary')} className="ed-metrics grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {metricas.map(({ titulo, valor, detalle, href, Icono, color, fondo }) => (
          <Link key={titulo} to={href} className={`group flex min-h-24 items-center gap-3 rounded-2xl border p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${fondo}`}>
            <span className={`flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-xl ${color}`}><Icono className="h-6 w-6" /></span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center justify-between gap-2">
                <span className="text-2xl font-bold leading-none text-eduai-deep dark:text-white">{valor}</span>
                <ArrowRight className="h-4 w-4 flex-shrink-0 text-gray-400 transition group-hover:translate-x-1 group-hover:text-eduai-primary" />
              </span>
              <span className="mt-1 block text-sm font-semibold text-gray-700 dark:text-gray-200">{titulo}</span>
              <span className="mt-0.5 block truncate text-[11px] text-gray-500 dark:text-gray-400">{detalle}</span>
            </span>
          </Link>
        ))}
      </section>

      <section className="ed-panels grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(280px,0.8fr)]">
        <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-eduai-surface sm:p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-bold text-eduai-deep dark:text-white">
                <BarChart3 className="h-5 w-5 text-eduai-primary" /> {t('dashboard.performance_title')}
              </h2>
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{t('dashboard.performance_description')}</p>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <label className="text-xs font-semibold text-gray-500 dark:text-gray-400">
                {t('dashboard.filter_class')}
                <select value={claseFiltro} onChange={(event) => setClaseFiltro(event.target.value)} className="mt-1 block w-full rounded-lg border border-gray-200 bg-white px-2 py-2 text-xs text-gray-700 dark:border-gray-600 dark:bg-eduai-deep/30 dark:text-white">
                  <option value="all">{t('dashboard.all_classes')}</option>
                  {clasesDelDocente.map((clase) => <option key={clase.id} value={String(clase.id)}>{clase.materia}</option>)}
                </select>
              </label>
              <label className="text-xs font-semibold text-gray-500 dark:text-gray-400">
                {t('dashboard.filter_grade')}
                <select value={gradoFiltro} onChange={(event) => setGradoFiltro(event.target.value)} className="mt-1 block w-full rounded-lg border border-gray-200 bg-white px-2 py-2 text-xs text-gray-700 dark:border-gray-600 dark:bg-eduai-deep/30 dark:text-white">
                  <option value="all">{t('dashboard.all_grades')}</option>
                  {[...new Set(clasesDelDocente.map((clase) => clase.grado))].map((grado) => <option key={grado} value={grado}>{grado}</option>)}
                </select>
              </label>
              <label className="col-span-2 text-xs font-semibold text-gray-500 dark:text-gray-400 sm:col-span-1">
                {t('dashboard.filter_period')}
                <select value={periodoSemanas} onChange={(event) => setPeriodoSemanas(Number(event.target.value))} className="mt-1 block w-full rounded-lg border border-gray-200 bg-white px-2 py-2 text-xs text-gray-700 dark:border-gray-600 dark:bg-eduai-deep/30 dark:text-white">
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((semanas) => <option key={semanas} value={semanas}>{t('dashboard.weeks', { count: semanas })}</option>)}
                </select>
              </label>
            </div>
          </div>

          {!cargando && (sourceChartUnavailable || semanasConDatos.length === 0) && (
            <p className="mb-3 w-full rounded-xl bg-gray-50 px-4 py-3 text-center text-sm text-gray-500 dark:bg-eduai-deep/30 dark:text-gray-400">
              {sourceChartUnavailable ? t('dashboard.chart_data_unavailable') : t('dashboard.no_performance_data')}
            </p>
          )}
          <div className="mt-3 overflow-x-auto">
            <svg
              role="img"
              aria-label={t('dashboard.performance_title')}
              viewBox={`0 0 ${chartWidth} ${chartHeight}`}
              width={chartWidth}
              height={chartHeight}
              className="block max-w-none text-gray-400"
            >
              <defs>
                <linearGradient id="teacher-performance-fill" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="#2563eb" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#2563eb" stopOpacity="0.01" />
                </linearGradient>
              </defs>
              {[0, 25, 50, 75, 100].map((valor) => {
                const y = chartPadding.top + ((100 - valor) / 100) * chartPlotHeight
                return (
                  <g key={valor}>
                    <line x1={chartPadding.left} x2={chartWidth - chartPadding.right} y1={y} y2={y} stroke="#e2e8f0" strokeDasharray={valor === 0 ? undefined : '3 5'} />
                    <text x={chartPadding.left - 9} y={y + 4} textAnchor="end" className="fill-gray-400 text-[10px]">{valor}%</text>
                  </g>
                )
              })}
              {chartAreaPath && <path d={chartAreaPath} fill="url(#teacher-performance-fill)" />}
              {chartLinePath && <path d={chartLinePath} fill="none" stroke="#2563eb" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />}
              {chartPoints.map((point) => (
                <g key={point.semana.inicio.toISOString()}>
                  {point.y !== null && point.semana.porcentaje !== null && (
                    <>
                      <title>{`${point.semana.etiqueta}: ${t('dashboard.weekly_score_tooltip', {
                        count: point.semana.cantidad,
                        value: point.semana.porcentaje,
                      })}`}</title>
                      <circle cx={point.x} cy={point.y} r="5" fill="#2563eb" stroke="white" strokeWidth="2" />
                      <text x={point.x} y={point.y - 12} textAnchor="middle" className="fill-blue-800 text-[10px] font-bold dark:fill-blue-200">
                        {point.semana.porcentaje}%
                      </text>
                    </>
                  )}
                  <text x={point.x} y={chartHeight - 8} textAnchor="middle" className="fill-gray-500 text-[10px]">
                    {t('dashboard.week_short', { number: point.indice + 1 })}
                  </text>
                </g>
              ))}
            </svg>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {sourceChartUnavailable ? t('dashboard.chart_data_unavailable') : t('dashboard.chart_source_note')}
            </p>
            <span className={`inline-flex items-center gap-1 text-sm font-bold ${
              cambioRendimiento === null
                ? 'text-gray-500'
                : cambioRendimiento > 0
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : cambioRendimiento < 0
                    ? 'text-rose-700 dark:text-rose-300'
                    : 'text-gray-500'
            }`}>
              {cambioRendimiento === null
                ? <Minus className="h-4 w-4" />
                : cambioRendimiento > 0
                  ? <ArrowUpRight className="h-4 w-4" />
                  : cambioRendimiento < 0
                    ? <ArrowDownRight className="h-4 w-4" />
                    : <Minus className="h-4 w-4" />}
              {cambioRendimiento === null
                ? t('dashboard.trend_insufficient')
                : t(cambioRendimiento > 0 ? 'dashboard.trend_up' : cambioRendimiento < 0 ? 'dashboard.trend_down' : 'dashboard.trend_stable', {
                  value: Math.abs(cambioRendimiento),
                })}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-blue-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-eduai-surface sm:p-6">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-amber-500" />
            <div>
              <h2 className="font-bold text-eduai-deep dark:text-white">{t('dashboard.quick_access')}</h2>
              <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{t('dashboard.quick_access_detail')}</p>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            {accesos.map(({ titulo, detalle, href, Icono, fondo }) => (
              <Link key={href} to={href} className="group flex min-h-24 flex-col items-center justify-center rounded-xl border border-blue-100 bg-gradient-to-br from-white to-blue-50/80 p-3 text-center transition hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-sm dark:border-gray-700 dark:from-eduai-surface dark:to-eduai-deep/30">
                <span className={`mb-2 flex h-9 w-9 items-center justify-center rounded-xl ${fondo}`}><Icono className="h-5 w-5" /></span>
                <span className="block text-xs font-bold text-gray-800 dark:text-white">{titulo}</span>
                <span className="mt-0.5 line-clamp-2 text-[10px] text-gray-500 dark:text-gray-400">{detalle}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="ed-panels grid gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,0.9fr)_minmax(0,1.2fr)]">
        <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-eduai-surface sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-bold text-eduai-deep dark:text-white">
                <CalendarDays className="h-5 w-5 text-eduai-primary" /> {t('dashboard.today_title')}
              </h2>
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{fechaHoy}</p>
            </div>
            <Link to="/actividades" className="text-xs font-bold text-eduai-primary hover:underline">{t('dashboard.view_all_activities')}</Link>
          </div>
          {errorCalendario && (
            <p role="alert" className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-900/20 dark:text-amber-200">
              {errorCalendario === 'not_configured'
                ? t('dashboard.configure_supabase')
                : t('dashboard.calendar_load_error', { error: errorCalendario })}
            </p>
          )}
          {cargandoCalendario ? (
            <p role="status" className="py-6 text-center text-sm text-gray-500">{t('dashboard.loading_today')}</p>
          ) : eventosDeHoy.length > 0 ? (
            <div className="space-y-2">
              {eventosDeHoy.slice(0, 3).map((evento) => (
                <div key={evento.id} className="flex items-center gap-3 rounded-xl border border-gray-100 p-3 transition hover:border-blue-200 hover:bg-blue-50/50 dark:border-gray-700 dark:hover:bg-eduai-deep/20">
                <Link to={evento.href} className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="min-w-16 rounded-lg bg-blue-50 px-2 py-2 text-center text-xs font-bold text-eduai-primary dark:bg-blue-900/30 dark:text-blue-200">
                    {formatoHora(evento.dueAt)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-gray-800 dark:text-white">{textoPlanoEnriquecido(evento.title)}</span>
                    <span className="mt-1 block truncate text-xs text-gray-500 dark:text-gray-400">
                      {evento.courseName || t('dashboard.course_not_set')}
                      {evento.classGrade && evento.classSection ? ` · ${evento.classGrade} ${evento.classSection}` : ''}
                    </span>
                  </span>
                  <span className="rounded-full bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-700 dark:bg-amber-900/30 dark:text-amber-200">
                    {t(evento.assignmentId && completedActivityIds.has(evento.assignmentId) ? 'activities.calendar_done' : 'dashboard.due_today')}
                  </span>
                </Link>
                {evento.assignmentId && <button type="button" aria-pressed={completedActivityIds.has(evento.assignmentId)} aria-label={`${t(completedActivityIds.has(evento.assignmentId) ? 'activities.mark_pending' : 'activities.mark_completed')}: ${textoPlanoEnriquecido(evento.title)}`} disabled={!completionReady || savingActivityId !== null} onClick={() => { if (evento.assignmentId) void setActivityCompleted(evento.assignmentId, !completedActivityIds.has(evento.assignmentId)) }} className="shrink-0 rounded-lg p-2 text-eduai-primary disabled:opacity-40">{savingActivityId === evento.assignmentId ? <RefreshCw className="h-5 w-5 animate-spin" /> : completedActivityIds.has(evento.assignmentId) ? <CheckCircle2 className="h-5 w-5 text-emerald-600" /> : <Circle className="h-5 w-5" />}</button>}
                </div>
              ))}
            </div>
          ) : !errorCalendario ? (
            <p className="rounded-xl border border-dashed border-gray-300 px-3 py-5 text-center text-sm text-gray-500 dark:border-gray-700">
              {t('dashboard.no_today_events')}
            </p>
          ) : null}
          {completionError && <div role="alert" className="mt-3 text-xs text-red-700 dark:text-red-300">{completionError}<button type="button" onClick={recargarCalendario} className="ml-2 font-semibold underline">{t('calendar.retry')}</button></div>}
          <div className="mt-4 border-t border-gray-100 pt-3 dark:border-gray-700">
            <div className="mb-2 flex items-center gap-2">
              <Clock3 className="h-4 w-4 text-eduai-primary" />
              <h3 className="text-xs font-bold text-gray-700 dark:text-gray-200">{t('dashboard.class_schedule')}</h3>
            </div>
            {clasesDelDocente.length > 0 ? (
              <div className="space-y-1.5">
                {clasesDelDocente.map((clase) => (
                  <Link key={clase.id} to={`/clases/${clase.id}`} className="flex items-center justify-between gap-2 rounded-lg bg-gray-50 px-2.5 py-2 transition hover:bg-blue-50 dark:bg-eduai-deep/30 dark:hover:bg-eduai-deep/50">
                    <span className="min-w-0 truncate text-xs font-semibold text-gray-700 dark:text-gray-200">{clase.materia} · {clase.etiqueta}</span>
                    <span className="flex-shrink-0 text-[11px] font-bold text-eduai-primary">{clase.horario}</span>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="text-xs text-gray-500 dark:text-gray-400">{t('dashboard.no_teacher_schedule')}</p>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-eduai-surface sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-lg font-bold text-eduai-deep dark:text-white">
              <AlertTriangle className="h-5 w-5 text-amber-500" /> {t('dashboard.alerts_title')}
            </h2>
            <span className="rounded-full bg-rose-100 px-2.5 py-1 text-xs font-bold text-rose-700 dark:bg-rose-900/40 dark:text-rose-200">{alertas.length}</span>
          </div>
          {alertas.length > 0 ? (
            <div className="space-y-2">
              {alertas.slice(0, 4).map((alerta) => (
                <Link key={alerta.id} to={alerta.href} className="flex items-start gap-2.5 rounded-xl border border-amber-100 bg-amber-50/50 p-3 transition hover:bg-amber-50 dark:border-amber-900/50 dark:bg-amber-900/10 dark:hover:bg-amber-900/20">
                  <Lightbulb className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-600 dark:text-amber-300" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-gray-800 dark:text-white">{alerta.titulo}</span>
                    <span className="mt-1 block text-xs text-gray-500 dark:text-gray-400">{alerta.detalle}</span>
                  </span>
                  <ArrowRight className="mt-1 h-4 w-4 flex-shrink-0 text-amber-600" />
                </Link>
              ))}
            </div>
          ) : (
            <p className="rounded-xl bg-gray-50 px-4 py-6 text-center text-sm text-gray-500 dark:bg-eduai-deep/30 dark:text-gray-400">
              {fuentesNoDisponibles.length > 0 ? t('dashboard.alerts_unavailable') : t('dashboard.no_alerts')}
            </p>
          )}
        </div>

        <div className="ed-kora relative overflow-hidden rounded-2xl border border-indigo-700 bg-gradient-to-br from-indigo-950 via-blue-900 to-indigo-800 p-5 text-white shadow-md sm:p-6">
          <div aria-hidden="true" className="absolute -right-3 -top-3 h-24 w-24 rounded-full bg-white/10 blur-xl" />
          <div className="relative z-10 flex items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-bold">
                <Sparkles className="h-5 w-5 text-sky-200" /> {t('dashboard.cora_title')}
              </h2>
              <p className="mt-1 text-xs text-blue-100">{t('dashboard.live_refresh')}</p>
            </div>
            <button type="button" onClick={() => setRevisionDatos((value) => value + 1)} disabled={cargando}
              aria-label={t('dashboard.refresh_data')} className="rounded-xl border border-white/20 bg-white/10 p-3 text-sky-100 transition hover:bg-white/20 disabled:opacity-50"><RefreshCw className={`h-5 w-5 ${cargando ? 'animate-spin' : ''}`} /></button>
          </div>
          <div className="relative z-10 mt-4 space-y-3 rounded-xl bg-white p-3.5 text-xs leading-5 text-slate-700 shadow-sm">
            <p className="font-semibold">
              {cargando ? t('calendar.loading') : fuentesNoDisponibles.includes('reflections') || estudiantesNoDisponibles
                ? t('dashboard.reflections_unavailable')
                : participacionEncuesta === null ? t('dashboard.no_registered_students')
                  : t('dashboard.live_response_rate', { percent: participacionEncuesta, count: respondieronActuales, total: estudiantesDeCursos.length })}
            </p>
            <p className="border-t border-slate-100 pt-2">
              {cargando ? '…' : fuentesCalificacionNoDisponibles || estudiantesNoDisponibles
                ? t('dashboard.live_grades_unavailable')
                : promedioActual === null ? t('dashboard.no_scores_yet')
                  : t('dashboard.live_average', {
                    average: new Intl.NumberFormat(i18n.resolvedLanguage, { maximumFractionDigits: 1 }).format(promedioActual),
                    count: promediosActuales.length,
                  })}
            </p>
            {!cargando && !fuentesCalificacionNoDisponibles && !estudiantesNoDisponibles && promedioActual !== null && <p>
              {t('dashboard.live_eleven', { count: estudiantesConOnce })}
            </p>}
          </div>
          <p className="relative z-10 mt-3 text-[10px] leading-4 text-blue-100">{t('dashboard.live_scope')}</p>
          {ultimaActualizacion && <p className="relative z-10 mt-1 text-[10px] text-blue-200">{t('dashboard.live_updated', { time: formatoHora(ultimaActualizacion.toISOString()) })}</p>}
          <div className="relative z-10 mt-4 flex flex-wrap gap-2">
            <Link to="/analitica-educativa" className="rounded-full bg-blue-600 px-3 py-2 text-xs font-bold text-white transition hover:bg-blue-500">
              {t('dashboard.view_analysis')}
            </Link>
            <Link to="/asistente-kora" className="rounded-full border border-white/30 bg-white/10 px-3 py-2 text-xs font-bold text-white transition hover:bg-white/20">
              {t('dashboard.talk_to_cora')}
            </Link>
          </div>
        </div>
      </section>

      <section className="ed-follow rounded-2xl border border-blue-100 bg-white p-5 shadow-sm dark:border-blue-900 dark:bg-eduai-surface sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-eduai-deep dark:text-white">
              <ClipboardList className="h-5 w-5 text-eduai-primary" /> {t('dashboard.learning_summary')}
            </h2>
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{t('dashboard.objective_vs_reflection')}</p>
          </div>
          <Link to="/analitica-educativa" className="inline-flex items-center justify-center gap-2 rounded-xl bg-eduai-primary px-4 py-2.5 text-sm font-bold text-white transition hover:opacity-90">
            {t('dashboard.open_full_analysis')} <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
        <div className="mt-5 grid gap-4 divide-y divide-gray-100 sm:grid-cols-3 sm:divide-x sm:divide-y-0 dark:divide-gray-700">
          <IndicadorAprendizaje
            titulo={t('dashboard.self_report_comprehension')}
            valor={fuentesNoDisponibles.includes('reflections')
              ? '—'
              : promedioComprension === null
                ? '—'
                : `${Math.round((promedioComprension / 4) * 100)}%`}
            detalle={t('dashboard.self_report_detail')}
          />
          <IndicadorAprendizaje
            titulo={t('dashboard.high_performance')}
            valor={fuentesNoDisponibles.some((fuente) => ['gradebooks', 'grades', 'activityGrades'].includes(fuente))
              ? '—'
              : calificacionesObjetivas.length === 0 ? '—' : `${estudiantesAltoRendimiento} / ${estudiantesConCalificacion}`}
            detalle={t('dashboard.high_performance_ratio_detail')}
          />
          <IndicadorAprendizaje
            titulo={t('dashboard.objective_support')}
            valor={fuentesNoDisponibles.some((fuente) => ['gradebooks', 'grades', 'activityGrades'].includes(fuente))
              ? '—'
              : calificacionesObjetivas.length === 0 ? '—' : estudiantesBajoRendimiento}
            detalle={t('dashboard.objective_support_detail')}
          />
        </div>
        <p className="mt-4 border-t border-gray-100 pt-3 text-xs text-gray-500 dark:border-gray-700 dark:text-gray-400">
          {t('dashboard.objective_thresholds')}
        </p>
      </section>
    </div>
  )
}

function IndicadorAprendizaje({ titulo, valor, detalle }: { titulo: string; valor: string | number; detalle: string }) {
  return (
    <article className="rounded-xl bg-gray-50 p-4 dark:bg-eduai-deep/30">
      <p className="text-xs font-semibold text-gray-500 dark:text-gray-400">{titulo}</p>
      <p className="mt-2 text-2xl font-bold text-eduai-deep dark:text-white">{valor}</p>
      <p className="mt-1 text-xs leading-5 text-gray-500 dark:text-gray-400">{detalle}</p>
    </article>
  )
}
