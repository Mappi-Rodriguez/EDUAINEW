
import './Asistente.css'
// src/pages/Asistente.tsx
import { Fragment, useEffect, useRef, useState } from 'react'
import { Send, Bot, User, Sparkles, Plus, Trash2, Paperclip, FileText, X } from 'lucide-react'
import { obtenerRespuestaKora } from '../services/KoraAI'
import type { KoraMessage } from '../services/KoraAI'
import { useAuth } from '../contexts/AuthContext'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { extraerTextoDeDocumento } from '../services/Documentos'
import { cargarMaterialesKora, type MaterialKora } from '../services/MaterialesKora'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

const CLASES_KORA = [
  { grado: '9th', seccion: 'Thinkers — Biología', etiqueta: '9th Thinkers — Biología' },
  { grado: '8th', seccion: 'Reflective — Matemática', etiqueta: '8th Reflective — Matemática' },
  { grado: '9th', seccion: 'Communicators — Física', etiqueta: '9th Communicators — Física' },
]

interface DocumentoAdjunto {
  nombre: string
  contenido: string
}

function TextoKora({ texto }: { texto: string }) {
  return (
    <>
      {texto.split('\n').map((linea, lineaIndice) => {
        const limpia = linea.replace(/^[-*]\s+/, '')
        const esLista = /^[-*]\s+/.test(linea)
        const partes = limpia.split(/(\*\*[^*]+\*\*)/g)

        return (
          <Fragment key={lineaIndice}>
            {lineaIndice > 0 && <br />}
            {esLista && <span>• </span>}
            {partes.map((parte, parteIndice) => {
              if (parte.startsWith('**') && parte.endsWith('**')) {
                return <strong key={parteIndice}>{parte.slice(2, -2)}</strong>
              }

              return parte.split(/(https?:\/\/[^\s]+)/g).map((segmento, segmentoIndice) =>
                /^https?:\/\//.test(segmento)
                  ? (
                    <a
                      key={`${parteIndice}-${segmentoIndice}`}
                      href={segmento}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline underline-offset-2"
                    >
                      {segmento}
                    </a>
                  )
                  : <Fragment key={`${parteIndice}-${segmentoIndice}`}>{segmento}</Fragment>
              )
            })}
          </Fragment>
        )
      })}
    </>
  )
}

interface Mensaje {
  id: number
  texto: string
  esUsuario: boolean
}

interface Hilo {
  id: number
  titulo: string
  mensajes: Mensaje[]
}

const mensajeInicial = (welcome: string): Mensaje[] => [
  {
    id: 1,
    texto: welcome,
    esUsuario: false,
  },
]

const crearHilo = (id: number, welcome: string): Hilo => ({
  id,
  titulo: 'Nueva conversación',
  mensajes: mensajeInicial(welcome),
})

export default function Asistente() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const [mensaje, setMensaje] = useState('')
  const [documento, setDocumento] = useState<DocumentoAdjunto | null>(null)
  const [cargandoDocumento, setCargandoDocumento] = useState(false)
  const [claseMaterialSeleccionada, setClaseMaterialSeleccionada] = useState('9th|Thinkers — Biología')
  const [materialClase, setMaterialClase] = useState<{ id: string; titulo: string; contenido: string } | null>(null)
  const [materialesClaseEstudiante, setMaterialesClaseEstudiante] = useState<MaterialKora[]>([])
  const [archivosClaseNoDisponibles, setArchivosClaseNoDisponibles] = useState<string[]>([])
  const [fuentesClaseNoDisponibles, setFuentesClaseNoDisponibles] = useState<string[]>([])
  const [estadoMaterial, setEstadoMaterial] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [cargando, setCargando] = useState(false)
  const [errorHistorial, setErrorHistorial] = useState('')
  const [hilos, setHilos] = useState<Hilo[]>(() => {
    try {
      const guardados = localStorage.getItem('eduai_asistente_hilos')
      if (guardados) return JSON.parse(guardados) as Hilo[]
    } catch {
      // Si los datos están dañados, se inicia una conversación nueva.
    }
    return [crearHilo(Date.now(), t(user?.rol === 'teacher' ? 'assistant.teacher_welcome' : 'assistant.student_welcome'))]
  })
  const [hiloActivoId, setHiloActivoId] = useState<number>(() => {
    const guardado = localStorage.getItem('eduai_asistente_hilo_activo')
    return guardado ? Number(guardado) : 0
  })

  useEffect(() => {
    if (hilos.length > 0 && !hilos.some((hilo) => hilo.id === hiloActivoId)) {
      setHiloActivoId(hilos[0].id)
    }
  }, [hilos, hiloActivoId])

  useEffect(() => {
    localStorage.setItem('eduai_asistente_hilos', JSON.stringify(hilos))
  }, [hilos])

  useEffect(() => {
    localStorage.setItem('eduai_asistente_hilo_activo', String(hiloActivoId))
  }, [hiloActivoId])

  const hiloActivo = hilos.find((hilo) => hilo.id === hiloActivoId) || hilos[0]
  const mensajes = hiloActivo?.mensajes || mensajeInicial(t(user?.rol === 'teacher' ? 'assistant.teacher_welcome' : 'assistant.student_welcome'))

  useEffect(() => {
    let cancelado = false
    if (!user) return

    const cargarMaterial = async () => {
      setMaterialClase(null)
      setMaterialesClaseEstudiante([])
      setArchivosClaseNoDisponibles([])
      setFuentesClaseNoDisponibles([])
      setEstadoMaterial('')

      if (!isSupabaseConfigured) {
        setEstadoMaterial(t('materials.unconfigured'))
        return
      }

      if (user.rol === 'student') {
        if (!user.grado || !user.seccion) {
          setEstadoMaterial(t('assistant.no_class'))
          return
        }

        try {
          const resultado = await cargarMaterialesKora(user.grado, user.seccion)
          if (cancelado) return
          setMaterialesClaseEstudiante(resultado.materiales)
          setArchivosClaseNoDisponibles(resultado.archivosNoDisponibles)
          setFuentesClaseNoDisponibles(resultado.fuentesNoDisponibles)
          setEstadoMaterial(resultado.materiales.length === 0 ? t('assistant.no_material') : '')
        } catch (error) {
          if (!cancelado) {
            setEstadoMaterial(`${t('assistant.material_error')}: ${error instanceof Error ? error.message : t('assistant.material_error')}`)
          }
        }
        return
      }

      let grado = user.grado || ''
      let seccion = user.seccion || ''
      if (user.rol === 'teacher') [grado, seccion] = claseMaterialSeleccionada.split('|')
      if (!grado || !seccion) {
        setEstadoMaterial(t('assistant.no_class'))
        return
      }

      const { data, error } = await supabase
        .from('class_lesson_materials')
        .select('id,title,source_filename,extracted_text,created_at')
        .eq('class_grade', grado)
        .eq('class_section', seccion)
        .eq('is_active', true)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()

      if (cancelado) return
      if (error) {
        setEstadoMaterial(`${t('assistant.material_error')}: ${error.message}`)
        return
      }

      setMaterialClase(data ? {
        id: data.id,
        titulo: data.title || data.source_filename,
        contenido: data.extracted_text,
      } : null)
      setEstadoMaterial(data ? '' : t('assistant.no_material'))
    }

    void cargarMaterial()
    return () => { cancelado = true }
  }, [user, claseMaterialSeleccionada, t])

  const enviarMensaje = async (e: React.FormEvent) => {
    e.preventDefault()
    if ((!mensaje.trim() && !documento) || cargando) return

    const textoUsuario = mensaje.trim() || t('assistant.document_prompt')
    const textoEnviado = documento
      ? `${textoUsuario}\n\nDOCUMENTO ADJUNTO: ${documento.nombre}\n${documento.contenido}`
      : textoUsuario

    const nuevoMensaje: Mensaje = {
      id: Date.now(),
      texto: documento ? `${textoUsuario}\n📎 ${documento.nombre}` : textoUsuario,
      esUsuario: true,
    }

    setHilos((prev) =>
      prev.map((hilo) => {
        if (hilo.id === hiloActivoId) {
          return {
            ...hilo,
            mensajes: [...hilo.mensajes, nuevoMensaje],
          }
        }
        return hilo
      })
    )
    setMensaje('')
    setCargando(true)

    try {
      const historialKora: KoraMessage[] = hiloActivo.mensajes
        .filter((item) => item.id !== 1)
        .map((item) => ({
          role: item.esUsuario ? 'user' : 'assistant',
          content: item.texto,
        }))

      const respuestaIA = await obtenerRespuestaKora(textoEnviado, {
        salon: user?.rol === 'student' ? 'Aula virtual EDUAI' : user?.grado || 'Aula virtual EDUAI',
        curso: user?.rol === 'student' ? 'Tutoría de aprendizaje' : user?.seccion || 'Asistente de educación',
        tema: hiloActivo.titulo === 'Nueva conversación' ? undefined : hiloActivo.titulo,
        rol: user?.rol,
        materialesClase: user?.rol === 'student' ? materialesClaseEstudiante : undefined,
        materialClase: materialClase ? {
          titulo: materialClase.titulo,
          contenido: materialClase.contenido,
        } : null,
      }, historialKora)

      setHilos((prev) =>
        prev.map((hilo) =>
          hilo.id === hiloActivoId && hilo.titulo === 'Nueva conversación'
            ? { ...hilo, titulo: textoUsuario.slice(0, 42) }
            : hilo
        )
      )

      setHilos((prev) =>
        prev.map((hilo) => {
          if (hilo.id === hiloActivoId) {
            return {
              ...hilo,
              mensajes: [
                ...hilo.mensajes,
                {
                  id: Date.now() + 1,
                  texto: respuestaIA,
                  esUsuario: false,
                },
              ],
            }
          }
          return hilo
        })
      )
    } catch {
      setHilos((prev) =>
        prev.map((hilo) => {
          if (hilo.id === hiloActivoId) {
            return {
              ...hilo,
              mensajes: [
                ...hilo.mensajes,
                {
                  id: Date.now() + 1,
                  texto: t('assistant.connection_error'),
                  esUsuario: false,
                },
              ],
            }
          }
          return hilo
        })
      )
    } finally {
      setCargando(false)
      setDocumento(null)
    }
  }

  const crearNuevoHilo = () => {
    const nuevoId = Date.now()
    const nuevoHilo = crearHilo(nuevoId, t(user?.rol === 'teacher' ? 'assistant.teacher_welcome' : 'assistant.student_welcome'))
    setHilos((prev) => [...prev, nuevoHilo])
    setHiloActivoId(nuevoHilo.id)
    localStorage.setItem('eduai_asistente_hilos', JSON.stringify([...hilos, nuevoHilo]))
  }

  const eliminarHilo = (id: number) => {
    const hilosActualizados = hilos.filter((hilo) => hilo.id !== id)

    if (hilosActualizados.length === 0) {
      const nuevoHilo = crearHilo(Date.now(), t(user?.rol === 'teacher' ? 'assistant.teacher_welcome' : 'assistant.student_welcome'))
      setHilos([nuevoHilo])
      setHiloActivoId(nuevoHilo.id)
      return
    }

    setHilos(hilosActualizados)
    if (hiloActivoId === id) {
      setHiloActivoId(hilosActualizados[0].id)
    }
  }

  const eliminarTodosLosHilos = () => {
    if (cargando || !window.confirm(t('assistant.confirm_clear_all'))) return
    const nuevoHilo = crearHilo(Date.now(), t(user?.rol === 'teacher' ? 'assistant.teacher_welcome' : 'assistant.student_welcome'))
    try {
      localStorage.setItem('eduai_asistente_hilos', JSON.stringify([nuevoHilo]))
      localStorage.setItem('eduai_asistente_hilo_activo', String(nuevoHilo.id))
      setHilos([nuevoHilo])
      setHiloActivoId(nuevoHilo.id)
      setMensaje('')
      setDocumento(null)
      setErrorHistorial('')
    } catch (error) {
      console.error('No se pudo borrar el historial de Kora:', error)
      setErrorHistorial(t('assistant.clear_all_error'))
    }
  }

  const manejarDocumento = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const archivo = event.target.files?.[0]
    if (!archivo) return

    const extension = archivo.name.split('.').pop()?.toLowerCase()
    if (!['txt', 'md', 'csv', 'json', 'pdf', 'docx'].includes(extension || '')) {
      setEstadoMaterial(t('assistant.invalid_format'))
      event.target.value = ''
      return
    }

    if (archivo.size > 10_000_000) {
      setEstadoMaterial(t('assistant.file_too_large'))
      event.target.value = ''
      return
    }

    setCargandoDocumento(true)
    setEstadoMaterial('')
    try {
      const contenido = await extraerTextoDeDocumento(archivo)
      if (!contenido.trim()) {
        setEstadoMaterial(t('assistant.extract_error'))
        return
      }
      setDocumento({ nombre: archivo.name, contenido: contenido.slice(0, 80_000) })
    } catch (error) {
      setEstadoMaterial(error instanceof Error ? error.message : t('assistant.read_error'))
    } finally {
      setCargandoDocumento(false)
      event.target.value = ''
    }
  }

  return (
<div className="kora-chat max-w-6xl mx-auto h-[calc(100vh-140px)] grid grid-cols-[260px_minmax(0,1fr)] gap-4">
      {/* Historial visible de conversaciones */}
      <aside className="bg-white dark:bg-eduai-surface border border-gray-200 dark:border-gray-700 rounded-2xl flex flex-col overflow-hidden">
        <div className="p-4 border-b border-gray-200 dark:border-gray-700">
          <button
            type="button"
            onClick={crearNuevoHilo}
            className="w-full flex items-center justify-center gap-2 bg-eduai-primary text-white px-4 py-3 rounded-xl font-medium hover:opacity-90"
          >
            <Plus className="w-5 h-5" />
            {t('assistant.create_conversation')}
          </button>
          <button
            type="button"
            onClick={eliminarTodosLosHilos}
            disabled={cargando}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-red-200 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-900/20"
          >
            <Trash2 className="h-4 w-4" /> {t('assistant.clear_all')}
          </button>
          {errorHistorial && <p role="alert" className="mt-2 text-xs text-red-600 dark:text-red-300">{errorHistorial}</p>}
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {[...hilos].reverse().map((hilo) => (
            <div
              key={hilo.id}
              className={`group flex items-center gap-1 rounded-xl transition ${hilo.id === hiloActivoId ? 'bg-eduai-primary/10' : 'hover:bg-gray-50 dark:hover:bg-eduai-deep/30'}`}
            >
              <button
                type="button"
                onClick={() => setHiloActivoId(hilo.id)}
                className="flex-1 text-left px-3 py-3"
              >
                <p className="text-sm font-semibold text-eduai-deep dark:text-white truncate">{hilo.titulo === 'Nueva conversación' ? t('assistant.new_conversation') : hilo.titulo}</p>
                <p className="text-xs text-gray-400 mt-1">
                  {t('assistant.message', { count: hilo.mensajes.length - 1 })}
                </p>
              </button>
              <button
                type="button"
                onClick={() => eliminarHilo(hilo.id)}
                aria-label={t('assistant.delete_named', { title: hilo.titulo === 'Nueva conversación' ? t('assistant.new_conversation') : hilo.titulo })}
                title={t('assistant.delete_conversation')}
                className="mr-2 p-2 rounded-lg text-gray-500 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      </aside>

      {/* Conversación activa */}
      <div className="flex flex-col min-w-0">
        <div className="bg-gradient-to-r from-eduai-primary to-eduai-lavender rounded-t-2xl p-5 text-white flex items-center gap-4">
          <div className="w-12 h-12 bg-eduai-primary rounded-full flex items-center justify-center">
            <Bot className="w-7 h-7 text-white" />
          </div>
          <div>
<h1 className="kora-title">
  KORA <span>AI</span>
</h1>
            {user?.rol !== 'student' && (
              <p className="text-blue-100 flex items-center gap-2 text-sm">
                <Sparkles className="w-4 h-4" />
                {t('assistant.subtitle')}
              </p>
            )}
          </div>
        </div>

        {(user?.rol === 'teacher' || (user?.rol === 'student' && (materialesClaseEstudiante.length === 0 || archivosClaseNoDisponibles.length > 0 || fuentesClaseNoDisponibles.length > 0))) && (
        <section className="border-x border-gray-200 dark:border-gray-700 bg-white dark:bg-eduai-surface px-5 py-3">
          {user?.rol === 'teacher' ? (
            <div className="flex flex-wrap items-center gap-3">
              <label className="text-sm font-semibold text-eduai-deep dark:text-white">{t('assistant.class_material')}</label>
              <select
                value={claseMaterialSeleccionada}
                onChange={(event) => setClaseMaterialSeleccionada(event.target.value)}
                className="min-w-52 flex-1 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm dark:border-gray-600 dark:bg-eduai-deep/30 dark:text-white"
              >
                {CLASES_KORA.map((clase) => (
                  <option key={clase.etiqueta} value={`${clase.grado}|${clase.seccion}`}>{clase.etiqueta}</option>
                ))}
              </select>
              <Link to="/materiales" className="rounded-lg bg-eduai-primary px-3 py-2 text-sm font-semibold text-white hover:opacity-90">
                {t('assistant.manage_materials')}
              </Link>
              {materialClase && <p className="text-xs text-gray-500 dark:text-gray-400">{t('assistant.active_material')} {materialClase.titulo}</p>}
              {estadoMaterial && <p className="w-full text-xs text-gray-500 dark:text-gray-400">{estadoMaterial}</p>}
            </div>
          ) : user?.rol === 'student' ? (
            <div className="space-y-1 text-sm text-gray-600 dark:text-gray-300">
              {materialesClaseEstudiante.length === 0 && (
                <p className="flex items-start gap-2">
                  <FileText className="h-4 w-4 flex-shrink-0 text-eduai-primary" />
                  <span>{estadoMaterial || t('assistant.material_when_published')}</span>
                </p>
              )}
              {archivosClaseNoDisponibles.length > 0 && (
                <p className="pl-6 text-xs text-amber-700 dark:text-amber-300">
                  {t('assistant.unavailable_class_files', { files: archivosClaseNoDisponibles.join(', ') })}
                </p>
              )}
              {fuentesClaseNoDisponibles.length > 0 && (
                <p className="pl-6 text-xs text-amber-700 dark:text-amber-300">
                  {t('assistant.unavailable_class_sources', { sources: fuentesClaseNoDisponibles.join(', ') })}
                </p>
              )}
            </div>
          ) : null}
        </section>
        )}

        <div className="flex-1 bg-white dark:bg-eduai-surface border-x border-gray-200 dark:border-gray-700 p-6 overflow-y-auto space-y-4">
          {mensajes.map((msg) => (
            <div key={msg.id} className={`flex gap-3 ${msg.esUsuario ? 'justify-end' : 'justify-start'}`}>
              {!msg.esUsuario && (
                <div className="w-8 h-8 bg-eduai-primary rounded-full flex items-center justify-center flex-shrink-0">
                  <Bot className="w-5 h-5 text-white" />
                </div>
              )}
              <div className={`max-w-[75%] px-4 py-3 rounded-2xl whitespace-pre-line ${msg.esUsuario ? 'bg-eduai-primary text-white rounded-br-md' : 'bg-gray-100 dark:bg-eduai-deep/30 text-eduai-deep dark:text-white rounded-bl-md'}`}>
                <p className="text-sm leading-relaxed"><TextoKora texto={msg.id === 1 && !msg.esUsuario ? t(user?.rol === 'teacher' ? 'assistant.teacher_welcome' : 'assistant.student_welcome') : msg.texto} /></p>
              </div>
              {msg.esUsuario && (
                <div className="w-8 h-8 bg-eduai-lavender rounded-full flex items-center justify-center flex-shrink-0">
                  <User className="w-5 h-5 text-white" />
                </div>
              )}
            </div>
          ))}

          {cargando && (
            <div className="flex gap-3 justify-start">
              <div className="w-8 h-8 bg-eduai-primary rounded-full flex items-center justify-center">
                <Bot className="w-5 h-5 text-white" />
              </div>
              <div className="px-4 py-3 rounded-2xl bg-gray-100 dark:bg-eduai-deep/30 text-sm text-gray-500 animate-pulse">
                {t('assistant.thinking')}
              </div>
            </div>
          )}
        </div>

        <form onSubmit={enviarMensaje} className="bg-white dark:bg-eduai-surface border border-gray-200 dark:border-gray-700 rounded-b-2xl p-4">
          {documento && (
            <div className="mb-3 flex items-center justify-between rounded-lg bg-blue-50 dark:bg-blue-900/20 px-3 py-2 text-sm text-blue-700 dark:text-blue-200">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="w-4 h-4 flex-shrink-0" />
                <span className="truncate">{documento.nombre}</span>
              </div>
              <button type="button" onClick={() => setDocumento(null)} title={t('assistant.remove_document')} aria-label={t('assistant.remove_document')} className="p-1 hover:bg-blue-100 dark:hover:bg-blue-900/40 rounded">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
          <div className="flex gap-3">
          <input ref={fileInputRef} type="file" accept=".txt,.md,.csv,.json,.pdf,.docx,text/plain,text/csv,application/json,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={manejarDocumento} className="hidden" />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={cargando || cargandoDocumento}
            title={t('assistant.attach_document')}
            aria-label={t('assistant.attach_document')}
            className="px-3 py-3 border border-gray-200 dark:border-gray-600 rounded-lg text-gray-500 hover:bg-gray-50 dark:hover:bg-eduai-deep/30 disabled:opacity-60"
          >
            <Paperclip className="w-5 h-5" />
          </button>
          <input
            type="text"
            value={mensaje}
            onChange={(e) => setMensaje(e.target.value)}
            disabled={cargando}
            placeholder={t('assistant.question_placeholder')}
            className="flex-1 px-4 py-3 bg-gray-50 dark:bg-eduai-deep/30 border border-gray-200 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-eduai-primary dark:text-white disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={cargando || (!mensaje.trim() && !documento)}
            className="bg-gradient-to-r from-eduai-primary to-eduai-lavender text-white px-6 py-3 rounded-lg font-medium hover:shadow-lg transition-all flex items-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <Send className="w-4 h-4" />
            {t('assistant.send')}
          </button>
          </div>
        </form>
      </div>
    </div>
  )
}