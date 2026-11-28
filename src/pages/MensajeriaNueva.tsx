
import './MensajeriaNueva.css'
import { useEffect, useRef, useState } from 'react'
import { LoaderCircle, Mail, Paperclip, PenLine, Search, Send, Trash2, X, UsersRound } from 'lucide-react'
import { supabase, isSupabaseConfigured } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { useTranslation } from 'react-i18next'
import { useUnreadMessages } from '../contexts/UnreadMessagesContext'

interface Perfil {
  id: string
  email: string
  first_name: string
  last_name: string
  role: 'student' | 'teacher' | 'admin'
  grade?: string
  section?: string
}

interface Conversacion {
  id: string
  groupTitle?: string | null
  participantes: Perfil[]
  ultimoMensaje?: string
  ultimaHora?: string
}

interface Mensaje {
  id: string
  sender_id: string
  content: string
  created_at: string
  document_id?: string | null
}

const compareMessages = (a: Mensaje, b: Mensaje) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)

export default function MensajeriaNueva() {
  const { t, i18n } = useTranslation()
  const { user } = useAuth()
  const { counts: unreadCounts, total: unreadTotal, error: unreadError, markRead, refresh: refreshUnread } = useUnreadMessages()
  const [perfiles, setPerfiles] = useState<Perfil[]>([])
  const [conversaciones, setConversaciones] = useState<Conversacion[]>([])
  const [busqueda, setBusqueda] = useState('')
  const [modoRedactar, setModoRedactar] = useState(false)
  const [destinatarioId, setDestinatarioId] = useState('')
  const [conversacionId, setConversacionId] = useState<string | null>(null)
  const [mensajes, setMensajes] = useState<Mensaje[]>([])
  const [texto, setTexto] = useState('')
  const [archivo, setArchivo] = useState<File | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [descargandoDocumentoId, setDescargandoDocumentoId] = useState<string | null>(null)
  const [estadoEnvio, setEstadoEnvio] = useState('')
  const [mostrarGrupo, setMostrarGrupo] = useState(false)
  const [nombreGrupo, setNombreGrupo] = useState('')
  const [companeros, setCompaneros] = useState<Perfil[]>([])
  const [miembrosGrupo, setMiembrosGrupo] = useState<string[]>([])
  const [creandoGrupo, setCreandoGrupo] = useState(false)
  const [errorGrupo, setErrorGrupo] = useState('')
  const [cargandoCompaneros, setCargandoCompaneros] = useState(false)
  const [revisionLista, setRevisionLista] = useState(0)
  const archivoRef = useRef<HTMLInputElement>(null)
  const lastRead = useRef('')

  const nombrePerfil = (perfil: Perfil) =>
    `${perfil.first_name || ''} ${perfil.last_name || ''}`.trim() || perfil.email

  useEffect(() => {
    if (!isSupabaseConfigured || !user) return
    let live = true

    const cargar = async () => {
      let consultaPerfiles = supabase
        .from('profiles')
        .select('id,email,first_name,last_name,role,grade,section')
        .neq('id', user.id)
      if (user.rol === 'student') consultaPerfiles = consultaPerfiles.eq('role', 'teacher')
      const { data: todos, error: errorPerfiles } = await consultaPerfiles
      if (!live) return
      if (errorPerfiles) { setEstadoEnvio(errorPerfiles.message); return }

      const usuarios = (todos || []) as Perfil[]
      setPerfiles(usuarios)

      const { data: participaciones, error: errorParticipaciones } = await supabase
        .from('direct_participants')
        .select('conversation_id')
        .eq('user_id', user.id)

      if (!live) return
      if (errorParticipaciones) { setEstadoEnvio(errorParticipaciones.message); return }
      const ids = [...new Set((participaciones || []).map((item) => item.conversation_id as string))]
      if (ids.length === 0) {
        setConversaciones([])
        return
      }

      const conversacionesCargadas: Conversacion[] = []
      const { data: detalles, error: errorDetalles } = await supabase.from('direct_conversations').select('id,group_title').in('id', ids)
      if (!live) return
      if (errorDetalles) setEstadoEnvio(t('messages.group_setup'))
      for (const id of ids) {
        const { data: participantes, error: errorMiembros } = await supabase
          .from('direct_participants')
          .select('user_id')
          .eq('conversation_id', id)

        if (!live) return
        if (errorMiembros) { setEstadoEnvio(errorMiembros.message); continue }
        const idsParticipantes = (participantes || []).map((item) => item.user_id as string).filter((uid) => uid !== user.id)
        const { data: participantesPerfil, error: errorParticipantesPerfil } = await supabase.from('profiles')
          .select('id,email,first_name,last_name,role,grade,section').in('id', idsParticipantes)
        if (!live) return
        if (errorParticipantesPerfil) { setEstadoEnvio(errorParticipantesPerfil.message); continue }
        const otros = (participantesPerfil || []) as Perfil[]
        if (otros.length === 0) continue

        const { data: ultimo } = await supabase
          .from('direct_messages')
          .select('content,created_at')
          .eq('conversation_id', id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle()

        if (!live) return
        conversacionesCargadas.push({
          id,
          groupTitle: detalles?.find((detalle) => detalle.id === id)?.group_title,
          participantes: otros,
          ultimoMensaje: ultimo?.content,
          ultimaHora: ultimo?.created_at,
        })
      }

      conversacionesCargadas.sort((a, b) =>
        (b.ultimaHora || '').localeCompare(a.ultimaHora || '')
      )
      setConversaciones(conversacionesCargadas)
    }

    void cargar()
    return () => { live = false }
  }, [user, revisionLista, t, unreadCounts])

  const abrirConversacion = (id: string) => {
    if (id === conversacionId) return
    setModoRedactar(false)
    setConversacionId(id)
    setMensajes([])
    const conversacion = conversaciones.find((item) => item.id === id)
    if (conversacion?.participantes[0]) {
      setDestinatarioId(conversacion.participantes[0].id)
    }
  }

  useEffect(() => {
    if (!conversacionId) return
    let live = true

    const canal = supabase
      .channel(`mensajeria-${conversacionId}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'direct_messages',
        filter: `conversation_id=eq.${conversacionId}`,
      }, (payload) => {
        if (!live) return
        const nuevo = payload.new as Mensaje
        setMensajes((anteriores) => {
          if (anteriores.some((mensaje) => mensaje.id === nuevo.id)) return anteriores
          return [...anteriores, nuevo].sort(compareMessages)
        })
        setConversaciones((anteriores) => anteriores
          .map((conversacion) => conversacion.id === conversacionId
            ? { ...conversacion, ultimoMensaje: nuevo.content, ultimaHora: nuevo.created_at }
            : conversacion)
          .sort((a, b) => (b.ultimaHora || '').localeCompare(a.ultimaHora || '')))
      })
      .subscribe()

    return () => { live = false; void supabase.removeChannel(canal) }
  }, [conversacionId])

  useEffect(() => {
    if (!conversacionId) return
    let live = true
    const update = async () => {
      if (document.visibilityState !== 'visible') return
      const { data, error } = await supabase.from('direct_messages')
        .select('id,sender_id,content,created_at,document_id').eq('conversation_id', conversacionId)
        .order('created_at', { ascending: true }).order('id', { ascending: true })
      if (!live) return
      if (error) setEstadoEnvio(error.message)
      else setMensajes(previous => [...new Map([...previous, ...(data || []) as Mensaje[]].map(message => [message.id, message])).values()]
        .sort(compareMessages))
    }
    void update()
    const timer = window.setInterval(() => void update(), 10000)
    window.addEventListener('focus', update)
    return () => { live = false; window.clearInterval(timer); window.removeEventListener('focus', update) }
  }, [conversacionId])

  useEffect(() => {
    const latest = mensajes.at(-1)
    if (!conversacionId || !latest) return
    let live = true
    const key = `${conversacionId}:${latest.id}`
    const read = () => {
      if (!live || document.visibilityState !== 'visible' || !document.hasFocus() || lastRead.current === key) return
      lastRead.current = key
      void markRead(conversacionId, latest.id).then(saved => { if (!saved && lastRead.current === key) lastRead.current = '' })
    }
    read()
    window.addEventListener('focus', read)
    document.addEventListener('visibilitychange', read)
    return () => { live = false; window.removeEventListener('focus', read); document.removeEventListener('visibilitychange', read) }
  }, [conversacionId, mensajes, markRead])

  const buscarConversacionExistente = async (otroId: string) => {
    return conversaciones.find((item) => !item.groupTitle && item.participantes.length === 1 && item.participantes[0].id === otroId)?.id || null
  }

  const crearConversacion = async (otroId: string) => {
    if (!user) return null
    const destinatario = perfiles.find((perfil) => perfil.id === otroId)
    if (user.rol === 'student' && destinatario?.role !== 'teacher') {
      setEstadoEnvio(t('messages.students_only_message_teachers'))
      return null
    }

    const existente = await buscarConversacionExistente(otroId)
    if (existente) return existente

    const { data, error } = await supabase
      .rpc('create_direct_conversation', { other_user_id: otroId })

    if (error) {
      console.error(error)
      setEstadoEnvio(error.message)
      return null
    }

    return data as string
  }

  const iniciarRedaccion = () => {
    setModoRedactar(true)
    setConversacionId(null)
    setMensajes([])
    setDestinatarioId(perfiles[0]?.id || '')
  }

  const seleccionarPerfil = (perfil: Perfil) => {
    if (user?.rol === 'student' && perfil.role !== 'teacher') return
    const conversacion = conversaciones.find((item) =>
      !item.groupTitle && item.participantes.length === 1 && item.participantes[0].id === perfil.id
    )
    setDestinatarioId(perfil.id)
    if (conversacion) {
      void abrirConversacion(conversacion.id)
      return
    }
    setModoRedactar(true)
    setConversacionId(null)
    setMensajes([])
  }

  const enviar = async () => {
    if (!user || enviando || !texto.trim() && !archivo) return
    if (!destinatarioId && modoRedactar) return

    setEnviando(true)
    setEstadoEnvio('')
    try {
      let id = conversacionId

      if (!id) {
        if (!destinatarioId) return
        id = await crearConversacion(destinatarioId)
        if (!id) return
      }

      let documentId: string | null = null

      if (archivo) {
        const ruta = `${user.id}/${Date.now()}-${archivo.name}`
        const { error: storageError } = await supabase.storage
          .from('eduai-documents')
          .upload(ruta, archivo, { upsert: false })

        if (storageError) throw storageError

        const { data: documento, error: documentoError } = await supabase
          .from('documents')
          .insert({
            owner_id: user.id,
            name: archivo.name,
            mime_type: archivo.type,
            size_bytes: archivo.size,
            storage_path: ruta,
          })
          .select('id')
          .single()

        if (documentoError) throw documentoError
        documentId = documento.id
      }

      const contenido = texto.trim() || `📎 Archivo adjunto: ${archivo?.name}`
      const { data: mensajeCreado, error } = await supabase
        .rpc('send_direct_message', {
          target_conversation_id: id,
          message_content: contenido,
          attached_document_id: documentId,
        })

      if (error) throw error

      if (mensajeCreado) {
        setMensajes((anteriores) => {
          const mensaje = mensajeCreado as Mensaje
          if (anteriores.some((item) => item.id === mensaje.id)) return anteriores
          return [...anteriores, mensaje].sort(compareMessages)
        })
      }

      setTexto('')
      setArchivo(null)
      setModoRedactar(false)
      setConversacionId(id)
      const destinatario = perfiles.find((perfil) => perfil.id === destinatarioId)
      if (destinatario && !conversaciones.find((item) => item.id === id)?.groupTitle) {
        setConversaciones((anteriores) => [
          {
            id,
            participantes: [destinatario],
            ultimoMensaje: contenido,
            ultimaHora: mensajeCreado?.created_at || new Date().toISOString(),
          },
          ...anteriores.filter((conversacion) => conversacion.id !== id),
        ])
      }

      await abrirConversacion(id)
      setEstadoEnvio(t('messages.sent'))
    } catch (error: any) {
      console.error('Error enviando mensaje:', error)
      setEstadoEnvio(error?.message ? `${t('messages.send_error')}: ${error.message}` : t('messages.send_error'))
    } finally {
      setEnviando(false)
    }
  }

  const descargarArchivo = async (documentId: string) => {
    if (descargandoDocumentoId) return
    setDescargandoDocumentoId(documentId)
    setEstadoEnvio('')
    try {
      const { data: documento, error: documentoError } = await supabase
        .from('documents')
        .select('name,storage_path')
        .eq('id', documentId)
        .single()

      if (documentoError) throw documentoError
      if (!documento?.storage_path) throw new Error(t('messages.file_not_found'))

      const { data: archivoDescargado, error: descargaError } = await supabase.storage
        .from('eduai-documents')
        .download(documento.storage_path)

      if (descargaError) throw descargaError
      if (!archivoDescargado) throw new Error(t('messages.download_error'))

      const url = URL.createObjectURL(archivoDescargado)
      const enlace = window.document.createElement('a')
      enlace.href = url
      enlace.download = documento.name
      window.document.body.appendChild(enlace)
      enlace.click()
      enlace.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (error) {
      const detalle = error instanceof Error
        ? error.message
        : typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string'
          ? error.message
          : t('messages.download_error')
      setEstadoEnvio(`${t('messages.download_error')}: ${detalle}`)
    } finally {
      setDescargandoDocumentoId(null)
    }
  }

  const conversacionesFiltradas = conversaciones.filter((conversacion) =>
    conversacion.groupTitle?.toLowerCase().includes(busqueda.toLowerCase()) || conversacion.participantes.some((perfil) =>
      `${nombrePerfil(perfil)} ${perfil.email}`.toLowerCase().includes(busqueda.toLowerCase())
    )
  )

  const perfilesFiltrados = perfiles.filter((perfil) =>
    `${nombrePerfil(perfil)} ${perfil.email} ${perfil.grade || ''} ${perfil.section || ''}`
      .toLowerCase()
      .includes(busqueda.toLowerCase())
  )
  const destinatarioSeleccionado = perfiles.find((perfil) => perfil.id === destinatarioId)
  const conversacionActiva = conversaciones.find((item) => item.id === conversacionId)

  const abrirGrupo = async () => {
    setMostrarGrupo(true)
    setNombreGrupo('')
    setMiembrosGrupo([])
    setCompaneros([])
    setErrorGrupo('')
    if (!user?.grado || !user.seccion || !isSupabaseConfigured) { setErrorGrupo(t('messages.group_class_required')); return }
    setCargandoCompaneros(true)
    try {
      const { data, error } = await supabase.from('profiles').select('id,email,first_name,last_name,role,grade,section')
        .eq('role', 'student').eq('grade', user.grado).eq('section', user.seccion).neq('id', user.id).order('first_name')
      if (error) throw error
      setCompaneros((data || []) as Perfil[])
    } catch (error) {
      setErrorGrupo(error instanceof Error ? error.message : t('messages.group_load_error'))
    } finally { setCargandoCompaneros(false) }
  }

  const crearGrupo = async (event: React.FormEvent) => {
    event.preventDefault()
    if (creandoGrupo || !nombreGrupo.trim() || miembrosGrupo.length === 0) return
    setCreandoGrupo(true)
    setErrorGrupo('')
    try {
      const { data, error } = await supabase.rpc('create_student_group', { group_name: nombreGrupo.trim(), member_ids: miembrosGrupo })
      if (error) throw new Error(`${t('messages.group_setup')} ${error.message}`)
      if (typeof data !== 'string') throw new Error(t('messages.group_load_error'))
      setConversaciones((previous) => [{ id: data, groupTitle: nombreGrupo.trim(), participantes: companeros.filter((peer) => miembrosGrupo.includes(peer.id)) }, ...previous])
      setConversacionId(data)
      setDestinatarioId('')
      setMensajes([])
      setTexto('')
      setArchivo(null)
      setModoRedactar(false)
      setMostrarGrupo(false)
      setRevisionLista((value) => value + 1)
    } catch (error) {
      setErrorGrupo(error instanceof Error ? error.message : t('messages.group_load_error'))
    } finally { setCreandoGrupo(false) }
  }

  return (
<div className="edu-mensajeria min-h-[70vh] flex flex-col md:h-[calc(100vh-120px)] md:flex-row bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
      <aside className="max-h-80 w-full md:max-h-none md:w-72 md:shrink-0 border-r border-gray-200 flex flex-col bg-gray-50">
        <div className="p-4 border-b border-gray-200 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-lg font-bold text-eduai-deep">{t('messages.title')}{unreadTotal > 0 && <span aria-label={t('messages.unread_count', { count: unreadTotal })} className="rounded-full bg-red-500 px-2 py-0.5 text-xs text-white">{unreadTotal}</span>}</h2>
            <button
              type="button"
              onClick={iniciarRedaccion}
              className="flex items-center gap-2 px-3 py-2 rounded-lg bg-eduai-primary text-white text-sm"
            >
              <PenLine className="w-4 h-4" /> {t('messages.compose')}
            </button>
          </div>
          {unreadError && <div role="alert" className="text-xs text-red-700">{unreadError}<button type="button" onClick={() => void refreshUnread()} className="ml-2 underline">{t('messages.retry_unread')}</button></div>}
          {user?.rol === 'student' && <button type="button" onClick={() => void abrirGrupo()} className="flex w-full items-center justify-center gap-2 rounded-xl border border-violet-200 bg-violet-50 px-3 py-2 text-sm font-semibold text-violet-700"><UsersRound className="h-4 w-4" />{t('messages.create_group')}</button>}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              value={busqueda}
              onChange={(event) => setBusqueda(event.target.value)}
              placeholder={t('messages.search_people')}
              className="w-full pl-9 pr-3 py-2 bg-white border border-gray-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-eduai-primary"
            />
          </div>
          {user?.rol === 'student' && (
            <p className="text-xs text-gray-500">{t('messages.student_teacher_only_note')}</p>
          )}
        </div>

        <div className="flex-1 overflow-y-auto">
          {modoRedactar ? (
            <div className="p-4">
              <p className="text-xs font-bold uppercase text-gray-400 mb-3">{t('messages.available_recipients')}</p>
              {perfilesFiltrados.map((perfil) => (
                <button
                  key={perfil.id}
                  type="button"
                  onClick={() => setDestinatarioId(perfil.id)}
                  className={`w-full text-left p-3 rounded-lg mb-2 border ${destinatarioId === perfil.id ? 'border-eduai-primary bg-blue-50' : 'border-gray-100 bg-white'}`}
                >
                  <p className="font-semibold text-sm text-gray-800">{nombrePerfil(perfil)}</p>
                  <p className="text-xs text-gray-500 flex items-center gap-1 mt-1"><Mail className="w-3 h-3" /> {perfil.email}</p>
                  {(perfil.grade || perfil.section) && (
                    <p className="text-xs text-gray-400 mt-1">{perfil.grade} {perfil.section}</p>
                  )}
                </button>
              ))}
              {perfilesFiltrados.length === 0 && <p className="text-sm text-gray-400">{t('messages.no_users')}</p>}
            </div>
          ) : (
            <div className="pb-3">
              {conversacionesFiltradas.length > 0 && (
                <>
                  <p className="px-4 pb-2 pt-4 text-xs font-bold uppercase tracking-wide text-gray-400">{t('messages.recent_chats')}</p>
                  {conversacionesFiltradas.map((conversacion) => (
                    <button
                      key={conversacion.id}
                      type="button"
                      onClick={() => void abrirConversacion(conversacion.id)}
                      className={`w-full border-b border-gray-100 p-4 text-left transition hover:bg-white ${conversacionId === conversacion.id ? 'border-l-4 border-l-eduai-primary bg-white' : ''}`}
                    >
                      {(unreadCounts[conversacion.id] || 0) > 0 && <span aria-label={t('messages.unread_count', { count: unreadCounts[conversacion.id] })} className="float-right ml-2 min-w-6 rounded-full bg-red-500 px-2 py-0.5 text-center text-xs font-bold text-white">{unreadCounts[conversacion.id]}</span>}
                      {conversacion.groupTitle ? <div>
                        <span className="flex items-center gap-2 text-sm font-bold text-violet-800"><UsersRound className="h-4 w-4" />{conversacion.groupTitle}</span>
                        <span className="mt-1 block truncate text-xs text-gray-500">{conversacion.ultimoMensaje || t('messages.new_conversation')}</span>
                      </div> : conversacion.participantes.map((perfil) => (
                        <div key={perfil.id} className="flex items-center justify-between gap-3">
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-semibold text-gray-800">{nombrePerfil(perfil)}</span>
                            <span className="mt-1 block truncate text-xs text-gray-500">{conversacion.ultimoMensaje || t('messages.new_conversation')}</span>
                          </span>
                          {conversacion.ultimaHora && (
                            <span className="shrink-0 text-[10px] text-gray-400">
                              {new Date(conversacion.ultimaHora).toLocaleDateString(i18n.resolvedLanguage)}
                            </span>
                          )}
                        </div>
                      ))}
                    </button>
                  ))}
                </>
              )}
              <p className="px-4 pb-2 pt-4 text-xs font-bold uppercase tracking-wide text-gray-400">{t('messages.contacts')}</p>
              {perfilesFiltrados.map((perfil) => {
                const existeChat = conversaciones.some((conversacion) =>
                  !conversacion.groupTitle && conversacion.participantes.some((participante) => participante.id === perfil.id)
                )
                return (
                  <button
                    key={perfil.id}
                    type="button"
                    onClick={() => seleccionarPerfil(perfil)}
                    className={`w-full border-b border-gray-100 p-4 text-left transition hover:bg-white ${destinatarioId === perfil.id ? 'bg-white border-l-4 border-l-eduai-primary' : ''}`}
                  >
                    <span className="block truncate text-sm font-semibold text-gray-800">{nombrePerfil(perfil)}</span>
                    <span className="mt-1 block truncate text-xs text-gray-500">{perfil.grade || t('messages.no_grade')}{perfil.section ? ` · ${perfil.section}` : ''}</span>
                    <span className="mt-1 block text-[11px] font-medium text-eduai-primary">
                      {existeChat ? t('messages.open_conversation') : t('messages.start_chat')}
                    </span>
                  </button>
                )
              })}
              {perfilesFiltrados.length === 0 && (
                <p className="px-4 py-3 text-sm text-gray-400">{t('messages.no_contacts')}</p>
              )}
            </div>
          )}
        </div>
      </aside>

      <section className="flex-1 flex flex-col bg-white min-w-0">
        {modoRedactar ? (
          <div className="p-4 border-b border-gray-200 flex items-center justify-between">
            <div>
              <h3 className="font-bold text-eduai-deep">{t('messages.compose_message')}</h3>
              <p className="text-xs text-gray-500">{t('messages.select_recipient')}</p>
            </div>
            <button type="button" onClick={() => setModoRedactar(false)} className="p-2 hover:bg-gray-100 rounded-lg"><X className="w-5 h-5" /></button>
          </div>
        ) : (
          <div className="p-4 border-b border-gray-200 flex items-center justify-between">
            <div>
              <h3 className="font-bold text-eduai-deep">
                {conversacionActiva?.groupTitle || (destinatarioSeleccionado ? nombrePerfil(destinatarioSeleccionado) : t('messages.conversation'))}
              </h3>
              <p className="text-xs text-gray-500">
                {conversacionId ? t('messages.shared_messages_files') : t('messages.start_conversation')}
              </p>
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-6 space-y-4 bg-gray-50/50">
          {mensajes.length === 0 ? (
            <div className="h-full flex items-center justify-center text-gray-400 text-sm">
              {modoRedactar ? t('messages.first_message') : t('messages.select_or_compose')}
            </div>
          ) : mensajes.map((mensaje) => (
            <div key={mensaje.id} className={`flex ${mensaje.sender_id === user?.id ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[70%] p-3 rounded-2xl text-sm ${mensaje.sender_id === user?.id ? 'bg-eduai-primary text-white rounded-br-none' : 'bg-white border border-gray-200 text-gray-800 rounded-bl-none shadow-sm'}`}>
                {conversacionActiva?.groupTitle && mensaje.sender_id !== user?.id && <p className="mb-1 text-[11px] font-bold text-violet-600">{conversacionActiva.participantes.find((peer) => peer.id === mensaje.sender_id)?.first_name || t('messages.group_member')}</p>}
                <p className="whitespace-pre-line">{mensaje.content}</p>
                {mensaje.document_id && (
                  <button
                    type="button"
                    onClick={() => void descargarArchivo(mensaje.document_id!)}
                    disabled={descargandoDocumentoId !== null}
                    className="mt-2 flex items-center gap-2 underline text-xs disabled:cursor-wait disabled:opacity-70"
                  >
                    {descargandoDocumentoId === mensaje.document_id
                      ? <LoaderCircle className="w-4 h-4 animate-spin" />
                      : <Paperclip className="w-4 h-4" />}
                    {descargandoDocumentoId === mensaje.document_id
                      ? t('messages.downloading_attachment')
                      : t('messages.download_attachment')}
                  </button>
                )}
                <p className={`text-[10px] mt-1 text-right ${mensaje.sender_id === user?.id ? 'text-blue-100' : 'text-gray-400'}`}>
                  {new Date(mensaje.created_at).toLocaleTimeString(i18n.resolvedLanguage, { hour: '2-digit', minute: '2-digit' })}
                </p>
              </div>
            </div>
          ))}
        </div>

        <div className="p-4 border-t border-gray-200 bg-white">
          {archivo && (
            <div className="mb-3 flex items-center justify-between px-3 py-2 rounded-lg bg-blue-50 text-sm text-blue-700">
              <span className="flex items-center gap-2 truncate"><Paperclip className="w-4 h-4" /> {archivo.name}</span>
              <button type="button" onClick={() => setArchivo(null)}><Trash2 className="w-4 h-4" /></button>
            </div>
          )}
          <div className="flex gap-3 items-center">
            <input ref={archivoRef} type="file" className="hidden" onChange={(event) => setArchivo(event.target.files?.[0] || null)} />
            <button type="button" onClick={() => archivoRef.current?.click()} disabled={!modoRedactar && !conversacionId} title={t('messages.attach_file')} className="p-3 border border-gray-200 rounded-xl text-gray-500 disabled:opacity-40">
              <Paperclip className="w-5 h-5" />
            </button>
            <input
              value={texto}
              maxLength={10000}
              onChange={(event) => setTexto(event.target.value)}
              onKeyDown={(event) => event.key === 'Enter' && !event.shiftKey && enviar()}
              placeholder={modoRedactar ? t('messages.write_message') : t('messages.select_or_compose')}
              disabled={!modoRedactar && !conversacionId}
              className="flex-1 p-3 bg-gray-50 border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-eduai-primary disabled:opacity-60"
            />
            <button type="button" onClick={enviar} aria-label={t('messages.send')} disabled={enviando || (!texto.trim() && !archivo) || (modoRedactar && !destinatarioId)} className="p-3 bg-eduai-primary text-white rounded-xl disabled:opacity-50">
              <Send className="w-5 h-5" />
            </button>
          </div>
          {estadoEnvio && (
            <div className={`mb-3 px-3 py-2 rounded-lg text-xs ${estadoEnvio === t('messages.sent') ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>
              {estadoEnvio}
            </div>
          )}
        </div>
      </section>
      {mostrarGrupo && <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/50 p-4">
        <form onSubmit={(event) => void crearGrupo(event)} role="dialog" aria-modal="true" aria-labelledby="student-group-title" className="max-h-[85vh] w-full max-w-md space-y-4 overflow-auto rounded-3xl bg-white p-6 shadow-2xl">
          <div className="flex items-center justify-between"><h2 id="student-group-title" className="text-lg font-bold text-eduai-deep">{t('messages.create_group')}</h2><button type="button" disabled={creandoGrupo} onClick={() => setMostrarGrupo(false)} aria-label={t('messages.close_group')} className="rounded-lg p-2"><X className="h-4 w-4" /></button></div>
          <label className="block text-sm font-semibold text-gray-700">{t('messages.group_name')}<input autoFocus required maxLength={80} value={nombreGrupo} onChange={(event) => setNombreGrupo(event.target.value)} className="mt-2 w-full rounded-xl border border-gray-200 px-3 py-2" /></label>
          <p className="text-xs text-gray-500">{t('messages.group_class_note')}</p>
          <div className="max-h-64 space-y-2 overflow-auto">
            {cargandoCompaneros ? <p role="status">{t('messages.group_loading')}</p> : companeros.map((peer) => <label key={peer.id} className="flex items-center gap-3 rounded-xl bg-violet-50 p-3 text-sm text-gray-700">
              <input type="checkbox" checked={miembrosGrupo.includes(peer.id)} disabled={creandoGrupo || miembrosGrupo.length >= 19 && !miembrosGrupo.includes(peer.id)}
                onChange={(event) => setMiembrosGrupo((previous) => event.target.checked ? [...previous, peer.id] : previous.filter((id) => id !== peer.id))} />{nombrePerfil(peer)}
            </label>)}
            {!cargandoCompaneros && !companeros.length && !errorGrupo && <p className="text-sm text-gray-500">{t('messages.group_no_peers')}</p>}
          </div>
          {errorGrupo && <p role="alert" className="text-xs text-red-600">{errorGrupo}</p>}
          <button type="submit" disabled={creandoGrupo || !nombreGrupo.trim() || !miembrosGrupo.length} className="flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 p-3 text-sm font-bold text-white disabled:opacity-40">{creandoGrupo && <LoaderCircle className="h-4 w-4 animate-spin" />}{t('messages.create_group')}</button>
        </form>
      </div>}
    </div>
  )
}
