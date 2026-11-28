import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, BookOpen, Check, ChevronDown, Clock3, FileText, History, LoaderCircle, PenLine, Send, Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../contexts/AuthContext'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { textoPlanoEnriquecido } from '../lib/contenidoEnriquecido'
import WorkspaceKora from '../components/WorkspaceKora'
import WorkspacePdfEditor from '../components/WorkspacePdfEditor'
import { leerAnotaciones, type AnotacionWorkspace } from '../lib/workspaceAnnotations'
import { blockWorkspaceTextInsertion } from '../lib/workspaceTextInput'

interface Adjunto {
  nombre: string
  ruta: string
  tipo: string
}

interface Contenido {
  title: string
  instructions: string
  attachments: Adjunto[]
  due_at: string | null
}

interface Version {
  revision: number
  answer_text: string
  created_at: string
  annotations?: AnotacionWorkspace[]
}

interface RevisionEntrega {
  submission_path: string
  score: number | null
  feedback: string
  reviewed_at: string
}

interface LimiteEntrega {
  first_submitted_at: string
  edit_rounds: number
  editing: boolean
}

function esResultadoGuardado(value: unknown): value is { revision: number; updated_at: string } {
  return typeof value === 'object' && value !== null
    && 'revision' in value && typeof value.revision === 'number'
    && 'updated_at' in value && typeof value.updated_at === 'string'
}

export default function Workspace() {
  const { t, i18n } = useTranslation()
  const { user } = useAuth()
  const { contentId } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const userId = user?.id
  const rol = user?.rol
  const estudianteId = user?.rol === 'student' ? user.id : params.get('student')
  const puedeEditar = user?.rol === 'student'
  const [contenido, setContenido] = useState<Contenido | null>(null)
  const [texto, setTexto] = useState('')
  const [textoGuardado, setTextoGuardado] = useState('')
  const [anotaciones, setAnotaciones] = useState<AnotacionWorkspace[]>([])
  const [anotacionesGuardadas, setAnotacionesGuardadas] = useState<AnotacionWorkspace[]>([])
  const [anotacionesDisponibles, setAnotacionesDisponibles] = useState(false)
  const [revisionEntregada, setRevisionEntregada] = useState<number | null>(null)
  const [revision, setRevision] = useState(0)
  const [versiones, setVersiones] = useState<Version[]>([])
  const [versionAbierta, setVersionAbierta] = useState<number | null>(null)
  const [pdfSeleccionado, setPdfSeleccionado] = useState('')
  const [pdfUrl, setPdfUrl] = useState('')
  const [pdfError, setPdfError] = useState('')
  const [cargando, setCargando] = useState(true)
  const [guardando, setGuardando] = useState(false)
  const [errorCarga, setErrorCarga] = useState('')
  const [errorGuardado, setErrorGuardado] = useState('')
  const [conflicto, setConflicto] = useState(false)
  const [resolviendoConflicto, setResolviendoConflicto] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [errorEntrega, setErrorEntrega] = useState('')
  const [fechaEntrega, setFechaEntrega] = useState<string | null>(null)
  const [limiteEntrega, setLimiteEntrega] = useState<LimiteEntrega | null>(null)
  const [limiteVerificado, setLimiteVerificado] = useState(false)
  const [iniciandoEdicion, setIniciandoEdicion] = useState(false)
  const [ahora, setAhora] = useState(0)
  const [textoEntregado, setTextoEntregado] = useState<string | null>(null)
  const [rutaEntrega, setRutaEntrega] = useState<string | null>(null)
  const [mostrarEntrega, setMostrarEntrega] = useState(false)
  const [entregaUrl, setEntregaUrl] = useState('')
  const [errorVistaEntrega, setErrorVistaEntrega] = useState('')
  const [pdfPendiente, setPdfPendiente] = useState<{ ruta: string; revision: number } | null>(null)
  const [revisionEntrega, setRevisionEntrega] = useState<RevisionEntrega | null>(null)
  const [nota, setNota] = useState('')
  const [comentario, setComentario] = useState('')
  const [guardandoNota, setGuardandoNota] = useState(false)
  const [errorNota, setErrorNota] = useState('')
  const [avisoPegado, setAvisoPegado] = useState(false)
  const [panel, setPanel] = useState<'document' | 'answers' | 'kora'>('answers')
  const generacion = useRef(0)
  const traduccion = useRef(t)
  const anotacionesIguales = JSON.stringify(anotaciones) === JSON.stringify(anotacionesGuardadas)
  const cambiosPendientes = texto !== textoGuardado || !anotacionesIguales
  const tieneRespuesta = Boolean(texto.trim() || anotaciones.some(nota => nota.text.trim()))
  const entregaActual = Boolean(fechaEntrega && !cambiosPendientes && (revisionEntregada !== null
    ? revisionEntregada === revision
    : textoEntregado === texto && anotaciones.length === 0))
  const plazoTerminado = Boolean(limiteEntrega && ahora >= new Date(limiteEntrega.first_submitted_at).getTime() + 600000)
  const edicionHabilitada = Boolean(puedeEditar && limiteVerificado &&
    (!limiteEntrega || (limiteEntrega.editing && !plazoTerminado)))

  useEffect(() => {
    if (!limiteEntrega) return
    const timer = window.setInterval(() => setAhora(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [limiteEntrega])

  useEffect(() => { traduccion.current = t }, [t])

  useEffect(() => {
    generacion.current += 1
    let cancelado = false
    const cargar = async () => {
      const traducir = traduccion.current
      setCargando(true)
      setPanel('answers')
      setGuardando(false)
      setEnviando(false)
      setFechaEntrega(null)
      setLimiteEntrega(null)
      setLimiteVerificado(false)
      setIniciandoEdicion(false)
      setTextoEntregado(null)
      setRutaEntrega(null)
      setMostrarEntrega(false)
      setErrorEntrega('')
      setPdfPendiente(null)
      setRevisionEntrega(null)
      setNota('')
      setComentario('')
      setGuardandoNota(false)
      setErrorNota('')
      setAvisoPegado(false)
      setErrorCarga('')
      setContenido(null)
      setTexto('')
      setTextoGuardado('')
      setAnotaciones([])
      setAnotacionesGuardadas([])
      setAnotacionesDisponibles(false)
      setRevisionEntregada(null)
      setRevision(0)
      setVersiones([])
      setPdfSeleccionado('')
      setErrorGuardado('')
      setConflicto(false)
      setResolviendoConflicto(false)
      if (!userId || !contentId || !estudianteId || !isSupabaseConfigured ||
        (rol !== 'student' && rol !== 'teacher')) {
        setErrorCarga(traducir('workspace.unavailable'))
        setCargando(false)
        return
      }

      try {
        const [actividad, borrador, historial, entrega, revisionGuardada] = await Promise.all([
          supabase.from('class_contents')
            .select('title,instructions,attachments,due_at')
            .eq('id', contentId).maybeSingle(),
          supabase.from('workspace_drafts')
            .select('answer_text,revision')
            .eq('content_id', contentId).eq('student_id', estudianteId).maybeSingle(),
          supabase.from('workspace_versions')
            .select('revision,answer_text,created_at')
            .eq('content_id', contentId).eq('student_id', estudianteId)
            .order('revision', { ascending: false }).limit(100),
          supabase.from('class_content_activity')
            .select('responded_at,response_path,response_text')
            .eq('content_id', contentId).eq('student_id', estudianteId).maybeSingle(),
          supabase.from('workspace_reviews')
            .select('submission_path,score,feedback,reviewed_at')
            .eq('content_id', contentId).eq('student_id', estudianteId).maybeSingle(),
        ])
        if (cancelado) return
        if (actividad.error || borrador.error || historial.error || entrega.error || revisionGuardada.error) {
          const error = actividad.error || borrador.error || historial.error || entrega.error || revisionGuardada.error
          setErrorCarga(traducir('workspace.load_error', { error: error?.message }))
        } else if (!actividad.data) {
          setErrorCarga(traducir('workspace.not_found'))
        } else {
          const item = actividad.data as Contenido
          const [notas, historialNotas, entregaRevision, limite] = await Promise.all([
            supabase.from('workspace_drafts').select('answer_text,revision,annotations')
              .eq('content_id', contentId).eq('student_id', estudianteId).maybeSingle(),
            supabase.from('workspace_versions').select('revision,annotations')
              .eq('content_id', contentId).eq('student_id', estudianteId).order('revision', { ascending: false }).limit(100),
            supabase.from('workspace_submission_revisions').select('submission_path,revision')
              .eq('content_id', contentId).eq('student_id', estudianteId).maybeSingle(),
            supabase.from('workspace_submission_limits').select('first_submitted_at,edit_rounds,editing')
              .eq('content_id', contentId).eq('student_id', estudianteId).maybeSingle(),
          ])
          if (cancelado) return
          if (limite.error) throw new Error(traducir('workspace.edit_setup', { error: limite.error.message }))
          setLimiteEntrega(limite.data)
          setAhora(Date.now())
          setLimiteVerificado(true)
          const erroresOpcionales = [notas.error, historialNotas.error, entregaRevision.error].filter(Boolean)
          const faltaMigracion = erroresOpcionales.length > 0 && erroresOpcionales.every(error =>
            error && ['42703', '42P01', 'PGRST204', 'PGRST205'].includes(error.code))
          if (erroresOpcionales.length && !faltaMigracion) throw new Error(erroresOpcionales[0]?.message)
          const notasCargadas = faltaMigracion || !notas.data ? [] : leerAnotaciones(notas.data.annotations)
          const borradorCargado = faltaMigracion ? borrador.data : notas.data
          const versionesNotas = faltaMigracion ? [] : (historialNotas.data || []).map(version => ({
            revision: version.revision, annotations: leerAnotaciones(version.annotations),
          }))
          setContenido(item)
          setTexto(borradorCargado?.answer_text || '')
          setTextoGuardado(borradorCargado?.answer_text || '')
          setRevision(borradorCargado?.revision || 0)
          setAnotacionesDisponibles(!faltaMigracion)
          setAnotaciones(notasCargadas)
          setAnotacionesGuardadas(notasCargadas)
          setVersiones(((historial.data || []) as Version[]).map(version => ({
            ...version, annotations: versionesNotas.find(nota => nota.revision === version.revision)?.annotations,
          })))
          if (entregaRevision.data && entregaRevision.data.submission_path === entrega.data?.response_path) setRevisionEntregada(entregaRevision.data.revision)
          setFechaEntrega(entrega.data?.responded_at || null)
          setTextoEntregado(entrega.data?.response_text ?? null)
          setRutaEntrega(entrega.data?.response_path || null)
          setRevisionEntrega(revisionGuardada.data || null)
          if (revisionGuardada.data && revisionGuardada.data.submission_path === entrega.data?.response_path) {
            setNota(revisionGuardada.data.score === null ? '' : String(revisionGuardada.data.score))
            setComentario(revisionGuardada.data.feedback)
          }
          const primerPdf = item.attachments?.find((adjunto) =>
            adjunto.tipo === 'application/pdf' || adjunto.nombre.toLowerCase().endsWith('.pdf'))
          setPdfSeleccionado(primerPdf?.ruta || '')
        }
      } catch (error) {
        if (!cancelado) setErrorCarga(traducir('workspace.load_error', {
          error: error instanceof Error ? error.message : traducir('workspace.unavailable'),
        }))
      } finally {
        if (!cancelado) setCargando(false)
      }
    }
    void cargar()
    return () => { cancelado = true; generacion.current += 1 }
  }, [contentId, estudianteId, userId, rol])

  useEffect(() => {
    let cancelado = false
    let url = ''
    setPdfUrl('')
    setPdfError('')
    if (!pdfSeleccionado) return
    const cargarPdf = async () => {
      const traducir = traduccion.current
      try {
        const { data, error } = await supabase.storage.from('class-content').download(pdfSeleccionado)
        if (cancelado) return
        if (error || !data) {
          setPdfError(traducir('workspace.pdf_error', { error: error?.message || traducir('workspace.unavailable') }))
          return
        }
        url = URL.createObjectURL(new Blob([data], { type: 'application/pdf' }))
        setPdfUrl(url)
      } catch (error) {
        if (!cancelado) setPdfError(traducir('workspace.pdf_error', {
          error: error instanceof Error ? error.message : traducir('workspace.unavailable'),
        }))
      }
    }
    void cargarPdf()
    return () => {
      cancelado = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [pdfSeleccionado])

  useEffect(() => {
    let cancelado = false
    let url = ''
    setEntregaUrl('')
    setErrorVistaEntrega('')
    if (!mostrarEntrega || !rutaEntrega) return
    const cargarEntrega = async () => {
      const traducir = traduccion.current
      try {
        const { data, error } = await supabase.storage.from('class-submissions').download(rutaEntrega)
        if (cancelado) return
        if (error || !data) {
          setErrorVistaEntrega(traducir('workspace.pdf_error', { error: error?.message || traducir('workspace.unavailable') }))
          return
        }
        url = URL.createObjectURL(new Blob([data], { type: 'application/pdf' }))
        setEntregaUrl(url)
      } catch (error) {
        if (!cancelado) setErrorVistaEntrega(traducir('workspace.pdf_error', {
          error: error instanceof Error ? error.message : traducir('workspace.unavailable'),
        }))
      }
    }
    void cargarEntrega()
    return () => {
      cancelado = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [mostrarEntrega, rutaEntrega])

  useEffect(() => {
    if (!puedeEditar || !contenido || !contentId || cargando || guardando ||
      errorGuardado || !cambiosPendientes) return
    const temporizador = window.setTimeout(() => {
      setGuardando(true)
      const textoEnviado = texto
      const notasEnviadas = anotaciones
      const generacionGuardado = generacion.current
      void (async () => {
        try {
          const parametros = {
            p_content_id: contentId,
            p_answer_text: textoEnviado,
            p_expected_revision: revision,
          }
          const { data, error } = await supabase.rpc(anotacionesDisponibles ? 'save_workspace_draft_annotated' : 'save_workspace_draft',
            anotacionesDisponibles ? { ...parametros, p_annotations: notasEnviadas } : parametros).single()
          if (generacion.current !== generacionGuardado) return
          if (error || !esResultadoGuardado(data)) {
            setConflicto(error?.code === '40001')
            setErrorGuardado(error?.code === '40001'
              ? t('workspace.conflict')
              : t('workspace.save_error', { error: error?.message || t('workspace.unavailable') }))
          } else {
            setTextoGuardado(textoEnviado)
            setAnotacionesGuardadas(notasEnviadas)
            setRevision(data.revision)
            if (data.revision > revision) {
              const nuevaVersion = { revision: data.revision, answer_text: textoEnviado, annotations: notasEnviadas, created_at: data.updated_at }
              setVersiones((anteriores) => [nuevaVersion, ...anteriores].slice(0, 100))
            }
          }
        } catch (error) {
          if (generacion.current !== generacionGuardado) return
          setErrorGuardado(t('workspace.save_error', {
            error: error instanceof Error ? error.message : t('workspace.unavailable'),
          }))
        } finally {
          if (generacion.current === generacionGuardado) setGuardando(false)
        }
      })()
    }, 1000)
    return () => window.clearTimeout(temporizador)
  }, [puedeEditar, contenido, contentId, cargando, guardando, errorGuardado, cambiosPendientes, texto, anotaciones, anotacionesDisponibles, revision, t])

  useEffect(() => {
    if (!puedeEditar || (!cambiosPendientes && !guardando && !enviando)) return
    const advertir = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    const advertirNavegacion = (event: MouseEvent) => {
      const destino = event.target instanceof Element ? event.target.closest('a[href]') : null
      if (destino && !window.confirm(t('workspace.leave_unsaved'))) {
        event.preventDefault()
        event.stopPropagation()
      }
    }
    window.addEventListener('beforeunload', advertir)
    document.addEventListener('click', advertirNavegacion, true)
    return () => {
      window.removeEventListener('beforeunload', advertir)
      document.removeEventListener('click', advertirNavegacion, true)
    }
  }, [puedeEditar, cambiosPendientes, guardando, enviando, t])

  const volver = () => {
    if (puedeEditar && (cambiosPendientes || guardando || enviando) && !window.confirm(t('workspace.leave_unsaved'))) return
    navigate(-1)
  }
  const resolverConflicto = async (conservarLocal: boolean) => {
    if (!contentId || !estudianteId || resolviendoConflicto) return
    setResolviendoConflicto(true)
    const generacionConsulta = generacion.current
    try {
      const [borrador, historial] = await Promise.all([
        supabase.from('workspace_drafts').select('answer_text,revision')
          .eq('content_id', contentId).eq('student_id', estudianteId).maybeSingle(),
        supabase.from('workspace_versions').select('revision,answer_text,created_at')
          .eq('content_id', contentId).eq('student_id', estudianteId)
          .order('revision', { ascending: false }).limit(100),
      ])
      if (generacion.current !== generacionConsulta) return
      if (borrador.error || historial.error) throw new Error(borrador.error?.message || historial.error?.message)
      if (borrador.data && (typeof borrador.data.answer_text !== 'string' || typeof borrador.data.revision !== 'number')) {
        throw new Error(t('workspace.unavailable'))
      }
      let remoto = borrador.data?.answer_text ?? ''
      let revisionRemota = borrador.data?.revision ?? 0
      let notasRemotas: AnotacionWorkspace[] = []
      let versionesNotas: { revision: number; annotations: AnotacionWorkspace[] }[] = []
      if (anotacionesDisponibles) {
        const [notas, historialNotas] = await Promise.all([
          supabase.from('workspace_drafts').select('answer_text,revision,annotations')
            .eq('content_id', contentId).eq('student_id', estudianteId).maybeSingle(),
          supabase.from('workspace_versions').select('revision,annotations')
            .eq('content_id', contentId).eq('student_id', estudianteId).order('revision', { ascending: false }).limit(100),
        ])
        if (generacion.current !== generacionConsulta) return
        if (notas.error || historialNotas.error) throw new Error(notas.error?.message || historialNotas.error?.message)
        notasRemotas = notas.data ? leerAnotaciones(notas.data.annotations) : []
        remoto = notas.data?.answer_text ?? ''
        revisionRemota = notas.data?.revision ?? 0
        versionesNotas = (historialNotas.data || []).map(version => ({ revision: version.revision, annotations: leerAnotaciones(version.annotations) }))
      }
      if ((remoto !== texto || JSON.stringify(notasRemotas) !== JSON.stringify(anotaciones)) && !window.confirm(t(conservarLocal ? 'workspace.conflict_keep_confirm' : 'workspace.conflict_reload_confirm'))) return
      const historialConvertido = (historial.data || []).map(version => ({
        ...version, annotations: versionesNotas.find(nota => nota.revision === version.revision)?.annotations,
      }))
      setVersiones(historialConvertido)
      setTextoGuardado(remoto)
      setAnotacionesGuardadas(notasRemotas)
      setRevision(revisionRemota)
      if (!conservarLocal) { setTexto(remoto); setAnotaciones(notasRemotas) }
      setConflicto(false)
      setErrorGuardado('')
    } catch (error) {
      if (generacion.current === generacionConsulta) setErrorGuardado(t('workspace.conflict_load_error', {
        error: error instanceof Error ? error.message : t('workspace.unavailable'),
      }))
    } finally {
      if (generacion.current === generacionConsulta) setResolviendoConflicto(false)
    }
  }
  const archivosPdf = contenido?.attachments?.filter((adjunto) =>
    adjunto.tipo === 'application/pdf' || adjunto.nombre.toLowerCase().endsWith('.pdf')) || []
  const anotacionesSinArchivo = anotaciones.filter(nota => !archivosPdf.some(pdf => pdf.ruta === nota.file))
  const contieneWord = contenido?.attachments?.some((adjunto) => /\.docx?$/i.test(adjunto.nombre)) || false

  const entregar = async () => {
    if (!edicionHabilitada || !userId || !contentId || !contenido || enviando || guardando ||
      errorGuardado || cambiosPendientes || !tieneRespuesta) return
    if (contieneWord && archivosPdf.length === 0) {
      setErrorEntrega(t('workspace.word_submission_unavailable'))
      return
    }
    if (!window.confirm(t(fechaEntrega ? 'workspace.resubmit_confirm' : 'workspace.submit_confirm'))) return
    setEnviando(true)
    setErrorEntrega('')
    const generacionEntrega = generacion.current
    try {
      let pendiente = pdfPendiente?.revision === revision ? pdfPendiente : null
      if (!pendiente) {
        const originales = []
        for (const adjunto of archivosPdf) {
          const { data, error } = await supabase.storage.from('class-content').download(adjunto.ruta)
          if (error || !data) throw new Error(t('workspace.pdf_error', { error: error?.message || adjunto.nombre }))
          originales.push({ nombre: adjunto.nombre, ruta: adjunto.ruta, contenido: await data.arrayBuffer() })
        }
        const { crearPdfWorkspace } = await import('../lib/workspacePdf')
        const pdf = await crearPdfWorkspace(
          textoPlanoEnriquecido(contenido.title),
          textoPlanoEnriquecido(contenido.instructions),
          texto,
          originales,
          { instructions: t('workspace.instructions_label'), answers: t('workspace.answers_label') },
          anotaciones,
        )
        const ruta = `${userId}/${contentId}/workspace/${crypto.randomUUID()}.pdf`
        const { error } = await supabase.storage.from('class-submissions')
          .upload(ruta, pdf, { contentType: 'application/pdf', upsert: false })
        if (error) throw new Error(error.message)
        pendiente = { ruta, revision }
        if (generacion.current !== generacionEntrega) return
        setPdfPendiente(pendiente)
      }

      const { data, error } = await supabase.rpc(anotacionesDisponibles ? 'submit_workspace_annotated' : 'submit_workspace', {
        p_content_id: contentId,
        p_expected_revision: pendiente.revision,
        p_pdf_path: pendiente.ruta,
      })
      if (generacion.current !== generacionEntrega) return
      if (error) throw new Error(error.message)
      if (typeof data !== 'string') throw new Error(t('workspace.unavailable'))
      setFechaEntrega(data)
      setTextoEntregado(texto)
      setRevisionEntregada(revision)
      setRutaEntrega(pendiente.ruta)
      setMostrarEntrega(false)
      setPdfPendiente(null)
      setLimiteVerificado(false)
      const { data: limite, error: errorLimite } = await supabase.from('workspace_submission_limits')
        .select('first_submitted_at,edit_rounds,editing')
        .eq('content_id', contentId).eq('student_id', userId).maybeSingle()
      if (generacion.current !== generacionEntrega) return
      if (errorLimite) throw new Error(t('workspace.edit_refresh_error', { error: errorLimite.message }))
      setLimiteEntrega(limite)
      setAhora(new Date(data).getTime())
      setLimiteVerificado(true)
    } catch (error) {
      if (generacion.current === generacionEntrega) {
        setErrorEntrega(t('workspace.submit_error', {
          error: error instanceof Error ? error.message : t('workspace.unavailable'),
        }))
      }
    } finally {
      if (generacion.current === generacionEntrega) setEnviando(false)
    }
  }

  const iniciarEdicion = async () => {
    if (!contentId || !limiteEntrega || iniciandoEdicion || plazoTerminado) return
    if (!window.confirm(t('workspace.edit_confirm'))) return
    setIniciandoEdicion(true)
    setErrorEntrega('')
    const generacionEdicion = generacion.current
    try {
      const { data, error } = await supabase.rpc('begin_workspace_edit', { p_content_id: contentId })
      if (generacion.current !== generacionEdicion) return
      if (error) throw new Error(error.message)
      if (!data || typeof data.first_submitted_at !== 'string' ||
        typeof data.edit_rounds !== 'number' || typeof data.editing !== 'boolean') {
        throw new Error(t('workspace.unavailable'))
      }
      setLimiteEntrega(data)
      setAhora(Date.now())
    } catch (error) {
      if (generacion.current === generacionEdicion) setErrorEntrega(t('workspace.edit_error', {
        error: error instanceof Error ? error.message : t('workspace.unavailable'),
      }))
    } finally {
      if (generacion.current === generacionEdicion) setIniciandoEdicion(false)
    }
  }

  const guardarCalificacion = async (event: React.FormEvent) => {
    event.preventDefault()
    if (rol !== 'teacher' || !contentId || !estudianteId || !rutaEntrega || guardandoNota) return
    const valor = Number(nota)
    if (!nota.trim() || !Number.isInteger(valor) || valor < 0 || valor > 20) {
      setErrorNota(t('workspace.grade_invalid'))
      return
    }
    setGuardandoNota(true)
    setErrorNota('')
    const generacionNota = generacion.current
    try {
      const { data, error } = await supabase.rpc('review_workspace_and_gradebook', {
        p_content_id: contentId,
        p_student_id: estudianteId,
        p_submission_path: rutaEntrega,
        p_score: valor,
        p_feedback: comentario,
      })
      if (generacion.current !== generacionNota) return
      if (error) throw new Error(['PGRST202', '42883'].includes(error.code) ? t('workspace.gradebook_setup') : error.message)
      if (typeof data !== 'string') throw new Error(t('workspace.unavailable'))
      setRevisionEntrega({ submission_path: rutaEntrega, score: valor, feedback: comentario, reviewed_at: data })
    } catch (error) {
      if (generacion.current === generacionNota) setErrorNota(t('workspace.grade_error', {
        error: error instanceof Error ? error.message : t('workspace.unavailable'),
      }))
    } finally {
      if (generacion.current === generacionNota) setGuardandoNota(false)
    }
  }

  const impedirTextoInsertado = (event: React.ClipboardEvent<HTMLDivElement> | React.DragEvent<HTMLDivElement>) => {
    if (blockWorkspaceTextInsertion(event, rol === 'student')) setAvisoPegado(true)
  }

  return (
    <div className="mx-auto max-w-[1800px] space-y-4 pb-6" onPasteCapture={impedirTextoInsertado} onDropCapture={impedirTextoInsertado}>
      <button type="button" onClick={volver} className="inline-flex items-center gap-2 text-sm font-semibold text-eduai-primary hover:underline">
        <ArrowLeft className="h-4 w-4" /> {t('workspace.back')}
      </button>
      {cargando ? (
        <p role="status" className="flex items-center gap-2 text-sm text-gray-500"><LoaderCircle className="h-4 w-4 animate-spin" />{t('workspace.loading')}</p>
      ) : errorCarga || !contenido ? (
        <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-200">{errorCarga}</p>
      ) : (
        <>
          <header className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#152c58] via-indigo-700 to-violet-600 p-5 text-white shadow-lg shadow-indigo-500/10 sm:p-6">
            <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-20 h-60 w-60 rounded-full border-[35px] border-white/5" />
            <div className="relative flex flex-wrap items-start justify-between gap-4">
              <div className="flex min-w-0 items-center gap-3">
                <span className="hidden h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/15 ring-1 ring-white/20 sm:grid"><BookOpen className="h-6 w-6" /></span>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-indigo-200">EDUAI Workspace</p>
                  <h1 className="mt-1 break-words text-xl font-bold sm:text-2xl">{textoPlanoEnriquecido(contenido.title)}</h1>
                </div>
              </div>
              <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ring-white/20 ${entregaActual ? 'bg-emerald-400/20 text-emerald-100' : 'bg-white/10 text-indigo-100'}`}>
                {entregaActual ? <Check className="h-3.5 w-3.5" /> : <PenLine className="h-3.5 w-3.5" />}
                {t(entregaActual ? 'workspace.status_submitted' : 'workspace.status_draft')}
              </span>
            </div>
            <div className="relative mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-white/15 pt-3 text-xs text-indigo-100">
              {contenido.due_at && <p className="flex items-center gap-1.5"><Clock3 className="h-3.5 w-3.5" />{t('workspace.due', { date: new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(contenido.due_at)) })}</p>}
              <p className="flex items-center gap-1.5"><FileText className="h-3.5 w-3.5" />{t('workspace.file_count', { count: archivosPdf.length })}</p>
              <p className="flex items-center gap-1.5"><History className="h-3.5 w-3.5" />{t('workspace.revision_short', { revision })}</p>
            </div>
          </header>
          {avisoPegado && puedeEditar && <p role="status" className="rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-800 dark:bg-amber-900/20 dark:text-amber-200">{t('workspace.paste_blocked')}</p>}
          <nav aria-label={t('workspace.panels')} className="flex gap-1 rounded-2xl bg-indigo-50 p-1 dark:bg-eduai-deep/40 lg:hidden">
            {([{ id: 'document', icon: FileText }, { id: 'answers', icon: PenLine }, { id: 'kora', icon: Sparkles }] as const).map(({ id, icon: Icon }) =>
              <button key={id} type="button" aria-pressed={panel === id} onClick={() => setPanel(id)}
                className={`flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 text-xs font-semibold transition ${panel === id ? 'bg-white text-indigo-700 shadow-sm dark:bg-eduai-surface dark:text-indigo-200' : 'text-gray-500 dark:text-gray-400'}`}>
                <Icon className="h-4 w-4 shrink-0" />{id === 'kora' ? 'Kora' : t(`workspace.${id === 'answers' ? 'editor_short' : 'document'}`)}
              </button>)}
          </nav>
          <div className="grid items-start gap-4 lg:grid-cols-2 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)_280px]">
            <section className={`${panel === 'document' ? '' : 'hidden'} min-w-0 overflow-hidden rounded-3xl border border-gray-100 bg-white shadow-sm dark:border-gray-700 dark:bg-eduai-surface lg:block`}>
              <div className="flex items-center gap-2 border-b border-gray-100 px-5 py-4 dark:border-gray-700">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-900/30"><FileText className="h-4 w-4" /></span>
                <h2 className="font-bold text-eduai-deep dark:text-white">{t('workspace.document')}</h2>
              </div>
              <div className="p-4">
              {!anotacionesDisponibles && <p role="status" className="mb-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-800">{t('workspace.pdf_setup')}</p>}
              {anotacionesSinArchivo.length > 0 && <div role="alert" className="mb-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
                <p>{t('workspace.pdf_missing_notes', { count: anotacionesSinArchivo.length })}</p>
                {edicionHabilitada && <button type="button" disabled={enviando || resolviendoConflicto} onClick={() => {
                  if (window.confirm(t('workspace.pdf_missing_confirm'))) {
                    setAnotaciones(actuales => actuales.filter(nota => archivosPdf.some(pdf => pdf.ruta === nota.file)))
                  }
                }} className="mt-2 font-semibold underline disabled:opacity-50">{t('workspace.pdf_remove_missing')}</button>}
              </div>}
              {contenido.instructions && <details className="mb-3 rounded-xl bg-blue-50/70 px-3 py-2.5 dark:bg-blue-950/30" open={archivosPdf.length === 0}>
                <summary className="cursor-pointer text-xs font-semibold text-blue-700 dark:text-blue-200">{t('workspace.instructions_label')}</summary>
                <p className="mt-3 max-h-60 overflow-auto whitespace-pre-wrap break-words text-sm leading-relaxed text-gray-600 dark:text-gray-300">{textoPlanoEnriquecido(contenido.instructions)}</p>
              </details>}
              {archivosPdf.length > 0 ? (
                <>
                  {archivosPdf.length > 1 && <label className="mt-4 block text-sm font-semibold text-gray-700 dark:text-gray-200">
                    {t('workspace.select_document')}
                    <select value={pdfSeleccionado} onChange={(event) => setPdfSeleccionado(event.target.value)} className="mt-2 w-full rounded-lg border border-gray-200 bg-white p-2 dark:border-gray-600 dark:bg-eduai-surface">
                      {archivosPdf.map((pdf) => <option key={pdf.ruta} value={pdf.ruta}>{pdf.nombre}</option>)}
                    </select>
                  </label>}
                  {pdfError ? <p role="alert" className="mt-4 text-sm text-red-700">{pdfError}</p> : pdfUrl
                    ? anotacionesDisponibles
                      ? <WorkspacePdfEditor url={pdfUrl} archivo={pdfSeleccionado} anotaciones={anotaciones} onChange={setAnotaciones} editable={Boolean(edicionHabilitada && !enviando && !resolviendoConflicto)} />
                      : <iframe title={t('workspace.document')} src={pdfUrl} className="h-[65vh] min-h-96 w-full rounded-xl border border-gray-200 dark:border-gray-700" />
                    : <p role="status" className="mt-4 text-sm text-gray-500">{t('workspace.loading_document')}</p>}
                </>
              ) : <div className="grid min-h-52 place-items-center rounded-2xl border border-dashed border-blue-100 bg-slate-50 p-5 text-center dark:border-gray-700 dark:bg-eduai-deep/30"><div><FileText className="mx-auto mb-3 h-9 w-9 text-blue-300" /><p className="text-sm text-gray-500 dark:text-gray-300">{t('workspace.no_pdf_short')}</p></div></div>}
              </div>
            </section>
            <div className={`${panel === 'answers' ? '' : 'hidden'} min-w-0 space-y-4 lg:block`}>
              <section className="overflow-hidden rounded-3xl border border-gray-100 bg-white shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-5 py-4 dark:border-gray-700">
                  <h2 className="flex items-center gap-2 font-bold text-eduai-deep dark:text-white"><span className="grid h-8 w-8 place-items-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-900/30"><PenLine className="h-4 w-4" /></span>{t(puedeEditar ? 'workspace.answers' : 'workspace.student_answers')}</h2>
                  {puedeEditar && <span role="status" className={`flex items-center gap-1 text-[11px] font-medium ${errorGuardado ? 'text-red-600' : !cambiosPendientes && !guardando ? 'text-emerald-600 dark:text-emerald-400' : 'text-gray-500'}`}>
                    {guardando ? <LoaderCircle className="h-3 w-3 animate-spin" /> : !cambiosPendientes && !errorGuardado ? <Check className="h-3 w-3" /> : null}
                    {t(errorGuardado ? 'workspace.unsaved' : guardando ? 'workspace.saving' : cambiosPendientes ? 'workspace.waiting' : 'workspace.saved')}
                  </span>}
                </div>
                <div className="p-4">
                {!puedeEditar && <p className="mb-2 text-xs text-gray-500">{t('workspace.read_only')}</p>}
                <textarea
                  aria-label={t('workspace.answers')}
                  value={texto}
                  onChange={(event) => setTexto(event.target.value)}
                  readOnly={!edicionHabilitada || enviando || resolviendoConflicto}
                  maxLength={50000}
                  rows={14}
                  className="min-h-80 w-full resize-y rounded-2xl border border-indigo-100 bg-slate-50/60 p-4 text-sm leading-7 text-gray-800 outline-none transition focus:border-indigo-400 focus:bg-white focus:ring-4 focus:ring-indigo-500/5 dark:border-gray-600 dark:bg-eduai-deep/20 dark:text-white dark:focus:bg-eduai-deep/30"
                  placeholder={t('workspace.answers_placeholder')}
                />
                <p className="mt-1 text-right text-[10px] tabular-nums text-gray-400">{t('workspace.character_count', { count: texto.length })} / 50 000</p>
                {errorGuardado && <div role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-200">
                  <p>{errorGuardado}</p>
                  {conflicto ? <div className="mt-2 flex flex-wrap gap-4">
                    <button type="button" disabled={resolviendoConflicto} onClick={() => void resolverConflicto(true)} className="font-semibold underline disabled:opacity-50">{t('workspace.conflict_keep')}</button>
                    <button type="button" disabled={resolviendoConflicto} onClick={() => void resolverConflicto(false)} className="font-semibold underline disabled:opacity-50">{t('workspace.conflict_reload')}</button>
                  </div> : <button type="button" onClick={() => setErrorGuardado('')} className="mt-2 font-semibold underline">{t('workspace.retry')}</button>}
                </div>}
                {fechaEntrega && <p className="mt-3 text-sm text-emerald-700 dark:text-emerald-300">{t('workspace.submitted', { date: new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(fechaEntrega)) })}</p>}
                {puedeEditar && !fechaEntrega && <p className="mt-3 text-sm text-gray-600 dark:text-gray-300">{t('workspace.edit_rules')}</p>}
                {puedeEditar && limiteEntrega && <p role="status" className="mt-3 text-sm text-indigo-700 dark:text-indigo-300">
                  {plazoTerminado ? t('workspace.edit_expired') : t('workspace.edit_remaining', {
                    count: 2 - limiteEntrega.edit_rounds,
                    date: new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: 'medium', timeStyle: 'short' })
                      .format(new Date(new Date(limiteEntrega.first_submitted_at).getTime() + 600000)),
                  })}
                </p>}
                {puedeEditar && limiteEntrega && !limiteEntrega.editing && !plazoTerminado && limiteEntrega.edit_rounds < 2 &&
                  <button type="button" disabled={iniciandoEdicion || !limiteVerificado}
                    onClick={() => void iniciarEdicion()} className="mt-3 rounded-xl bg-indigo-100 px-4 py-2 text-sm font-semibold text-indigo-700 disabled:opacity-50 dark:bg-indigo-900/40 dark:text-indigo-200">
                    {t(iniciandoEdicion ? 'workspace.saving' : 'workspace.edit_submission')}
                  </button>}
                {rutaEntrega?.includes('/workspace/') && (
                  <>
                    <button type="button" onClick={() => setMostrarEntrega((actual) => !actual)} aria-expanded={mostrarEntrega} className="mt-3 block text-sm font-semibold text-eduai-primary hover:underline">
                      {t(mostrarEntrega ? 'workspace.hide_submission' : 'workspace.view_submission')}
                    </button>
                    {mostrarEntrega && (errorVistaEntrega
                      ? <p role="alert" className="mt-3 text-sm text-red-700">{errorVistaEntrega}</p>
                      : entregaUrl
                        ? <iframe title={t('workspace.view_submission')} src={entregaUrl} className="mt-3 h-96 w-full rounded-xl border border-gray-200" />
                        : <p role="status" className="mt-3 text-sm text-gray-500">{t('workspace.loading_document')}</p>)}
                  </>
                )}
                {puedeEditar && <>
                  {errorEntrega && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-200">{errorEntrega}</p>}
                  <button
                    type="button"
                    onClick={() => void entregar()}
                    disabled={!edicionHabilitada || enviando || guardando || Boolean(errorGuardado) || cambiosPendientes || !tieneRespuesta || Boolean(limiteEntrega && entregaActual && !limiteEntrega.editing)}
                    className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-3 text-sm font-semibold text-white shadow-md shadow-indigo-500/15 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
                  >
                    {enviando ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    {t(enviando ? 'workspace.submitting' : 'workspace.submit')}
                  </button>
                </>}
                </div>
              </section>
              <details open={rol === 'teacher' || Boolean(revisionEntrega)} className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
                <summary className="cursor-pointer text-sm font-bold text-eduai-deep dark:text-white">{t('workspace.grade_title')}</summary>
                <div className="mt-3">
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{t('workspace.grade_integrated')}</p>
                {revisionEntrega && revisionEntrega.submission_path === rutaEntrega ? (
                  <div className="mt-3 rounded-xl bg-blue-50 p-3 dark:bg-blue-900/20">
                    <p className="font-bold text-eduai-deep dark:text-white">{revisionEntrega.score === null ? t('workspace.grade_removed') : t('workspace.grade_value', { score: revisionEntrega.score })}</p>
                    {revisionEntrega.feedback && <p className="mt-2 whitespace-pre-wrap break-words text-sm text-gray-700 dark:text-gray-200">{revisionEntrega.feedback}</p>}
                  </div>
                ) : <p className="mt-3 text-sm text-gray-500">{t(revisionEntrega && fechaEntrega ? 'workspace.grade_previous' : 'workspace.grade_pending')}</p>}
                {rol === 'teacher' && rutaEntrega?.includes('/workspace/') && (
                  <form onSubmit={(event) => void guardarCalificacion(event)} className="mt-4 space-y-3">
                    <label className="block text-sm font-semibold text-gray-700 dark:text-gray-200">
                      {t('workspace.grade_label')}
                      <input type="number" min="0" max="20" step="1" required value={nota} onChange={(event) => setNota(event.target.value)} className="mt-1 block w-28 rounded-lg border border-gray-200 bg-white px-3 py-2 dark:border-gray-600 dark:bg-eduai-surface" />
                    </label>
                    <label className="block text-sm font-semibold text-gray-700 dark:text-gray-200">
                      {t('workspace.feedback_label')}
                      <textarea value={comentario} onChange={(event) => setComentario(event.target.value)} maxLength={2000} rows={3} className="mt-1 block w-full rounded-lg border border-gray-200 bg-white px-3 py-2 dark:border-gray-600 dark:bg-eduai-surface" />
                    </label>
                    {errorNota && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{errorNota}</p>}
                    <button type="submit" disabled={guardandoNota} className="rounded-xl bg-eduai-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{t(guardandoNota ? 'workspace.saving' : 'workspace.save_grade')}</button>
                  </form>
                )}
                </div>
              </details>
              <details className="group rounded-2xl border border-gray-100 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
                <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-bold text-eduai-deep dark:text-white"><History className="h-4 w-4 text-indigo-500" />{t('workspace.history')}<span className="rounded-md bg-indigo-50 px-1.5 text-xs text-indigo-500 dark:bg-indigo-950/30">{versiones.length}</span><ChevronDown className="ml-auto h-4 w-4 text-gray-400 transition group-open:rotate-180" /></summary>
                {versiones.length === 0 ? <p className="mt-3 text-sm text-gray-500">{t('workspace.no_versions')}</p> : (
                  <ul className="mt-3 max-h-80 space-y-2 overflow-auto">
                    {versiones.map((version) => (
                      <li key={version.revision} className="rounded-lg bg-gray-50 p-3 dark:bg-eduai-deep/30">
                        <button type="button" onClick={() => setVersionAbierta(versionAbierta === version.revision ? null : version.revision)} aria-expanded={versionAbierta === version.revision} className="text-left text-sm font-semibold text-eduai-primary">
                          {t('workspace.version', { revision: version.revision, date: new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(version.created_at)) })}
                        </button>
                        {versionAbierta === version.revision && <div className="mt-2 text-sm text-gray-700 dark:text-gray-200">
                          <p className="whitespace-pre-wrap break-words">{version.answer_text || t('workspace.empty_version')}</p>
                          {version.annotations?.filter(nota => nota.text.trim()).map(nota => <p key={nota.id} className="mt-1 break-words">{t('workspace.pdf_history_answer', { page: nota.page, text: nota.text })}</p>)}
                        </div>}
                      </li>
                    ))}
                  </ul>
                )}
              </details>
            </div>
            <div className={`${panel === 'kora' ? '' : 'hidden'} min-w-0 lg:col-span-2 lg:block xl:col-span-1`}>
              {contentId && estudianteId && <WorkspaceKora key={`${contentId}-${estudianteId}`} contentId={contentId} studentId={estudianteId} teacher={rol === 'teacher'} />}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
