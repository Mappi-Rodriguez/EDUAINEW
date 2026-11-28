import { createElement, Fragment, useCallback, useEffect, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import ReactQuill from 'react-quill-new'
import 'react-quill-new/dist/quill.snow.css'
import {
  ArrowLeft, BookOpen, Lock, Globe, Plus, Upload, X, Download, Folder, FolderPlus,
  Users, Calendar, LoaderCircle, FileText, Pencil, Send, Archive, RotateCcw, ChevronDown,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useCalendarEvents } from '../contexts/CalendarEventsContext'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { CLASES_EDUAI } from '../data/clases'
import { normalizarContenidoEnriquecido, textoPlanoEnriquecido } from '../lib/contenidoEnriquecido'
import WorkspaceAiPolicy, { defaultWorkspaceAi } from '../components/WorkspaceAiPolicy'
import type { WorkspaceAiSettings } from '../components/WorkspaceAiPolicy'

interface AdjuntoClase {
  nombre: string
  ruta: string
  tamaño: number
  tipo: string
}

interface ContenidoClase extends Partial<WorkspaceAiSettings> {
  id: string
  teacher_id: string
  archived_at: string | null
  course_id?: string | null
  folder_id: string | null
  title: string
  instructions: string
  term: number
  is_private: boolean
  attachments: AdjuntoClase[]
  due_at: string | null
  created_at: string
}

interface CarpetaContenido {
  id: string
  course_id?: string | null
  name: string
  class_grade: string
  class_section: string
  term: number
  created_at: string
}

interface ArchivoCarpeta {
  id: string
  folder_id: string
  name: string
  storage_path: string
  size_bytes: number
  mime_type: string
  created_at: string
}

interface ActividadContenido {
  content_id: string
  student_id: string
  read_at: string | null
  response_text: string | null
  response_path: string | null
  response_name: string | null
  responded_at: string | null
}

interface ReflexionAprendizaje {
  content_id: string
  student_id: string
  comprehension: string
  used_ai: boolean
  ai_purposes: string[]
  learning_takeaway: string
  difficulty: string
  reinforcement_topic: string
  submitted_at: string
}

interface FormularioReflexion {
  comprehension: string
  used_ai: '' | 'yes' | 'no'
  ai_purposes: string[]
  learning_takeaway: string
  difficulty: string
  reinforcement_topic: string
}

const formularioReflexionVacio = (): FormularioReflexion => ({
  comprehension: '',
  used_ai: '',
  ai_purposes: [],
  learning_takeaway: '',
  difficulty: '',
  reinforcement_topic: '',
})

const formularioReflexionCompleto = (formulario: FormularioReflexion) =>
  Boolean(
    formulario.comprehension
    && formulario.used_ai
    && (formulario.used_ai !== 'yes' || formulario.ai_purposes.length > 0)
    && formulario.learning_takeaway.trim()
    && formulario.difficulty
    && formulario.reinforcement_topic,
  )

interface AlumnoClase {
  id: string
  first_name: string
  last_name: string
}

const TRIMESTRES = [
  { id: 1, key: 'class_content.term_i' },
  { id: 2, key: 'class_content.term_ii' },
  { id: 3, key: 'class_content.term_iii' },
]

const mensajeError = (error: unknown, t: TFunction) =>
  error instanceof Error ? error.message : t('class_content.unexpected_error')

const mensajeErrorContenido = (error: { message: string }, t: TFunction) => {
  if (/Could not find the table 'public\.class_contents' in the schema cache/i.test(error.message)) {
    return t('class_content.content_schema_missing')
  }
  if (/Could not find the 'due_at' column of 'class_contents' in the schema cache/i.test(error.message)) {
    return t('class_content.due_at_missing')
  }
  if (/Could not find the 'folder_id' column of 'class_contents' in the schema cache/i.test(error.message)) {
    return t('class_content.folder_schema_missing')
  }
  return error.message
}

const mensajeErrorCarpetas = (error: { message: string; code?: string }, t: TFunction) =>
  error.code === 'PGRST205'
  || /Could not find the table 'public\.class_content_folders' in the schema cache/i.test(error.message)
    ? t('class_content.folders_schema_missing')
    : error.message

const mensajeErrorArchivos = (error: { message: string; code?: string }, t: TFunction) => {
  if (/bucket.*not found/i.test(error.message)) return t('class_content.storage_bucket_missing')
  if (/row-level security|permission denied/i.test(error.message)) return t('class_content.storage_permission_missing')
  if (error.code === 'PGRST205' || /Could not find the table 'public\.class_content_files' in the schema cache/i.test(error.message)) {
    return t('class_content.files_schema_missing')
  }
  return error.message
}

const mensajeErrorSeguimiento = (error: unknown, t: TFunction) => {
  const mensaje = mensajeError(error, t)
  return /Could not find the table 'public\.class_content_activity' in the schema cache/i.test(mensaje)
    ? t('class_content.activity_schema_missing')
    : mensaje
}

const textoPlano = textoPlanoEnriquecido

const renderizarContenido = (contenido: string, aplanarParrafos = false): ReactNode => {
  const documento = new DOMParser().parseFromString(normalizarContenidoEnriquecido(contenido), 'text/html')
  const etiquetasPermitidas = new Set([
    'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'ol', 'ul', 'li',
    'h1', 'h2', 'h3', 'blockquote', 'pre', 'span',
  ])
  const clasesPermitidas = new Set([
    'ql-font-serif', 'ql-font-monospace', 'ql-font-sans-serif',
    'ql-size-small', 'ql-size-large', 'ql-size-huge',
    'ql-align-center', 'ql-align-right', 'ql-align-justify',
  ])
  const fuentes: Record<string, string> = {
    'ql-font-serif': 'serif',
    'ql-font-monospace': 'monospace',
    'ql-font-sans-serif': 'sans-serif',
  }
  const tamanos: Record<string, string> = {
    'ql-size-small': '0.75em',
    'ql-size-large': '1.5em',
    'ql-size-huge': '2.5em',
  }
  let siguienteClave = 0

  const convertirNodo = (nodo: Node): ReactNode => {
    if (nodo.nodeType === Node.TEXT_NODE) return nodo.textContent
    if (!(nodo instanceof HTMLElement)) return null

    const etiqueta = nodo.tagName.toLowerCase()
    if (['script', 'style', 'iframe', 'object', 'svg'].includes(etiqueta)) return null
    const clave = siguienteClave++
    const hijos = Array.from(nodo.childNodes).map(convertirNodo)
    if (aplanarParrafos && etiqueta === 'p') {
      return createElement(Fragment, { key: clave }, ...hijos)
    }
    if (!etiquetasPermitidas.has(etiqueta)) {
      return createElement(Fragment, { key: clave }, ...hijos)
    }

    const estilo: CSSProperties = {}
    const clases = Array.from(nodo.classList).filter((clase) => clasesPermitidas.has(clase))
    for (const clase of clases) {
      if (fuentes[clase]) estilo.fontFamily = fuentes[clase]
      if (tamanos[clase]) estilo.fontSize = tamanos[clase]
      if (clase === 'ql-align-center') estilo.textAlign = 'center'
      if (clase === 'ql-align-right') estilo.textAlign = 'right'
      if (clase === 'ql-align-justify') estilo.textAlign = 'justify'
    }

    const color = nodo.style.color
    if (/^#[\da-f]{3,8}$/i.test(color) || /^rgba?\([\d\s.,%]+\)$/i.test(color)) {
      estilo.color = color
    }
    const colorFondo = nodo.style.backgroundColor
    if (/^#[\da-f]{3,8}$/i.test(colorFondo) || /^rgba?\([\d\s.,%]+\)$/i.test(colorFondo)) {
      estilo.backgroundColor = colorFondo
    }
    const alineacion = nodo.style.textAlign
    if (['left', 'center', 'right', 'justify'].includes(alineacion)) {
      estilo.textAlign = alineacion as CSSProperties['textAlign']
    }

    return createElement(
      etiqueta,
      {
        key: clave,
        className: clases.join(' ') || undefined,
        style: Object.keys(estilo).length ? estilo : undefined,
      },
      ...hijos,
    )
  }

  return Array.from(documento.body.childNodes).map(convertirNodo)
}

const formatosEditor = [
  'bold', 'italic', 'underline', 'strike', 'font', 'size',
  'color', 'background', 'align', 'list', 'header',
]
const modulosEditor = {
  toolbar: [
    ['bold', 'italic', 'underline', 'strike'],
    [{ font: [] }, { size: ['small', false, 'large', 'huge'] }],
    [{ color: [] }, { background: [] }],
    [{ header: [1, 2, 3, false] }, { align: [] }],
    [{ list: 'ordered' }, { list: 'bullet' }],
    ['clean'],
  ],
}

const fechaParaEntradaLocal = (fecha: string | null) => {
  if (!fecha) return ''
  const valor = new Date(fecha)
  if (Number.isNaN(valor.getTime())) return ''
  return new Date(valor.getTime() - valor.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

const obtenerEstadoEntrega = (
  actividad: ActividadContenido | undefined,
  fechaLimite: string | null,
  ahora: number,
) => {
  if (!actividad?.read_at) {
    return { texto: 'class_content.not_read', clases: 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200' }
  }
  if (actividad.responded_at) {
    const respondioATiempo = !fechaLimite
      || new Date(actividad.responded_at).getTime() <= new Date(fechaLimite).getTime()
    return respondioATiempo
      ? { texto: 'class_content.submitted_on_time', clases: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-200' }
      : { texto: 'class_content.submitted_late', clases: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-200' }
  }
  if (fechaLimite && new Date(fechaLimite).getTime() < ahora) {
    return { texto: 'class_content.not_submitted_on_time', clases: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-200' }
  }
  return {
    texto: fechaLimite ? 'class_content.read_not_submitted' : 'class_content.read_no_due_date',
    clases: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-200',
  }
}

interface ClaseContenido {
  id: string | number
  materia: string
  grado: string
  seccion: string
  etiqueta: string
}

export default function DetalleClase() {
  const { t } = useTranslation()
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const claseEstatica = CLASES_EDUAI.find((opcion) => String(opcion.id) === id)
  const [curso, setCurso] = useState<{ id: string; materia: string; grado: string; seccion: string; etiqueta: string } | null>(null)
  const [cargandoCurso, setCargandoCurso] = useState(false)
  const [errorCurso, setErrorCurso] = useState('')
  const clase = claseEstatica ?? (curso?.id === id ? curso : undefined)
  const courseId = claseEstatica ? undefined : id
  useEffect(() => {
    let vigente = true
    setCurso(null)
    setErrorCurso('')
    if (claseEstatica || !id || !user) return
    async function cargarCurso() {
      setCargandoCurso(true)
      try {
        if (!isSupabaseConfigured) throw new Error(t('classes.configure_supabase'))
        const { data, error } = await supabase.from('courses').select('id,name,class_grade,class_section').eq('id', id).maybeSingle()
        if (error) throw new Error(error.message)
        if (vigente && data?.class_grade && data.class_section) setCurso({
          id: data.id, materia: data.name, grado: data.class_grade, seccion: data.class_section, etiqueta: data.class_grade,
        })
      } catch (error) {
        if (vigente) setErrorCurso(t('classes.load_courses_error', { error: mensajeError(error, t) }))
      } finally { if (vigente) setCargandoCurso(false) }
    }
    void cargarCurso()
    return () => { vigente = false }
  }, [id, claseEstatica, user, t])

  if (!clase) return <div className="mx-auto max-w-3xl rounded-2xl bg-white p-8 text-center shadow-sm dark:bg-eduai-surface">
    <p role={errorCurso ? 'alert' : 'status'} className="text-gray-600 dark:text-gray-300">{errorCurso || t(cargandoCurso ? 'classes.loading' : 'class_content.no_class_found')}</p>
    <button type="button" onClick={() => navigate('/clases')} className="mt-4 font-semibold text-eduai-primary">{t('class_content.back_to_classes')}</button>
  </div>

  return <ContenidoDetalleClase key={id} clase={clase} courseId={courseId} />
}

function ContenidoDetalleClase({ clase, courseId }: { clase: ClaseContenido; courseId?: string }) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { reload: actualizarCalendario } = useCalendarEvents()
  const [trimestreAbierto, setTrimestreAbierto] = useState(3)
  const [contenido, setContenido] = useState<ContenidoClase[]>([])
  const [carpetas, setCarpetas] = useState<CarpetaContenido[]>([])
  const [archivosCarpeta, setArchivosCarpeta] = useState<ArchivoCarpeta[]>([])
  const [carpetaAbiertaId, setCarpetaAbiertaId] = useState<string | null>(null)
  const [cargandoCarpetas, setCargandoCarpetas] = useState(false)
  const [cargandoArchivosCarpeta, setCargandoArchivosCarpeta] = useState(false)
  const [alumnos, setAlumnos] = useState<AlumnoClase[]>([])
  const [actividadPorContenido, setActividadPorContenido] = useState<Record<string, ActividadContenido[]>>({})
  const [reflexionesPorContenido, setReflexionesPorContenido] = useState<Record<string, ReflexionAprendizaje>>({})
  const [formulariosReflexion, setFormulariosReflexion] = useState<Record<string, FormularioReflexion>>({})
  const [encuestasAbiertas, setEncuestasAbiertas] = useState<Record<string, boolean>>({})
  const [estadoReflexion, setEstadoReflexion] = useState('')
  const [cargandoReflexiones, setCargandoReflexiones] = useState(false)
  const [guardandoReflexionId, setGuardandoReflexionId] = useState<string | null>(null)
  const [cargando, setCargando] = useState(true)
  const [cargandoAlumnos, setCargandoAlumnos] = useState(false)
  const [estado, setEstado] = useState('')
  const [estadoAlumnos, setEstadoAlumnos] = useState('')
  const [estadoActividad, setEstadoActividad] = useState('')
  const [seguimientoSinDatos, setSeguimientoSinDatos] = useState(false)
  const [modalAbierto, setModalAbierto] = useState(false)
  const [modalCarpetaAbierto, setModalCarpetaAbierto] = useState(false)
  const [nombreCarpeta, setNombreCarpeta] = useState('')
  const [creandoCarpeta, setCreandoCarpeta] = useState(false)
  const [subiendoArchivosCarpeta, setSubiendoArchivosCarpeta] = useState(false)
  const [contenidoEditandoId, setContenidoEditandoId] = useState<string | null>(null)
  const [titulo, setTitulo] = useState('')
  const [instrucciones, setInstrucciones] = useState('')
  const [fechaLimite, setFechaLimite] = useState('')
  const [archivos, setArchivos] = useState<File[]>([])
  const [convertirWordWorkspace, setConvertirWordWorkspace] = useState(false)
  const [workspaceAi, setWorkspaceAi] = useState<WorkspaceAiSettings>(defaultWorkspaceAi)
  const [contenidoAbiertoId, setContenidoAbiertoId] = useState<string | null>(null)
  const [mostrarArchivadas, setMostrarArchivadas] = useState(false)
  const [cambiandoArchivoId, setCambiandoArchivoId] = useState<string | null>(null)
  const [detallesAbiertos, setDetallesAbiertos] = useState<Record<string, boolean>>({})
  const [respuestaTexto, setRespuestaTexto] = useState('')
  const [archivoRespuesta, setArchivoRespuesta] = useState<File | null>(null)
  const [esPrivado, setEsPrivado] = useState(false)
  const [publicando, setPublicando] = useState(false)
  const [enviandoRespuesta, setEnviandoRespuesta] = useState(false)
  const [descargando, setDescargando] = useState<string | null>(null)
  const [ahora, setAhora] = useState(Date.now())

  useEffect(() => {
    const intervalo = window.setInterval(() => setAhora(Date.now()), 60_000)
    return () => window.clearInterval(intervalo)
  }, [])

  useEffect(() => {
    let cancelado = false

    const cargarCarpetas = async () => {
      if (!user || !clase || !isSupabaseConfigured) {
        setCarpetas([])
        return
      }

      setCargandoCarpetas(true)
      let consulta = supabase
        .from('class_content_folders')
        .select('*')
        .eq('class_grade', clase.grado)
        .eq('class_section', clase.seccion)
        .eq('term', trimestreAbierto)
        .order('created_at', { ascending: false })
      if (courseId) consulta = consulta.eq('course_id', courseId)
      const { data, error } = await consulta

      if (cancelado) return
      setCargandoCarpetas(false)
      if (error) {
        setEstado(error.code === 'PGRST205'
          ? t('class_content.folders_schema_missing')
          : t('class_content.load_folders_error', { error: error.message }))
        setCarpetas([])
        return
      }
      setCarpetas(((data || []) as CarpetaContenido[]).filter(carpeta => courseId || !carpeta.course_id))
    }

    void cargarCarpetas()
    return () => { cancelado = true }
  }, [user, clase, courseId, trimestreAbierto, t])

  useEffect(() => {
    let cancelado = false

    const cargarContenido = async () => {
      if (!user || !clase) return
      if (!isSupabaseConfigured) {
        setEstado(t('class_content.configure_content'))
        setCargando(false)
        return
      }

      setCargando(true)
      setEstado('')
      try {
        let consultaContenido = supabase
          .from('class_contents')
          .select('*')
          .eq('class_grade', clase.grado)
          .eq('class_section', clase.seccion)
          .eq('term', trimestreAbierto)
        consultaContenido = mostrarArchivadas && user.rol === 'teacher'
          ? consultaContenido.not('archived_at', 'is', null)
          : consultaContenido.is('archived_at', null)
        if (courseId) consultaContenido = consultaContenido.eq('course_id', courseId)
        consultaContenido = carpetaAbiertaId
          ? consultaContenido.eq('folder_id', carpetaAbiertaId)
          : consultaContenido.is('folder_id', null)
        const { data, error } = await consultaContenido.order('created_at', { ascending: false })

        if (cancelado) return
        if (error) {
          setEstado(error.code === 'PGRST205'
            ? t('class_content.content_schema_missing')
            : t('class_content.load_content_error', { error: mensajeErrorContenido(error, t) }))
          setContenido([])
        } else {
          setContenido(((data || []) as ContenidoClase[]).filter(item => courseId || !item.course_id))
        }
      } catch (error) {
        if (!cancelado) {
          setEstado(t('class_content.load_content_error', { error: mensajeError(error, t) }))
          setContenido([])
        }
      } finally {
        if (!cancelado) setCargando(false)
      }
    }

    void cargarContenido()
    return () => { cancelado = true }
  }, [user, clase, courseId, trimestreAbierto, carpetaAbiertaId, mostrarArchivadas, t])

  useEffect(() => {
    let cancelado = false

    const cargarArchivosCarpeta = async () => {
      if (!carpetaAbiertaId || !user || !isSupabaseConfigured) {
        setArchivosCarpeta([])
        setCargandoArchivosCarpeta(false)
        return
      }

      setCargandoArchivosCarpeta(true)
      const { data, error } = await supabase
        .from('class_content_files')
        .select('id,folder_id,name,storage_path,size_bytes,mime_type,created_at')
        .eq('folder_id', carpetaAbiertaId)
        .order('created_at', { ascending: false })

      if (cancelado) return
      setCargandoArchivosCarpeta(false)
      if (error) {
        setEstado(error.code === 'PGRST205'
          ? t('class_content.files_schema_missing')
          : t('class_content.load_files_error', { error: error.message }))
        setArchivosCarpeta([])
        return
      }
      setArchivosCarpeta((data || []) as ArchivoCarpeta[])
    }

    void cargarArchivosCarpeta()
    return () => { cancelado = true }
  }, [carpetaAbiertaId, user, t])

  useEffect(() => {
    let cancelado = false

    const cargarActividad = async () => {
      const ids = contenido.filter((item) => !item.is_private).map((item) => item.id)
      if (!user || !isSupabaseConfigured || ids.length === 0) {
        setActividadPorContenido({})
        setEstadoActividad('')
        setSeguimientoSinDatos(false)
        return
      }

      setEstadoActividad('')
      setSeguimientoSinDatos(false)
      try {
        const { data, error } = await supabase
          .from('class_content_activity')
          .select('content_id,student_id,read_at,response_text,response_path,response_name,responded_at')
          .in('content_id', ids)

        if (cancelado) return
        if (error) {
          setEstadoActividad(t('class_content.load_tracking_error', { error: mensajeErrorSeguimiento(error, t) }))
          setSeguimientoSinDatos(true)
          setActividadPorContenido({})
          return
        }

        const agrupada: Record<string, ActividadContenido[]> = {}
        for (const row of (data || []) as ActividadContenido[]) {
          agrupada[row.content_id] = [...(agrupada[row.content_id] || []), row]
        }
        setActividadPorContenido(agrupada)
      } catch (error) {
        if (!cancelado) {
          setEstadoActividad(t('class_content.load_tracking_error', { error: mensajeErrorSeguimiento(error, t) }))
          setSeguimientoSinDatos(true)
          setActividadPorContenido({})
        }
      }
    }

    void cargarActividad()
    return () => { cancelado = true }
  }, [user, contenido, t])

  useEffect(() => {
    let cancelado = false

    const cargarReflexiones = async () => {
      const ids = contenido.filter((item) => !item.is_private).map((item) => item.id)
      if (user?.rol !== 'student' || !isSupabaseConfigured || ids.length === 0) {
        setCargandoReflexiones(false)
        setReflexionesPorContenido({})
        setFormulariosReflexion({})
        setEstadoReflexion('')
        return
      }

      setCargandoReflexiones(true)
      setEstadoReflexion('')
      const { data, error } = await supabase
        .from('class_content_reflections')
        .select('content_id,student_id,comprehension,used_ai,ai_purposes,learning_takeaway,difficulty,reinforcement_topic,submitted_at')
        .eq('student_id', user.id)
        .in('content_id', ids)

      if (cancelado) return
      if (error) {
        setEstadoReflexion(error.code === 'PGRST202' || error.code === 'PGRST205'
          ? t('class_content.reflection_schema_missing')
          : t('class_content.load_reflections_error', { error: error.message }))
        setReflexionesPorContenido({})
        setFormulariosReflexion({})
        setCargandoReflexiones(false)
        return
      }

      const reflexiones = (data || []) as ReflexionAprendizaje[]
      const reflexionesPorId: Record<string, ReflexionAprendizaje> = {}
      const formulariosPorId: Record<string, FormularioReflexion> = {}
      for (const reflexion of reflexiones) {
        reflexionesPorId[reflexion.content_id] = reflexion
        formulariosPorId[reflexion.content_id] = {
          comprehension: reflexion.comprehension,
          used_ai: reflexion.used_ai ? 'yes' : 'no',
          ai_purposes: reflexion.ai_purposes || [],
          learning_takeaway: reflexion.learning_takeaway,
          difficulty: reflexion.difficulty,
          reinforcement_topic: reflexion.reinforcement_topic,
        }
      }
      setReflexionesPorContenido(reflexionesPorId)
      setFormulariosReflexion(formulariosPorId)
      setCargandoReflexiones(false)
    }

    void cargarReflexiones()
    return () => { cancelado = true }
  }, [user, contenido, t])

  useEffect(() => {
    let cancelado = false

    const cargarAlumnos = async () => {
      if (!user || user.rol !== 'teacher' || !clase) {
        setAlumnos([])
        return
      }
      if (!isSupabaseConfigured) {
        setEstadoAlumnos(t('class_content.configure_students'))
        return
      }

      setCargandoAlumnos(true)
      setEstadoAlumnos('')
      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('id,first_name,last_name')
          .eq('role', 'student')
          .eq('grade', clase.grado)
          .eq('section', clase.seccion)
          .order('last_name', { ascending: true })

        if (cancelado) return
        if (error) {
          setEstadoAlumnos(t('class_content.load_students_error', { error: error.message }))
          setAlumnos([])
        } else {
          setAlumnos((data || []) as AlumnoClase[])
        }
      } catch (error) {
        if (!cancelado) {
          setEstadoAlumnos(t('class_content.load_students_error', { error: mensajeError(error, t) }))
          setAlumnos([])
        }
      } finally {
        if (!cancelado) setCargandoAlumnos(false)
      }
    }

    void cargarAlumnos()
    return () => { cancelado = true }
  }, [user, clase, t])

  const seleccionarArchivos = (event: React.ChangeEvent<HTMLInputElement>) => {
    const elegidos = Array.from(event.target.files || [])
    const invalidos = elegidos.filter((archivo) => archivo.size > 10_000_000)
    if (invalidos.length > 0) {
      setEstado(t('class_content.file_size_error', { fileNames: invalidos.map((archivo) => archivo.name).join(', ') }))
    } else {
      setEstado('')
      setArchivos((prev) => [...prev, ...elegidos])
    }
    event.target.value = ''
  }

  const crearCarpeta = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!user || user.rol !== 'teacher' || !clase || !nombreCarpeta.trim() || creandoCarpeta) return

    setCreandoCarpeta(true)
    setEstado('')
    try {
      const { data, error } = await supabase
        .from('class_content_folders')
        .insert({
          teacher_id: user.id,
          ...(courseId ? { course_id: courseId } : {}),
          class_grade: clase.grado,
          class_section: clase.seccion,
          term: trimestreAbierto,
          name: nombreCarpeta.trim(),
        })
        .select('id,name,class_grade,class_section,term,created_at')
        .single()

      if (error) throw new Error(mensajeErrorCarpetas(error, t))
      const carpeta = data as CarpetaContenido
      setCarpetas((prev) => [carpeta, ...prev])
      setCarpetaAbiertaId(carpeta.id)
      setNombreCarpeta('')
      setModalCarpetaAbierto(false)
    } catch (error) {
      setEstado(t('class_content.create_folder_error', { error: mensajeError(error, t) }))
    } finally {
      setCreandoCarpeta(false)
    }
  }

  const subirArchivosCarpeta = async (archivosElegidos: File[]) => {
    if (!user || user.rol !== 'teacher' || !carpetaAbiertaId || archivosElegidos.length === 0) return
    const invalidos = archivosElegidos.filter((archivo) => archivo.size > 10_000_000)
    if (invalidos.length > 0) {
      setEstado(t('class_content.file_size_error', { fileNames: invalidos.map((archivo) => archivo.name).join(', ') }))
      return
    }

    setSubiendoArchivosCarpeta(true)
    setEstado('')
    try {
      for (const [indice, archivo] of archivosElegidos.entries()) {
        const nombreSeguro = archivo.name
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-zA-Z0-9._-]/g, '_')
        const ruta = `${user.id}/${carpetaAbiertaId}/${Date.now()}-${indice}-${nombreSeguro || 'archivo'}`
        const { error: errorSubida } = await supabase.storage
          .from('class-content')
          .upload(ruta, archivo)
        if (errorSubida) throw new Error(t('class_content.upload_file_error', {
          fileName: archivo.name,
          error: mensajeErrorArchivos(errorSubida, t),
        }))

        const { data, error } = await supabase
          .from('class_content_files')
          .insert({
            folder_id: carpetaAbiertaId,
            teacher_id: user.id,
            name: archivo.name,
            storage_path: ruta,
            size_bytes: archivo.size,
            mime_type: archivo.type,
          })
          .select('id,folder_id,name,storage_path,size_bytes,mime_type,created_at')
          .single()

        if (error) {
          const { error: errorLimpieza } = await supabase.storage.from('class-content').remove([ruta])
          throw new Error(t('class_content.register_file_error', {
            fileName: archivo.name,
            error: mensajeErrorArchivos(error, t),
            cleanup: errorLimpieza ? t('class_content.cleanup_failed', { error: errorLimpieza.message }) : '',
          }))
        }
        setArchivosCarpeta((prev) => [data as ArchivoCarpeta, ...prev])
      }
      setEstado(t('class_content.files_added'))
    } catch (error) {
      setEstado(t('class_content.add_files_error', { error: mensajeError(error, t) }))
    } finally {
      setSubiendoArchivosCarpeta(false)
    }
  }

  const seleccionarArchivoRespuesta = (event: React.ChangeEvent<HTMLInputElement>) => {
    const elegido = event.target.files?.[0] || null
    if (elegido && elegido.size > 10_000_000) {
      setEstado(t('class_content.response_file_size_error', { fileName: elegido.name }))
    } else {
      setEstado('')
      setArchivoRespuesta(elegido)
    }
    event.target.value = ''
  }

  const limpiarArchivosSubidos = async (rutas: string[]): Promise<string> => {
    if (rutas.length === 0) return ''
    try {
      const { error } = await supabase.storage.from('class-content').remove(rutas)
      return error?.message || ''
    } catch (error) {
      return mensajeError(error, t)
    }
  }

  const cambiarArchivo = async (item: ContenidoClase, archivar: boolean) => {
    if (!user || user.rol !== 'teacher' || item.teacher_id !== user.id || cambiandoArchivoId) return
    if (archivar && !window.confirm(t('class_content.archive_confirm', { title: textoPlano(item.title) }))) return
    setCambiandoArchivoId(item.id)
    setEstado('')
    try {
      const { data, error } = await supabase.rpc('set_class_content_archived', {
        p_content_id: item.id,
        p_archived: archivar,
      })
      if (error) throw new Error(error.message)
      if (data !== true) throw new Error(t('class_content.unexpected_error'))
      setContenido((actual) => actual.filter((contenido) => contenido.id !== item.id))
      setEstado(t(archivar ? 'class_content.archived_success' : 'class_content.restored_success'))
      actualizarCalendario()
    } catch (error) {
      setEstado(t('class_content.archive_error', { error: mensajeError(error, t) }))
    } finally {
      setCambiandoArchivoId(null)
    }
  }

  const publicar = async () => {
    if (!user || user.rol !== 'teacher' || !isSupabaseConfigured || !textoPlano(titulo).trim() || publicando) return
    if (!esPrivado && !fechaLimite) {
      setEstado(t('class_content.due_date_required'))
      return
    }

    const fechaLimiteISO = fechaLimite ? new Date(fechaLimite).toISOString() : null

    setPublicando(true)
    setEstado('')
    if (contenidoEditandoId) {
      try {
        const { data, error } = await supabase
          .from('class_contents')
          .update({
            title: titulo.trim(),
            instructions: instrucciones.trim(),
            is_private: esPrivado,
            due_at: fechaLimiteISO,
            ...workspaceAi,
          })
          .eq('id', contenidoEditandoId)
          .eq('teacher_id', user.id)
          .select('*')
          .single()

        if (error) {
          setEstado(t('class_content.update_supabase_error', { error: mensajeErrorContenido(error, t) }))
          return
        }

        setContenido((prev) => prev.map((item) => item.id === contenidoEditandoId ? data as ContenidoClase : item))
        setModalAbierto(false)
        setContenidoEditandoId(null)
        setTitulo('')
        setInstrucciones('')
        setFechaLimite('')
        setEsPrivado(false)
        setEstado(t('class_content.content_updated'))
      } catch (error) {
        setEstado(t('class_content.update_content_error', { error: mensajeError(error, t) }))
      } finally {
        setPublicando(false)
      }
      return
    }

    const rutasSubidas: string[] = []
    const adjuntos: AdjuntoClase[] = []

    try {
      const idContenido = crypto.randomUUID()
      const archivosParaPublicar = [...archivos]
      if (convertirWordWorkspace && archivos.some((archivo) => /\.docx$/i.test(archivo.name))) {
        const documentos = archivos.filter((archivo) => /\.docx$/i.test(archivo.name))
        const { data: sesion, error: errorSesion } = await supabase.auth.getSession()
        if (errorSesion || !sesion.session?.access_token) throw new Error(t('workspace.converter_session_error'))
        for (const documento of documentos) {
          let respuesta: Response
          try {
            respuesta = await fetch('http://127.0.0.1:4311/convert', {
              method: 'POST',
              headers: { Authorization: `Bearer ${sesion.session.access_token}`, 'Content-Type': 'application/octet-stream' },
              body: documento,
              signal: AbortSignal.timeout(90_000),
            })
          } catch {
            throw new Error(t('workspace.converter_unavailable'))
          }
          if (!respuesta.ok) {
            const resultado = respuesta.headers.get('content-type')?.includes('application/json')
              ? await respuesta.json() as { error?: string }
              : null
            throw new Error(t('workspace.converter_error', { name: documento.name, error: resultado?.error || respuesta.status }))
          }
          const pdf = await respuesta.blob()
          archivosParaPublicar.push(new File([pdf], `${documento.name.replace(/\.docx$/i, '')}.workspace.pdf`, { type: 'application/pdf' }))
        }
      }
      for (const [indice, archivo] of archivosParaPublicar.entries()) {
        const nombreSeguro = archivo.name
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-zA-Z0-9._-]/g, '_')
        const ruta = `${user.id}/${idContenido}/${Date.now()}-${indice}-${nombreSeguro || 'adjunto'}`
        const { error } = await supabase.storage.from('class-content').upload(ruta, archivo)
        if (error) {
          const errorLimpieza = await limpiarArchivosSubidos(rutasSubidas)
          setEstado(t('class_content.upload_file_error', {
            fileName: archivo.name,
            error: `${mensajeErrorArchivos(error, t)}${errorLimpieza ? t('class_content.cleanup_files_failed', { error: errorLimpieza }) : ''}`,
          }))
          return
        }

        rutasSubidas.push(ruta)
        adjuntos.push({
          nombre: archivo.name,
          ruta,
          tamaño: archivo.size,
          tipo: archivo.type,
        })
      }

      const { data, error } = await supabase
        .from('class_contents')
        .insert({
          id: idContenido,
          teacher_id: user.id,
          ...(courseId ? { course_id: courseId } : {}),
          class_grade: clase.grado,
          class_section: clase.seccion,
          term: trimestreAbierto,
          title: titulo.trim(),
          instructions: instrucciones.trim(),
          is_private: esPrivado,
          attachments: adjuntos,
          due_at: fechaLimiteISO,
          folder_id: carpetaAbiertaId,
          ...workspaceAi,
        })
        .select('*')
        .single()

      if (error) {
        const errorLimpieza = await limpiarArchivosSubidos(rutasSubidas)
        setEstado(t('class_content.save_supabase_error', {
          error: mensajeErrorContenido(error, t),
          cleanup: errorLimpieza ? t('class_content.cleanup_files_failed', { error: errorLimpieza }) : '',
        }))
        return
      }

      setContenido((prev) => [data as ContenidoClase, ...prev])
      setTitulo('')
      setInstrucciones('')
      setFechaLimite('')
      setArchivos([])
      setConvertirWordWorkspace(false)
      setEsPrivado(false)
      setModalAbierto(false)
      setEstado(t(esPrivado ? 'class_content.draft_saved' : 'class_content.content_published'))
    } catch (error) {
      const errorLimpieza = await limpiarArchivosSubidos(rutasSubidas)
      setEstado(t('class_content.publish_content_error', {
        error: mensajeError(error, t),
        cleanup: errorLimpieza ? t('class_content.cleanup_files_failed', { error: errorLimpieza }) : '',
      }))
    } finally {
      setPublicando(false)
    }
  }

  const abrirNuevoContenido = () => {
    setWorkspaceAi(defaultWorkspaceAi)
    setContenidoEditandoId(null)
    setTitulo('')
    setInstrucciones('')
    setFechaLimite('')
    setArchivos([])
    setConvertirWordWorkspace(false)
    setEsPrivado(false)
    setEstado('')
    setModalAbierto(true)
  }

  const abrirEdicion = (item: ContenidoClase) => {
    setWorkspaceAi({
      workspace_ai_mode: item.workspace_ai_mode ?? defaultWorkspaceAi.workspace_ai_mode,
      workspace_ai_limit: item.workspace_ai_limit ?? null,
      workspace_ai_context: item.workspace_ai_context ?? '',
    })
    setContenidoEditandoId(item.id)
    setTitulo(item.title)
    setInstrucciones(item.instructions)
    setFechaLimite(fechaParaEntradaLocal(item.due_at))
    setArchivos([])
    setConvertirWordWorkspace(false)
    setEsPrivado(item.is_private)
    setEstado('')
    setModalAbierto(true)
  }

  const cerrarModal = () => {
    if (publicando) return
    setModalAbierto(false)
    setContenidoEditandoId(null)
    setTitulo('')
    setInstrucciones('')
    setFechaLimite('')
    setArchivos([])
    setConvertirWordWorkspace(false)
    setEsPrivado(false)
    setEstado('')
  }

  const descargarArchivo = async (bucket: string, ruta: string, nombre: string) => {
    setDescargando(ruta)
    setEstado('')
    try {
      const { data, error } = await supabase.storage
        .from(bucket)
        .createSignedUrl(ruta, 60)
      if (error) throw new Error(error.message)

      const response = await fetch(data.signedUrl)
      if (!response.ok) throw new Error(t('class_content.download_error', { status: response.status }))

      const url = URL.createObjectURL(await response.blob())
      const enlace = document.createElement('a')
      enlace.href = url
      enlace.download = nombre
      enlace.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (error) {
      setEstado(t('class_content.download_named_error', { fileName: nombre, error: mensajeError(error, t) }))
    } finally {
      setDescargando(null)
    }
  }

  const descargarAdjunto = (adjunto: AdjuntoClase) =>
    descargarArchivo('class-content', adjunto.ruta, adjunto.nombre)

  const descargarRespuesta = (actividad: ActividadContenido) => {
    if (!actividad.response_path || !actividad.response_name) return
    return descargarArchivo('class-submissions', actividad.response_path, actividad.response_name)
  }

  const actualizarFormularioReflexion = (
    contentId: string,
    cambios: Partial<FormularioReflexion>,
  ) => {
    setEstadoReflexion('')
    setFormulariosReflexion((actuales) => ({
      ...actuales,
      [contentId]: {
        ...(actuales[contentId] || formularioReflexionVacio()),
        ...cambios,
      },
    }))
  }

  const abrirTarea = async (item: ContenidoClase) => {
    if (contenidoAbiertoId === item.id) {
      setContenidoAbiertoId(null)
      return
    }

    setContenidoAbiertoId(item.id)
    setRespuestaTexto(actividadPorContenido[item.id]?.find((registro) => registro.student_id === user?.id)?.response_text || '')
    setArchivoRespuesta(null)
    if (user?.rol !== 'student') return

    const existente = actividadPorContenido[item.id]?.find((registro) => registro.student_id === user.id)
    const fechaLectura = existente?.read_at || new Date().toISOString()
    const { error } = await supabase
      .from('class_content_activity')
      .upsert(
        { content_id: item.id, student_id: user.id, read_at: fechaLectura },
        { onConflict: 'content_id,student_id', ignoreDuplicates: true },
      )

    if (error) {
      setEstadoActividad(t('class_content.record_read_error', { error: error.message }))
      return
    }

    setActividadPorContenido((prev) => {
      const actual = prev[item.id] || []
      if (actual.some((registro) => registro.student_id === user.id)) return prev
      return {
        ...prev,
        [item.id]: [...actual, {
          content_id: item.id,
          student_id: user.id,
          read_at: fechaLectura,
          response_text: null,
          response_path: null,
          response_name: null,
          responded_at: null,
        }],
      }
    })
  }

  const enviarRespuesta = async (item: ContenidoClase) => {
    if (!user || user.rol !== 'student' || enviandoRespuesta) return
    const texto = respuestaTexto.trim()
    if (!texto && !archivoRespuesta) {
      setEstadoActividad(t('class_content.write_or_attach_response'))
      return
    }

    setEnviandoRespuesta(true)
    setEstadoActividad('')
    const existente = actividadPorContenido[item.id]?.find((registro) => registro.student_id === user.id)
    let rutaSubida = ''
    try {
      if (archivoRespuesta) {
        const nombreSeguro = archivoRespuesta.name
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-zA-Z0-9._-]/g, '_')
        rutaSubida = `${user.id}/${item.id}/${crypto.randomUUID()}-${nombreSeguro || 'respuesta'}`
        const { error: errorSubida } = await supabase.storage
          .from('class-submissions')
          .upload(rutaSubida, archivoRespuesta)
        if (errorSubida) throw new Error(t('class_content.upload_file_error', {
          fileName: archivoRespuesta.name,
          error: mensajeErrorArchivos(errorSubida, t),
        }))
      }

      const nuevaActividad = {
        content_id: item.id,
        student_id: user.id,
        read_at: existente?.read_at || new Date().toISOString(),
        response_text: texto || null,
        response_path: rutaSubida || existente?.response_path || null,
        response_name: archivoRespuesta?.name || existente?.response_name || null,
        responded_at: new Date().toISOString(),
      }
      const { data, error } = await supabase
        .from('class_content_activity')
        .upsert(nuevaActividad, { onConflict: 'content_id,student_id' })
        .select('content_id,student_id,read_at,response_text,response_path,response_name,responded_at')
        .single()

      if (error) throw new Error(error.message)

      setActividadPorContenido((prev) => ({
        ...prev,
        [item.id]: [
          ...(prev[item.id] || []).filter((registro) => registro.student_id !== user.id),
          data as ActividadContenido,
        ],
      }))
      setRespuestaTexto('')
      setArchivoRespuesta(null)
      setEstadoActividad(t('class_content.response_submitted'))

      if (rutaSubida && existente?.response_path) {
        const { error: errorLimpieza } = await supabase.storage
          .from('class-submissions')
          .remove([existente.response_path])
        if (errorLimpieza) {
          setEstadoActividad(t('class_content.cleanup_previous_file_failed', { error: errorLimpieza.message }))
        }
      }
    } catch (error) {
      if (rutaSubida) {
        const { error: errorLimpieza } = await supabase.storage.from('class-submissions').remove([rutaSubida])
        const detalleLimpieza = errorLimpieza
          ? t('class_content.cleanup_uploaded_files_failed', { error: errorLimpieza.message })
          : ''
        setEstadoActividad(t('class_content.submit_error', {
          error: mensajeError(error, t),
          cleanup: detalleLimpieza,
        }))
      } else {
        setEstadoActividad(t('class_content.submit_error', { error: mensajeError(error, t), cleanup: '' }))
      }
    } finally {
      setEnviandoRespuesta(false)
    }
  }

  const guardarReflexion = useCallback(async (item: ContenidoClase) => {
    if (!user || user.rol !== 'student' || guardandoReflexionId) return
    if (!isSupabaseConfigured) {
      setEstadoReflexion(t('class_content.configure_content'))
      return
    }

    const formulario = formulariosReflexion[item.id] || formularioReflexionVacio()
    if (!formularioReflexionCompleto(formulario)) {
      setEstadoReflexion(t('class_content.reflection_required'))
      return
    }

    setGuardandoReflexionId(item.id)
    setEstadoReflexion('')
    try {
      const { data, error } = await supabase
        .from('class_content_reflections')
        .upsert({
          content_id: item.id,
          student_id: user.id,
          comprehension: formulario.comprehension,
          used_ai: formulario.used_ai === 'yes',
          ai_purposes: formulario.used_ai === 'yes' ? formulario.ai_purposes : [],
          learning_takeaway: formulario.learning_takeaway.trim(),
          difficulty: formulario.difficulty,
          reinforcement_topic: formulario.reinforcement_topic,
          submitted_at: new Date().toISOString(),
        }, { onConflict: 'content_id,student_id' })
        .select('content_id,student_id,comprehension,used_ai,ai_purposes,learning_takeaway,difficulty,reinforcement_topic,submitted_at')
        .single()

      if (error) {
        setEstadoReflexion(error.code === 'PGRST202' || error.code === 'PGRST205'
          ? t('class_content.reflection_schema_missing')
          : t('class_content.save_reflection_error', { error: error.message }))
        return
      }

      const reflexion = data as ReflexionAprendizaje
      setReflexionesPorContenido((actuales) => ({
        ...actuales,
        [item.id]: reflexion,
      }))
      setEncuestasAbiertas((actuales) => ({ ...actuales, [item.id]: false }))
      setEstadoReflexion(t('class_content.reflection_saved'))
    } catch (error) {
      setEstadoReflexion(t('class_content.save_reflection_error', {
        error: mensajeError(error, t),
      }))
    } finally {
      setGuardandoReflexionId(null)
    }
  }, [formulariosReflexion, guardandoReflexionId, t, user])

  useEffect(() => {
    if (
      user?.rol !== 'student'
      || !isSupabaseConfigured
      || cargandoReflexiones
      || guardandoReflexionId
      || estadoReflexion
    ) return

    const temporizador = window.setTimeout(() => {
      for (const item of contenido) {
        const entregada = actividadPorContenido[item.id]?.some(
          (actividad) => actividad.student_id === user.id && actividad.responded_at,
        )
        const formulario = formulariosReflexion[item.id]
        if (!entregada || !formulario || !formularioReflexionCompleto(formulario)) continue

        const guardada = reflexionesPorContenido[item.id]
        const propositosCoinciden = guardada
          && guardada.ai_purposes.length === formulario.ai_purposes.length
          && guardada.ai_purposes.every((proposito) => formulario.ai_purposes.includes(proposito))
        const sinCambios = guardada
          && guardada.comprehension === formulario.comprehension
          && guardada.used_ai === (formulario.used_ai === 'yes')
          && propositosCoinciden
          && guardada.learning_takeaway === formulario.learning_takeaway.trim()
          && guardada.difficulty === formulario.difficulty
          && guardada.reinforcement_topic === formulario.reinforcement_topic

        if (!sinCambios) {
          void guardarReflexion(item)
          break
        }
      }
    }, 750)

    return () => window.clearTimeout(temporizador)
  }, [
    actividadPorContenido,
    cargandoReflexiones,
    contenido,
    estadoReflexion,
    formulariosReflexion,
    guardarReflexion,
    guardandoReflexionId,
    reflexionesPorContenido,
    user,
  ])

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      <button
        type="button"
        onClick={() => navigate('/clases')}
        className="flex items-center gap-2 font-medium text-gray-500 transition hover:text-eduai-primary dark:text-gray-300"
      >
        <ArrowLeft className="h-5 w-5" /> {t('class_content.back_to_classes')}
      </button>

      <header className="overflow-hidden rounded-2xl bg-gradient-to-r from-eduai-deep via-eduai-primary to-eduai-lavender p-7 text-white shadow-lg">
        <div className="flex items-center gap-4">
          <div className="rounded-2xl bg-white/15 p-3"><BookOpen className="h-8 w-8" /></div>
          <div>
            <h1 className="text-3xl font-bold">{clase.materia}</h1>
            <p className="mt-1 text-white/80">{clase.etiqueta} · {clase.seccion}</p>
          </div>
        </div>
      </header>

      <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
        <div className="flex flex-wrap gap-2">
          {TRIMESTRES.map((trimestre) => (
            <button
              key={trimestre.id}
              type="button"
              onClick={() => {
                setTrimestreAbierto(trimestre.id)
                setCarpetaAbiertaId(null)
              }}
              className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
                trimestreAbierto === trimestre.id
                  ? 'bg-eduai-primary text-white shadow'
                  : 'bg-gray-50 text-gray-600 hover:bg-gray-100 dark:bg-eduai-deep/30 dark:text-gray-200'
              }`}
            >
              {t(trimestre.key)}
            </button>
          ))}
        </div>
      </section>

      {estado && (
        <p role="status" className={`rounded-xl px-4 py-3 text-sm ${
          [
            t('class_content.files_added'),
            t('class_content.content_updated'),
            t('class_content.draft_saved'),
            t('class_content.content_published'),
            t('class_content.archived_success'),
            t('class_content.restored_success'),
          ].some((mensaje) => estado.startsWith(mensaje))
            ? 'bg-green-50 text-green-700 dark:bg-green-900/20 dark:text-green-300'
            : 'bg-amber-50 text-amber-800 dark:bg-amber-900/20 dark:text-amber-200'
        }`}>
          {estado}
        </p>
      )}

      {user?.rol === 'teacher' && (
        <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-eduai-deep dark:text-white">{t('class_content.enrolled_students')}</h2>
              <p className="text-sm text-gray-500 dark:text-gray-400">
                {t('class_content.real_students_caption')}
              </p>
            </div>
            <span className="inline-flex items-center gap-2 rounded-full bg-blue-50 px-3 py-1 text-sm font-semibold text-blue-700 dark:bg-blue-900/20 dark:text-blue-200">
              <Users className="h-4 w-4" /> {alumnos.length}
            </span>
          </div>
          {estadoAlumnos && <p role="status" className="mt-3 text-sm text-amber-700 dark:text-amber-300">{estadoAlumnos}</p>}
          {cargandoAlumnos ? (
            <p className="mt-4 text-sm text-gray-500">{t('class_content.loading_students')}</p>
          ) : alumnos.length > 0 ? (
            <ul className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {alumnos.map((alumno) => (
                <li key={alumno.id} className="rounded-xl bg-gray-50 px-4 py-3 text-sm font-medium text-gray-700 dark:bg-eduai-deep/30 dark:text-gray-200">
                  {`${alumno.first_name} ${alumno.last_name}`.trim()}
                </li>
              ))}
            </ul>
          ) : !estadoAlumnos ? (
            <p className="mt-4 text-sm text-gray-500">{t('class_content.no_students')}</p>
          ) : null}
        </section>
      )}

      <section className="space-y-4">
        {estadoActividad && (
          <p role="status" className={`rounded-xl px-4 py-3 text-sm ${
            estadoActividad.startsWith(t('class_content.response_submitted'))
              ? 'bg-green-50 text-green-700 dark:bg-green-900/20 dark:text-green-300'
              : 'bg-amber-50 text-amber-800 dark:bg-amber-900/20 dark:text-amber-200'
          }`}>
            {estadoActividad}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            {carpetaAbiertaId && (
              <button
                type="button"
                onClick={() => setCarpetaAbiertaId(null)}
                className="mb-2 inline-flex items-center gap-1 text-sm font-semibold text-eduai-primary hover:underline"
              >
                <ArrowLeft className="h-4 w-4" /> {t('class_content.back_to_folders')}
              </button>
            )}
            <h2 className="text-xl font-bold text-eduai-deep dark:text-white">
              {carpetaAbiertaId
                ? carpetas.find((carpeta) => carpeta.id === carpetaAbiertaId)?.name || t('class_content.folder')
                : t('class_content.class_content_title')}
            </h2>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {t(TRIMESTRES[trimestreAbierto - 1].key)}
              {carpetaAbiertaId ? t('class_content.folder_contents_caption') : ''}
            </p>
          </div>
          {user?.rol === 'teacher' && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-pressed={mostrarArchivadas}
                onClick={() => { setContenido([]); setCargando(true); setMostrarArchivadas((actual) => !actual) }}
                className="inline-flex items-center gap-2 rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-eduai-deep/30"
              >
                <Archive className="h-4 w-4" /> {t(mostrarArchivadas ? 'class_content.show_active' : 'class_content.show_archived')}
              </button>
              {!carpetaAbiertaId && (
                <button
                  type="button"
                  onClick={() => {
                    setNombreCarpeta('')
                    setModalCarpetaAbierto(true)
                  }}
                  className="inline-flex items-center gap-2 rounded-xl border border-eduai-primary/30 bg-white px-4 py-2.5 text-sm font-semibold text-eduai-primary shadow-sm transition hover:bg-blue-50 dark:border-gray-600 dark:bg-eduai-surface dark:hover:bg-eduai-deep/30"
                >
                  <FolderPlus className="h-4 w-4" /> {t('class_content.create_folder')}
                </button>
              )}
              {carpetaAbiertaId && (
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 shadow-sm transition hover:border-eduai-primary hover:text-eduai-primary dark:border-gray-600 dark:bg-eduai-surface dark:text-gray-200">
                  {subiendoArchivosCarpeta
                    ? <LoaderCircle className="h-4 w-4 animate-spin" />
                    : <Upload className="h-4 w-4" />}
                  {subiendoArchivosCarpeta ? t('class_content.uploading') : t('class_content.add_files')}
                  <input
                    type="file"
                    multiple
                    disabled={subiendoArchivosCarpeta}
                    onChange={(event) => {
                      const seleccionados = Array.from(event.target.files || [])
                      event.target.value = ''
                      void subirArchivosCarpeta(seleccionados)
                    }}
                    className="sr-only"
                  />
                </label>
              )}
              <button
                type="button"
                onClick={abrirNuevoContenido}
                className="inline-flex items-center gap-2 rounded-xl bg-eduai-primary px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:opacity-90"
              >
                <Plus className="h-4 w-4" /> {t('class_content.add_content')}
              </button>
            </div>
          )}
        </div>

        {!carpetaAbiertaId && (
          <div className="space-y-3">
            {cargandoCarpetas ? (
              <p className="text-sm text-gray-500">{t('class_content.loading_folders')}</p>
            ) : carpetas.length > 0 ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {carpetas.map((carpeta) => (
                  <button
                    key={carpeta.id}
                    type="button"
                    onClick={() => setCarpetaAbiertaId(carpeta.id)}
                    className="group flex items-center gap-4 rounded-2xl border border-blue-100 bg-gradient-to-br from-blue-50 to-white p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-eduai-primary/50 hover:shadow-md dark:border-gray-700 dark:from-eduai-deep/40 dark:to-eduai-surface"
                  >
                    <span className="rounded-xl bg-blue-100 p-3 text-eduai-primary transition group-hover:scale-105 dark:bg-blue-900/30">
                      <Folder className="h-6 w-6" />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate font-bold text-gray-800 dark:text-white">{carpeta.name}</span>
                      <span className="mt-1 block text-xs text-gray-500 dark:text-gray-400">{t('class_content.open_folder')}</span>
                    </span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        )}

        {carpetaAbiertaId && (
          <div className="rounded-2xl border border-dashed border-blue-200 bg-blue-50/60 p-4 dark:border-gray-700 dark:bg-eduai-deep/20">
            <h3 className="flex items-center gap-2 text-sm font-bold text-eduai-deep dark:text-white">
              <Folder className="h-4 w-4 text-eduai-primary" /> {t('class_content.folder_files')}
            </h3>
            {cargandoArchivosCarpeta ? (
              <p className="mt-3 text-sm text-gray-500">{t('class_content.loading_files')}</p>
            ) : archivosCarpeta.length > 0 ? (
              <ul className="mt-3 space-y-2">
                {archivosCarpeta.map((archivo) => (
                  <li key={archivo.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white px-3 py-2 dark:bg-eduai-surface">
                    <span className="flex min-w-0 items-center gap-2 text-sm text-gray-700 dark:text-gray-200">
                      <FileText className="h-4 w-4 flex-shrink-0 text-eduai-primary" />
                      <span className="truncate">{archivo.name}</span>
                      <span className="text-xs text-gray-400">{(archivo.size_bytes / (1024 * 1024)).toFixed(2)} MB</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => void descargarArchivo('class-content', archivo.storage_path, archivo.name)}
                      disabled={descargando === archivo.storage_path}
                      className="inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold text-eduai-primary hover:bg-blue-50 disabled:opacity-60 dark:hover:bg-blue-900/20"
                    >
                      {descargando === archivo.storage_path
                        ? <LoaderCircle className="h-4 w-4 animate-spin" />
                        : <Download className="h-4 w-4" />}
                      {t('class_content.download')}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-gray-500 dark:text-gray-400">{t('class_content.no_files')}</p>
            )}
          </div>
        )}

        {cargando ? (
          <div className="flex items-center justify-center gap-2 rounded-2xl bg-white p-10 text-sm text-gray-500 dark:bg-eduai-surface">
            <LoaderCircle className="h-4 w-4 animate-spin" /> {t('class_content.loading_content')}
          </div>
        ) : contenido.length > 0 ? (
          <div className="space-y-3">
            {contenido.map((item) => (
              <article key={item.id} className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div role="heading" aria-level={3} className="text-lg font-bold text-gray-800 dark:text-white">
                      {renderizarContenido(item.title, true)}
                    </div>
                    <p className="mt-1 flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
                      <Calendar className="h-3.5 w-3.5" />
                      {new Date(item.created_at).toLocaleDateString(i18n.resolvedLanguage)}
                      {item.due_at && <span>· {t('class_content.due')} {new Date(item.due_at).toLocaleString(i18n.resolvedLanguage)}</span>}
                      {item.archived_at ? <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-gray-700 dark:bg-gray-700 dark:text-gray-200"><Archive className="h-3 w-3" /> {t('class_content.archived')}</span>
                        : item.is_private && <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-amber-700 dark:bg-amber-900/20 dark:text-amber-200"><Lock className="h-3 w-3" /> {t('class_content.private_draft')}</span>}
                      {!item.is_private && user?.rol === 'teacher' && <span className="inline-flex items-center gap-1 rounded-full bg-green-50 px-2 py-0.5 text-green-700 dark:bg-green-900/20 dark:text-green-200"><Globe className="h-3 w-3" /> {t('class_content.published')}</span>}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {user?.rol === 'student' && !item.is_private && (
                      <button
                        type="button"
                        onClick={() => navigate(`/workspace/${item.id}`)}
                        className="inline-flex items-center gap-2 rounded-lg bg-blue-50 px-3 py-2 text-sm font-semibold text-eduai-primary hover:bg-blue-100 dark:bg-blue-900/20 dark:hover:bg-blue-900/40"
                      >
                        <Pencil className="h-4 w-4" /> {t('workspace.open')}
                      </button>
                    )}
                    {user?.rol === 'student' && !item.is_private && (
                      <button
                        type="button"
                        aria-expanded={contenidoAbiertoId === item.id}
                        onClick={() => void abrirTarea(item)}
                        className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-eduai-primary hover:bg-blue-50 dark:hover:bg-blue-900/20"
                      >
                        <BookOpen className="h-4 w-4" />
                        {contenidoAbiertoId === item.id ? t('class_content.close_task') : t('class_content.open_task')}
                      </button>
                    )}
                    {user?.rol === 'teacher' && (
                      <button
                        type="button"
                        aria-expanded={Boolean(detallesAbiertos[item.id])}
                        onClick={() => setDetallesAbiertos((actual) => ({ ...actual, [item.id]: !actual[item.id] }))}
                        className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-eduai-primary hover:bg-blue-50 dark:hover:bg-blue-900/20"
                      >
                        <ChevronDown className={`h-4 w-4 transition ${detallesAbiertos[item.id] ? 'rotate-180' : ''}`} />
                        {t(detallesAbiertos[item.id] ? 'class_content.hide_details' : 'class_content.show_details')}
                      </button>
                    )}
                    {user?.rol === 'teacher' && !item.archived_at && (
                      <button
                        type="button"
                        onClick={() => abrirEdicion(item)}
                        className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-eduai-primary hover:bg-blue-50 dark:hover:bg-blue-900/20"
                      >
                        <Pencil className="h-4 w-4" /> {t('class_content.edit')}
                      </button>
                    )}
                    {user?.rol === 'teacher' && item.teacher_id === user.id && (
                      <button
                        type="button"
                        disabled={cambiandoArchivoId !== null}
                        onClick={() => void cambiarArchivo(item, !item.archived_at)}
                        className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:text-rose-300 dark:hover:bg-rose-900/20"
                      >
                        {cambiandoArchivoId === item.id ? <LoaderCircle className="h-4 w-4 animate-spin" /> : item.archived_at ? <RotateCcw className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
                        {t(item.archived_at ? 'class_content.restore_activity' : 'class_content.archive_activity')}
                      </button>
                    )}
                  </div>
                </div>

                {((user?.rol === 'teacher' && detallesAbiertos[item.id]) || contenidoAbiertoId === item.id) && (
                  <>
                    {item.instructions && (
                      <div className="mt-4 text-sm leading-relaxed text-gray-600 dark:text-gray-300">
                        {renderizarContenido(item.instructions)}
                      </div>
                    )}
                    {item.attachments.length > 0 && (
                      <ul className="mt-4 space-y-2">
                        {item.attachments.map((adjunto) => (
                          <li key={adjunto.ruta} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-gray-50 px-3 py-2 dark:bg-eduai-deep/30">
                            <span className="flex min-w-0 items-center gap-2 text-sm text-gray-700 dark:text-gray-200">
                              <FileText className="h-4 w-4 flex-shrink-0 text-eduai-primary" />
                              <span className="truncate">{adjunto.nombre}</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => void descargarAdjunto(adjunto)}
                              disabled={descargando === adjunto.ruta}
                              className="inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold text-eduai-primary hover:bg-blue-50 disabled:opacity-60 dark:hover:bg-blue-900/20"
                            >
                              {descargando === adjunto.ruta ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                              Descargar
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}

                    {user?.rol === 'student' && !item.is_private && (
                      <div className="mt-5 space-y-4 rounded-xl bg-gray-50 p-4 dark:bg-eduai-deep/30">
                        {(() => {
                          const miActividad = actividadPorContenido[item.id]?.find((registro) => registro.student_id === user.id)
                          const estadoEntrega = seguimientoSinDatos
                            ? { texto: 'class_content.tracking_unavailable', clases: 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200' }
                            : obtenerEstadoEntrega(miActividad, item.due_at, ahora)
                          return (
                            <>
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className={`rounded-full px-3 py-1 text-xs font-bold ${estadoEntrega.clases}`}>
                                  {t(estadoEntrega.texto)}
                                </span>
                                {miActividad?.responded_at && (
                                  <span className="text-xs text-gray-500 dark:text-gray-400">
                                    {t('class_content.submitted')} {new Date(miActividad.responded_at).toLocaleString(i18n.resolvedLanguage)}
                                  </span>
                                )}
                              </div>
                              {miActividad?.response_path && miActividad.response_name && (
                                <button
                                  type="button"
                                  onClick={() => void descargarRespuesta(miActividad)}
                                  disabled={descargando === miActividad.response_path}
                                  className="inline-flex items-center gap-2 text-sm font-semibold text-eduai-primary hover:underline disabled:opacity-60"
                                >
                                  <Download className="h-4 w-4" /> {t('class_content.view_submitted_file')} {miActividad.response_name}
                                </button>
                              )}
                              <label className="block text-sm font-semibold text-gray-700 dark:text-gray-200">
                                {t('class_content.your_response')}
                                <textarea
                                  value={respuestaTexto}
                                  onChange={(event) => setRespuestaTexto(event.target.value)}
                                  rows={4}
                                  placeholder={t('class_content.response_placeholder')}
                                  className="mt-2 w-full resize-y rounded-xl border border-gray-200 bg-white px-4 py-3 outline-none focus:border-eduai-primary focus:ring-2 focus:ring-eduai-primary/20 dark:border-gray-600 dark:bg-eduai-surface dark:text-white"
                                />
                              </label>
                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-gray-600 dark:text-gray-200">
                                  <Upload className="h-4 w-4" />
                                  {archivoRespuesta ? archivoRespuesta.name : t('class_content.attach_response_file')}
                                  <input type="file" onChange={seleccionarArchivoRespuesta} className="sr-only" />
                                </label>
                                <button
                                  type="button"
                                  onClick={() => void enviarRespuesta(item)}
                                  disabled={enviandoRespuesta || (!respuestaTexto.trim() && !archivoRespuesta)}
                                  className="inline-flex items-center gap-2 rounded-xl bg-eduai-primary px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  {enviandoRespuesta ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                                  {enviandoRespuesta ? t('class_content.submitting') : t('class_content.submit_response')}
                                </button>
                              </div>
                              {miActividad?.responded_at && (() => {
                                const formulario = formulariosReflexion[item.id] || formularioReflexionVacio()
                                const reflexionGuardada = reflexionesPorContenido[item.id]
                                const encuestaAbierta = !reflexionGuardada || encuestasAbiertas[item.id] === true
                                const opcionesComprension = [
                                  ['very_well', 'reflection_very_well'],
                                  ['most', 'reflection_most'],
                                  ['some_doubts', 'reflection_some_doubts'],
                                  ['reexplain', 'reflection_reexplain'],
                                ] as const
                                const opcionesProposito = [
                                  ['understand', 'reflection_ai_understand'],
                                  ['research', 'reflection_ai_research'],
                                  ['organize', 'reflection_ai_organize'],
                                  ['correct', 'reflection_ai_correct'],
                                  ['generate', 'reflection_ai_generate'],
                                ] as const
                                const opcionesDificultad = [
                                  ['easy', 'reflection_easy'],
                                  ['intermediate', 'reflection_intermediate'],
                                  ['difficult', 'reflection_difficult'],
                                ] as const
                                const opcionesRefuerzo = [
                                  ['none', 'reflection_reinforce_none'],
                                  ['understand', 'reflection_reinforce_understand'],
                                  ['practice', 'reflection_reinforce_practice'],
                                  ['teacher_explanation', 'reflection_reinforce_teacher'],
                                ] as const

                                return (
                                  <section className="rounded-2xl border border-blue-100 bg-white p-4 shadow-sm dark:border-blue-900 dark:bg-eduai-surface sm:p-6">
                                    <div className="mb-5">
                                      <h3 className="text-lg font-bold text-eduai-deep dark:text-white">{t('class_content.reflection_title')}</h3>
                                      <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{t('class_content.reflection_description')}</p>
                                    </div>
                                    {reflexionGuardada && !encuestaAbierta ? (
                                      <div className="flex flex-wrap items-center justify-between gap-3">
                                        <p role="status" className="text-sm font-medium text-green-700 dark:text-green-300">
                                          {estadoReflexion || t('class_content.reflection_saved_at', {
                                            date: new Date(reflexionGuardada.submitted_at).toLocaleString(i18n.resolvedLanguage),
                                          })}
                                        </p>
                                        <button
                                          type="button"
                                          aria-expanded={false}
                                          onClick={() => setEncuestasAbiertas((actuales) => ({ ...actuales, [item.id]: true }))}
                                          className="rounded-lg border border-eduai-primary px-3 py-2 text-sm font-semibold text-eduai-primary hover:bg-blue-50 dark:hover:bg-blue-900/20"
                                        >
                                          {t('class_content.edit_reflection')}
                                        </button>
                                      </div>
                                    ) : (
                                      <>
                                        {estadoReflexion && (
                                          <p role="status" className="mb-4 rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-800 dark:bg-blue-900/20 dark:text-blue-200">
                                            {estadoReflexion}
                                          </p>
                                        )}
                                        {reflexionGuardada && (
                                          <p className="mb-4 text-sm font-medium text-green-700 dark:text-green-300">
                                            {t('class_content.reflection_saved_at', {
                                              date: new Date(reflexionGuardada.submitted_at).toLocaleString(i18n.resolvedLanguage),
                                            })}
                                          </p>
                                        )}
                                        {cargandoReflexiones ? (
                                          <p role="status" className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
                                            <LoaderCircle className="h-4 w-4 animate-spin" /> {t('class_content.loading_reflections')}
                                          </p>
                                        ) : <form
                                      onSubmit={(event) => {
                                        event.preventDefault()
                                        void guardarReflexion(item)
                                      }}
                                      className="space-y-5"
                                    >
                                      <fieldset>
                                        <legend className="mb-2 text-sm font-semibold text-gray-800 dark:text-gray-100">{t('class_content.reflection_comprehension')}</legend>
                                        <div className="grid gap-2 sm:grid-cols-2">
                                          {opcionesComprension.map(([valor, clave]) => (
                                            <label key={valor} className="flex items-start gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-700 dark:border-gray-600 dark:text-gray-200">
                                              <input
                                                required
                                                type="radio"
                                                name={`comprehension-${item.id}`}
                                                value={valor}
                                                checked={formulario.comprehension === valor}
                                                onChange={() => actualizarFormularioReflexion(item.id, { comprehension: valor })}
                                                className="mt-0.5 accent-eduai-primary"
                                              />
                                              {t(`class_content.${clave}`)}
                                            </label>
                                          ))}
                                        </div>
                                      </fieldset>

                                      <fieldset>
                                        <legend className="mb-2 text-sm font-semibold text-gray-800 dark:text-gray-100">{t('class_content.reflection_used_ai')}</legend>
                                        <div className="flex gap-4">
                                          {(['yes', 'no'] as const).map((valor) => (
                                            <label key={valor} className="inline-flex items-center gap-2 text-sm text-gray-700 dark:text-gray-200">
                                              <input
                                                required
                                                type="radio"
                                                name={`used-ai-${item.id}`}
                                                value={valor}
                                                checked={formulario.used_ai === valor}
                                                onChange={() => actualizarFormularioReflexion(item.id, {
                                                  used_ai: valor,
                                                  ai_purposes: valor === 'yes' ? formulario.ai_purposes : [],
                                                })}
                                                className="accent-eduai-primary"
                                              />
                                              {t(`class_content.reflection_${valor}`)}
                                            </label>
                                          ))}
                                        </div>
                                        {formulario.used_ai === 'yes' && (
                                          <div className="mt-3">
                                            <p className="mb-2 text-sm font-medium text-gray-700 dark:text-gray-200">{t('class_content.reflection_ai_purpose')}</p>
                                            <div className="grid gap-2 sm:grid-cols-2">
                                              {opcionesProposito.map(([valor, clave]) => (
                                                <label key={valor} className="flex items-start gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-700 dark:border-gray-600 dark:text-gray-200">
                                                  <input
                                                    type="checkbox"
                                                    checked={formulario.ai_purposes.includes(valor)}
                                                    onChange={(event) => actualizarFormularioReflexion(item.id, {
                                                      ai_purposes: event.target.checked
                                                        ? [...formulario.ai_purposes, valor]
                                                        : formulario.ai_purposes.filter((proposito) => proposito !== valor),
                                                    })}
                                                    className="mt-0.5 accent-eduai-primary"
                                                  />
                                                  {t(`class_content.${clave}`)}
                                                </label>
                                              ))}
                                            </div>
                                          </div>
                                        )}
                                      </fieldset>

                                      <label className="block text-sm font-semibold text-gray-800 dark:text-gray-100">
                                        {t('class_content.reflection_learning')}
                                        <textarea
                                          required
                                          maxLength={2000}
                                          rows={3}
                                          value={formulario.learning_takeaway}
                                          onChange={(event) => actualizarFormularioReflexion(item.id, { learning_takeaway: event.target.value })}
                                          placeholder={t('class_content.reflection_learning_placeholder')}
                                          className="mt-2 w-full resize-y rounded-xl border border-gray-200 bg-white px-3 py-2.5 font-normal outline-none focus:border-eduai-primary focus:ring-2 focus:ring-eduai-primary/20 dark:border-gray-600 dark:bg-eduai-deep/30 dark:text-white"
                                        />
                                      </label>

                                      <fieldset>
                                        <legend className="mb-2 text-sm font-semibold text-gray-800 dark:text-gray-100">{t('class_content.reflection_difficulty')}</legend>
                                        <div className="flex flex-wrap gap-2">
                                          {opcionesDificultad.map(([valor, clave]) => (
                                            <label key={valor} className="inline-flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-700 dark:border-gray-600 dark:text-gray-200">
                                              <input
                                                required
                                                type="radio"
                                                name={`difficulty-${item.id}`}
                                                value={valor}
                                                checked={formulario.difficulty === valor}
                                                onChange={() => actualizarFormularioReflexion(item.id, { difficulty: valor })}
                                                className="accent-eduai-primary"
                                              />
                                              {t(`class_content.${clave}`)}
                                            </label>
                                          ))}
                                        </div>
                                      </fieldset>

                                      <fieldset>
                                        <legend className="mb-2 text-sm font-semibold text-gray-800 dark:text-gray-100">{t('class_content.reflection_reinforcement')}</legend>
                                        <div className="grid gap-2 sm:grid-cols-2">
                                          {opcionesRefuerzo.map(([valor, clave]) => (
                                            <label key={valor} className="flex items-start gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-700 dark:border-gray-600 dark:text-gray-200">
                                              <input
                                                required
                                                type="radio"
                                                name={`reinforcement-${item.id}`}
                                                value={valor}
                                                checked={formulario.reinforcement_topic === valor}
                                                onChange={() => actualizarFormularioReflexion(item.id, { reinforcement_topic: valor })}
                                                className="mt-0.5 accent-eduai-primary"
                                              />
                                              {t(`class_content.${clave}`)}
                                            </label>
                                          ))}
                                        </div>
                                      </fieldset>

                                      <button
                                        type="submit"
                                        disabled={guardandoReflexionId !== null}
                                        className="inline-flex items-center gap-2 rounded-xl bg-eduai-primary px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                                      >
                                        {guardandoReflexionId === item.id && <LoaderCircle className="h-4 w-4 animate-spin" />}
                                        {guardandoReflexionId === item.id ? t('class_content.saving_reflection') : t('class_content.save_reflection')}
                                      </button>
                                        </form>}
                                      </>
                                    )}
                                  </section>
                                )
                              })()}
                            </>
                          )
                        })()}
                      </div>
                    )}
                  </>
                )}

                {user?.rol === 'teacher' && !item.is_private && (
                  <details className="mt-4 border-t border-gray-100 pt-4 dark:border-gray-700">
                    <summary className="cursor-pointer text-sm font-bold text-gray-700 dark:text-gray-200">{t('class_content.student_tracking', { count: alumnos.length })}</summary>
                    {estadoActividad && <p role="status" className="mt-2 text-sm text-amber-700 dark:text-amber-300">{estadoActividad}</p>}
                    {alumnos.length > 0 ? (
                      <ul className="mt-3 space-y-2">
                        {alumnos.map((alumno) => {
                          const actividad = actividadPorContenido[item.id]?.find((registro) => registro.student_id === alumno.id)
                          const estadoEntrega = seguimientoSinDatos
                            ? { texto: 'class_content.tracking_unavailable', clases: 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200' }
                            : obtenerEstadoEntrega(actividad, item.due_at, ahora)
                          return (
                            <li key={alumno.id} className="rounded-xl bg-gray-50 px-3 py-2 dark:bg-eduai-deep/30">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-sm font-medium text-gray-700 dark:text-gray-200">
                                  {`${alumno.first_name} ${alumno.last_name}`.trim()}
                                </span>
                                <span className={`rounded-full px-3 py-1 text-xs font-bold ${estadoEntrega.clases}`}>
                                  {t(estadoEntrega.texto)}
                                </span>
                              </div>
                              {actividad?.response_text && (
                                <p className="mt-2 whitespace-pre-wrap text-sm text-gray-600 dark:text-gray-300">
                                  {actividad.response_text}
                                </p>
                              )}
                              {actividad?.response_path && actividad.response_name && (
                                <button
                                  type="button"
                                  onClick={() => void descargarRespuesta(actividad)}
                                  disabled={descargando === actividad.response_path}
                                  className="mt-2 inline-flex items-center gap-2 text-xs font-semibold text-eduai-primary hover:underline disabled:opacity-60"
                                >
                                  {descargando === actividad.response_path ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                                  {t('class_content.download_submission')} {actividad.response_name}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => navigate(`/workspace/${item.id}?student=${encodeURIComponent(alumno.id)}`)}
                                className="mt-2 block text-xs font-semibold text-eduai-primary hover:underline"
                              >
                                {t('workspace.review')}
                              </button>
                            </li>
                          )
                        })}
                      </ul>
                    ) : (
                      <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">{t('class_content.no_students_enrolled')}</p>
                    )}
                  </details>
                )}
              </article>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-10 text-center dark:border-gray-700 dark:bg-eduai-surface">
            <p className="text-gray-500 dark:text-gray-400">
              {estado || t(mostrarArchivadas ? 'class_content.empty_archived' : 'class_content.empty_content')}
            </p>
          </div>
        )}
      </section>

      {modalAbierto && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <form
            onSubmit={(event) => { event.preventDefault(); void publicar() }}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl dark:bg-eduai-surface"
          >
            <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50 px-6 py-4 dark:border-gray-700 dark:bg-eduai-deep/30">
              <h2 className="text-xl font-bold text-gray-800 dark:text-white">{contenidoEditandoId ? t('class_content.edit_content') : t('class_content.add_content_to_class', { className: clase.materia })}</h2>
              <button type="button" onClick={cerrarModal} aria-label={t('class_content.close')} className="rounded-lg p-2 text-gray-400 hover:bg-gray-200 hover:text-gray-700 dark:hover:bg-gray-700">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-5 p-6">
              {estado && <p role="alert" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-900/20 dark:text-amber-200">{estado}</p>}
              <div>
                <span id="titulo-contenido-label" className="block text-sm font-semibold text-gray-700 dark:text-gray-200">{t('class_content.title')}</span>
                <ReactQuill
                  aria-labelledby="titulo-contenido-label"
                  theme="snow"
                  value={titulo}
                  onChange={setTitulo}
                  modules={modulosEditor}
                  formats={formatosEditor}
                  placeholder={t('class_content.title_placeholder')}
                  className="mt-2 overflow-hidden rounded-xl border border-gray-200 bg-white text-gray-800 dark:border-gray-600 dark:bg-eduai-deep/30 dark:text-white"
                />
              </div>

              <div>
                <span id="descripcion-contenido-label" className="block text-sm font-semibold text-gray-700 dark:text-gray-200">{t('class_content.instructions')}</span>
                <ReactQuill
                  aria-labelledby="descripcion-contenido-label"
                  theme="snow"
                  value={instrucciones}
                  onChange={setInstrucciones}
                  modules={modulosEditor}
                  formats={formatosEditor}
                  placeholder={t('class_content.instructions_placeholder')}
                  className="mt-2 overflow-hidden rounded-xl border border-gray-200 bg-white text-gray-800 dark:border-gray-600 dark:bg-eduai-deep/30 dark:text-white"
                />
              </div>

              <label className="block text-sm font-semibold text-gray-700 dark:text-gray-200">
                {t('class_content.due_date_time')}{!esPrivado ? t('class_content.required_for_publication') : ` ${t('class_content.optional_for_drafts')}`}
                <input
                  type="datetime-local"
                  value={fechaLimite}
                  onChange={(event) => setFechaLimite(event.target.value)}
                  required={!esPrivado}
                  className="mt-2 w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 outline-none focus:border-eduai-primary focus:ring-2 focus:ring-eduai-primary/20 dark:border-gray-600 dark:bg-eduai-deep/30 dark:text-white"
                />
                <span className="mt-1 block text-xs font-normal text-gray-500 dark:text-gray-400">
                  {t('class_content.due_date_note')}
                </span>
              </label>

              {!contenidoEditandoId && <div>
                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-gray-300 p-5 text-sm font-semibold text-gray-600 transition hover:border-eduai-primary hover:bg-blue-50/50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-eduai-deep/30">
                  <Upload className="h-5 w-5" /> {t('class_content.attach_files_limit')}
                  <input type="file" multiple onChange={seleccionarArchivos} className="sr-only" />
                </label>
                {archivos.length > 0 && (
                  <ul className="mt-3 space-y-2">
                    {archivos.map((archivo, indice) => (
                      <li key={`${archivo.name}-${indice}`} className="flex items-center justify-between gap-3 rounded-lg bg-gray-50 px-3 py-2 text-sm dark:bg-eduai-deep/30">
                        <span className="truncate text-gray-700 dark:text-gray-200">{archivo.name} · {(archivo.size / (1024 * 1024)).toFixed(2)} MB</span>
                        <button type="button" onClick={() => setArchivos((prev) => prev.filter((_, posicion) => posicion !== indice))} aria-label={t('class_content.remove_file', { fileName: archivo.name })} className="rounded p-1 text-gray-400 hover:text-red-500">
                          <X className="h-4 w-4" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {import.meta.env.DEV && archivos.some((archivo) => /\.docx$/i.test(archivo.name)) && (
                  <label className="mt-3 flex items-start gap-2 rounded-xl bg-blue-50 p-3 text-sm text-blue-800 dark:bg-blue-900/20 dark:text-blue-200">
                    <input type="checkbox" checked={convertirWordWorkspace} onChange={(event) => setConvertirWordWorkspace(event.target.checked)} className="mt-1 accent-eduai-primary" />
                    <span>{t('workspace.converter_option')}</span>
                  </label>
                )}
              </div>}
              {contenidoEditandoId && (
                <p className="rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-700 dark:bg-blue-900/20 dark:text-blue-200">
                  {t('class_content.existing_attachments_note')}
                </p>
              )}

              <details className="rounded-xl border border-violet-100 bg-violet-50/40 p-4 dark:border-gray-700 dark:bg-violet-950/20">
                <summary className="cursor-pointer text-sm font-bold text-violet-700 dark:text-violet-200">{t('workspace.ai_policy')}</summary>
                <div className="mt-4"><WorkspaceAiPolicy value={workspaceAi} onChange={setWorkspaceAi} disabled={publicando} /></div>
              </details>

              <label className="flex items-center justify-between gap-4 rounded-xl bg-gray-50 p-4 dark:bg-eduai-deep/30">
                <span>
                  <span className="block text-sm font-semibold text-gray-700 dark:text-gray-200">{esPrivado ? t('class_content.save_private_draft') : t('class_content.publish_for_students')}</span>
                  <span className="text-xs text-gray-500 dark:text-gray-400">{esPrivado ? t('class_content.only_you_can_see') : t('class_content.students_in_class_can_see')}</span>
                </span>
                <input type="checkbox" checked={esPrivado} onChange={(event) => setEsPrivado(event.target.checked)} className="h-5 w-5 accent-eduai-primary" />
              </label>
            </div>

            <div className="flex justify-end gap-3 border-t border-gray-100 bg-gray-50 px-6 py-4 dark:border-gray-700 dark:bg-eduai-deep/30">
              <button type="button" onClick={cerrarModal} disabled={publicando} className="rounded-xl px-4 py-2.5 text-sm font-semibold text-gray-600 hover:bg-gray-200 disabled:opacity-60 dark:text-gray-200 dark:hover:bg-gray-700">
                {t('class_content.cancel')}
              </button>
              <button type="submit" disabled={!textoPlano(titulo).trim() || publicando || !isSupabaseConfigured} className="inline-flex items-center gap-2 rounded-xl bg-eduai-primary px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50">
                {publicando && <LoaderCircle className="h-4 w-4 animate-spin" />}
                {publicando ? t('class_content.saving') : contenidoEditandoId ? t('class_content.save_changes') : esPrivado ? t('class_content.save_draft') : t('class_content.publish')}
              </button>
            </div>
          </form>
        </div>
      )}

      {modalCarpetaAbierto && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <form
            onSubmit={(event) => void crearCarpeta(event)}
            className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-eduai-surface"
          >
            <div className="flex items-center justify-between border-b border-gray-100 bg-gradient-to-r from-blue-50 to-white px-5 py-4 dark:border-gray-700 dark:from-eduai-deep/40 dark:to-eduai-surface">
              <h2 className="flex items-center gap-2 text-lg font-bold text-eduai-deep dark:text-white">
                <Folder className="h-5 w-5 text-eduai-primary" /> {t('class_content.create_folder')}
              </h2>
              <button
                type="button"
                onClick={() => setModalCarpetaAbierto(false)}
                aria-label={t('class_content.close')}
                className="rounded-lg p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-4 p-5">
              <p className="text-sm text-gray-500 dark:text-gray-400">
                {t('class_content.folder_description', { className: clase.materia, term: t(TRIMESTRES[trimestreAbierto - 1].key) })}
              </p>
              <label className="block text-sm font-semibold text-gray-700 dark:text-gray-200">
                {t('class_content.folder_name')}
                <input
                  autoFocus
                  value={nombreCarpeta}
                  onChange={(event) => setNombreCarpeta(event.target.value)}
                  maxLength={80}
                  required
                  placeholder={t('class_content.folder_placeholder')}
                  className="mt-2 w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 outline-none focus:border-eduai-primary focus:ring-2 focus:ring-eduai-primary/20 dark:border-gray-600 dark:bg-eduai-deep/30 dark:text-white"
                />
              </label>
            </div>
            <div className="flex justify-end gap-3 border-t border-gray-100 bg-gray-50 px-5 py-4 dark:border-gray-700 dark:bg-eduai-deep/30">
              <button
                type="button"
                onClick={() => setModalCarpetaAbierto(false)}
                disabled={creandoCarpeta}
                className="rounded-xl px-4 py-2.5 text-sm font-semibold text-gray-600 hover:bg-gray-200 disabled:opacity-60 dark:text-gray-200 dark:hover:bg-gray-700"
              >
                {t('class_content.cancel')}
              </button>
              <button
                type="submit"
                disabled={!nombreCarpeta.trim() || creandoCarpeta}
                className="inline-flex items-center gap-2 rounded-xl bg-eduai-primary px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                {creandoCarpeta && <LoaderCircle className="h-4 w-4 animate-spin" />}
                {t('class_content.create_folder')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
