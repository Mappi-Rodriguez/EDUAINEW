import './EDUAITheme.css'
import { useEffect, useRef, useState } from 'react'
import Sidebar from './sidebar'
import KoraVoice from './KoraVoice' // 👈 IMPORTANTE: Ya lo tienes importado
import clementeLogo from '../assets/clemente-logo.png';

import { Menu, X } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { useTranslation } from 'react-i18next'
import { useCalendarEvents } from '../contexts/CalendarEventsContext'
import { gradeRequestChanged, gradeRequestNeedsReview, useGradeRequests, type GradeRequest } from '../hooks/useGradeRequests'
import VideoPlayer from './VideoPlayer'
import AvisoPlataforma from './AvisoPlataforma'
import { LANGUAGE_CHOSEN_KEY, usePlatformSettings } from '../hooks/usePlatformSettings'

interface Notificacion {
  id: string
  nombre: string
  contenido: string
  fecha: string
  ruta: string
}

interface LayoutProps {
  role: 'student' | 'teacher' | 'admin'
  setRole?: (role: 'student' | 'teacher' | 'admin') => void
  onLogout: () => void
  children: React.ReactNode
  userName: string
  userImage?: string
}

export default function Layout({ role, onLogout, children, userName, userImage }: LayoutProps) {
  const { t, i18n } = useTranslation()
  const { user } = useAuth()
  const { requests: solicitudesNota, error: errorSolicitudes } = useGradeRequests(user?.id, user?.rol)
  const { events: eventosCalendario } = useCalendarEvents()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const esSimulador = pathname === '/simuladores'
  const [isDarkMode, setIsDarkMode] = useState(false)
  const [isSidebarOpen, setIsSidebarOpen] = useState(() => window.innerWidth >= 640)
  const [notificaciones, setNotificaciones] = useState<Notificacion[]>([])
  const [notificacionesNoLeidas, setNotificacionesNoLeidas] = useState(0)
  const [mostrarNotificaciones, setMostrarNotificaciones] = useState(false)
  const [notificacionReciente, setNotificacionReciente] = useState<{ nombre: string; contenido: string; ruta: string } | null>(null)
  const [errorNotificacionNota, setErrorNotificacionNota] = useState('')
  const alarmasEnviadas = useRef(new Set<string>())
  const ajustesPlataforma = usePlatformSettings(Boolean(user))

  useEffect(() => {
    if (!ajustesPlataforma || localStorage.getItem(LANGUAGE_CHOSEN_KEY)) return
    if (i18n.resolvedLanguage !== ajustesPlataforma.default_language) void i18n.changeLanguage(ajustesPlataforma.default_language)
  }, [ajustesPlataforma, i18n])

  useEffect(() => {
    if (!user || !isSupabaseConfigured) return

    const canal = supabase
      .channel(`avisos-mensajes-${user.id}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'direct_messages',
      }, (payload) => {
        const mensaje = payload.new as {
          id: string
          sender_id: string
          content: string
        }
        if (mensaje.sender_id === user.id) return
        if (user.rol === 'teacher' && mensaje.content.startsWith('Solicitud de nota / Grade request: ')) return

        void (async () => {
          const { data: perfil } = await supabase
            .from('profiles')
            .select('first_name,last_name,email')
            .eq('id', mensaje.sender_id)
            .maybeSingle()
          const nombre = `${perfil?.first_name || ''} ${perfil?.last_name || ''}`.trim()
            || perfil?.email
            || t('layout.new_message')
          const contenido = mensaje.content || t('layout.sent_you_message')
          const notificacion = {
            id: mensaje.id,
            nombre,
            contenido,
            fecha: new Date().toLocaleTimeString(i18n.resolvedLanguage, { hour: '2-digit', minute: '2-digit' }),
            ruta: '/chats',
          }
          setNotificaciones((anteriores) => [notificacion, ...anteriores].slice(0, 8))
          setNotificacionesNoLeidas((cantidad) => cantidad + 1)
          setNotificacionReciente({ nombre, contenido, ruta: '/chats' })
          if ('Notification' in window && window.Notification.permission === 'granted') {
            new window.Notification(t('layout.new_message_notification', { name: nombre }), { body: contenido.slice(0, 140) })
          }
        })()
      })
      .subscribe()

    return () => { void supabase.removeChannel(canal) }
  }, [user, t, i18n])

  useEffect(() => {
    if (!user || eventosCalendario.length === 0) return

    const revisarAlarmas = () => {
      const ahora = Date.now()
      eventosCalendario.forEach((evento) => {
        const venceEn = new Date(evento.dueAt).getTime()
        const alarmas = [
          { tipo: 'hour', momento: venceEn - 60 * 60 * 1000 },
          { tipo: 'due', momento: venceEn },
        ]

        alarmas.forEach((alarma) => {
          const ventanaValida = alarma.tipo === 'hour'
            ? ahora >= alarma.momento && ahora < venceEn
            : ahora >= alarma.momento && ahora - alarma.momento < 60 * 60 * 1000
          const clave = `${user.id}:${evento.id}:${evento.dueAt}:${alarma.tipo}`
          if (!ventanaValida || alarmasEnviadas.current.has(clave)) return

          alarmasEnviadas.current.add(clave)
          const contenido = alarma.tipo === 'hour'
            ? t('layout.activity_due_in_hour', { title: evento.title })
            : t('layout.activity_due_now', { title: evento.title })
          const notificacion: Notificacion = {
            id: clave,
            nombre: t('layout.activity_reminder'),
            contenido,
            fecha: new Date().toLocaleTimeString(i18n.resolvedLanguage, { hour: '2-digit', minute: '2-digit' }),
            ruta: evento.href,
          }
          setNotificaciones((anteriores) => [notificacion, ...anteriores].slice(0, 8))
          setNotificacionesNoLeidas((cantidad) => cantidad + 1)
          setNotificacionReciente({ nombre: notificacion.nombre, contenido, ruta: evento.href })

          if ('Notification' in window && window.Notification.permission === 'granted') {
            const aviso = new window.Notification(notificacion.nombre, { body: contenido })
            aviso.onclick = () => {
              window.focus()
              navigate(evento.href)
            }
          }
        })
      })
    }

    revisarAlarmas()
    const intervalo = window.setInterval(revisarAlarmas, 30_000)
    return () => window.clearInterval(intervalo)
  }, [user?.id, eventosCalendario, t, i18n.resolvedLanguage, navigate])

  useEffect(() => {
    if (!notificacionReciente) return
    const temporizador = window.setTimeout(() => setNotificacionReciente(null), 7000)
    return () => window.clearTimeout(temporizador)
  }, [notificacionReciente])

  const alternarNotificaciones = async () => {
    setMostrarNotificaciones((mostrar) => !mostrar)
    setNotificacionesNoLeidas(0)
    if ('Notification' in window && window.Notification.permission === 'default') {
      await window.Notification.requestPermission()
    }
  }

  const toggleDarkMode = () => {
    setIsDarkMode(!isDarkMode)
    document.documentElement.classList.toggle('dark')
  }

  const setVoiceDarkMode = (dark: boolean) => {
    setIsDarkMode(dark)
    document.documentElement.classList.toggle('dark', dark)
  }

  const avisosNota = solicitudesNota.filter(solicitud => user?.rol === 'teacher'
    ? gradeRequestNeedsReview(solicitud)
    : solicitud.score !== null && solicitud.reviewed_at !== null && solicitud.student_seen_at === null)
  const estudiantesSolicitantes = new Set(avisosNota.map(solicitud => solicitud.student_id)).size
  const totalAvisos = notificacionesNoLeidas + avisosNota.length

  const abrirAvisoNota = async (solicitud: GradeRequest) => {
    setErrorNotificacionNota('')
    if (user?.rol === 'student') {
      try {
        const { error } = await supabase.rpc('mark_requested_grade_seen', { p_source: solicitud.source, p_target_id: solicitud.target_id, p_reviewed_at: solicitud.reviewed_at })
        if (error) throw new Error(error.message)
        gradeRequestChanged()
      } catch (error) {
        setErrorNotificacionNota(t('grade_requests.seen_error', { error: error instanceof Error ? error.message : String(error) }))
        return
      }
      setMostrarNotificaciones(false)
      navigate('/trabajos')
      return
    }
    setMostrarNotificaciones(false)
    const parametros = new URLSearchParams({ source: solicitud.source, target: solicitud.target_id, student: solicitud.student_id })
    navigate(`/calificaciones?${parametros.toString()}#solicitudes`)
  }

  const roleLabels = {
    student: t('layout.student'),
    teacher: t('layout.teacher'),
    admin: t('layout.admin')
  }

  return (
    <div translate="no" className={isDarkMode ? 'dark' : ''}>
      <div className={`flex min-h-screen bg-gradient-to-br from-eduai-light via-slate-50 to-indigo-100/60 dark:from-eduai-dark dark:via-eduai-dark dark:to-indigo-950/30 ${esSimulador ? 'h-screen overflow-hidden' : ''}`}>
        
        {/* ===== SIDEBAR ===== */}
        {isSidebarOpen && (
          <div className="fixed left-0 top-0 h-full z-30 w-64">
            <Sidebar 
              role={role} 
              isDarkMode={isDarkMode} 
              toggleDarkMode={toggleDarkMode} 
              onLogout={onLogout}
              onClose={() => setIsSidebarOpen(false)}
            />
          </div>
        )}

        {/* ===== CONTENIDO PRINCIPAL ===== */}
        <div 
          className={`min-w-0 flex-1 transition-all duration-300 ${esSimulador ? 'flex min-h-0 flex-col' : ''} ${
            isSidebarOpen ? 'sm:ml-64' : 'ml-0'
          }`}
        >
          {/* Header SIEMPRE visible */}
          <header className="sticky top-0 z-20 shrink-0 border-b border-white/60 bg-white/90 px-4 py-3 shadow-sm backdrop-blur-lg dark:border-gray-700/70 dark:bg-eduai-surface/90 sm:px-6 sm:py-4">
            <div className="flex w-full items-center justify-start gap-4">
              
              {/* BOTÓN HAMBURGUESA */}
              <button
                onClick={() => setIsSidebarOpen(!isSidebarOpen)}
                className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-eduai-deep transition-colors"
                title={isSidebarOpen ? t('layout.hide_menu') : t('layout.show_menu')}
              >
                <div className="edu-tech-circuits" aria-hidden="true">
  <svg viewBox="0 0 1000 100" preserveAspectRatio="none">
    <g className="edu-circuit-cyan">
      <path d="M10 20 H130 L160 50 H290 L320 20 H460 L490 50 H620 L650 20 H980" />
      <path d="M30 80 H200 L225 55 H370 L395 80 H550 L580 55 H950" />
      <path d="M100 35 H180 L205 10 H350" />
      <path d="M450 90 H680 L710 70 H990" />
    </g>

    <g className="edu-circuit-purple">
      <path d="M20 50 H90 L120 75 H170" />
      <path d="M380 35 H420 L445 60 H510" />
      <path d="M570 10 H710 L740 40 H980" />
    </g>

    <g className="edu-circuit-nodes">
      <circle cx="10" cy="20" r="3" />
      <circle cx="980" cy="20" r="3" />
      <circle cx="30" cy="80" r="3" />
      <circle cx="950" cy="55" r="3" />
      <circle cx="350" cy="10" r="3" />
      <circle cx="990" cy="70" r="3" />
      <circle cx="170" cy="75" r="3" />
      <circle cx="510" cy="60" r="3" />
    </g>
  </svg>
</div>
                <Menu className="w-6 h-6 text-eduai-deep dark:text-white" />
              </button>

{/* Usuario */}
<div className="ml-auto flex items-center gap-3">
                <img
                  src={userImage || `https://ui-avatars.com/api/?name=${userName}&background=5278D8&color=fff`}
                  alt={userName}
                  className="w-10 h-10 rounded-full border-2 border-eduai-primary object-cover"
                />
                <div>
                  <h2 className="font-semibold text-eduai-deep dark:text-white">
                    {userName}
                  </h2>
                  <p className="text-xs text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                    {roleLabels[role]}
                  </p>
                </div>
              </div>

              {/* Botones de acción */}
              <div className="flex items-center gap-3">
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => void alternarNotificaciones()}
                    aria-label={totalAvisos
                      ? t('layout.unread_notifications', { count: totalAvisos })
                      : t('layout.notifications')}
                    aria-expanded={mostrarNotificaciones}
                    className="relative rounded-lg p-2 hover:bg-gray-100 dark:hover:bg-eduai-deep"
                  >
                    <img
  src={clementeLogo}
  alt="Clemente Althaus"
  className="edu-clemente-logo"
/>
                    {totalAvisos > 0 && (
                      <span className="absolute -right-1 -top-1 min-w-5 rounded-full bg-red-500 px-1 text-center text-[10px] font-bold leading-5 text-white">
                        {totalAvisos > 9 ? '9+' : totalAvisos}
                      </span>
                    )}
                  </button>
                  {mostrarNotificaciones && (
                    <div className="absolute right-0 top-full z-[60] mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xl dark:border-gray-700 dark:bg-eduai-surface">
                      <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3 dark:border-gray-700">
                        <h3 className="font-bold text-eduai-deep dark:text-white">{t('layout.notifications')}</h3>
                        <button type="button" onClick={() => setMostrarNotificaciones(false)} aria-label={t('layout.close_notifications')}>
                          <X className="h-4 w-4 text-gray-500" />
                        </button>
                      </div>
                      {errorSolicitudes && <p role="alert" className="px-4 py-3 text-xs text-red-700 dark:text-red-300">{t('grade_requests.load_error', { error: errorSolicitudes })}</p>}
                      {errorNotificacionNota && <p role="alert" className="px-4 py-3 text-xs text-red-700 dark:text-red-300">{errorNotificacionNota}</p>}
                      {avisosNota.length > 0 && <div className="max-h-64 overflow-y-auto border-b border-gray-100 dark:border-gray-700">
                        <p className="px-4 pt-3 text-xs font-bold text-violet-700 dark:text-violet-300">
                          {user?.rol === 'teacher' ? t('grade_requests.pending_count', { students: estudiantesSolicitantes, requests: avisosNota.length }) : t('grade_requests.new_grades')}
                        </p>
                        {avisosNota.map(solicitud => <button key={`${solicitud.student_id}:${solicitud.source}:${solicitud.target_id}`} type="button" onClick={() => void abrirAvisoNota(solicitud)}
                          className="block w-full px-4 py-3 text-left hover:bg-violet-50 dark:hover:bg-eduai-deep/30">
                          <span className="block text-sm font-semibold text-gray-800 dark:text-white">{user?.rol === 'teacher' ? solicitud.student_name : t('grade_requests.your_grade', { score: solicitud.score })}</span>
                          <span className="block truncate text-xs text-gray-600 dark:text-gray-300">{solicitud.title.replace(/<[^>]*>/g, '')}</span>
                        </button>)}
                      </div>}
                      {notificaciones.length > 0 ? (
                        <ul className="max-h-80 overflow-y-auto">
                          {notificaciones.map((notificacion) => (
                            <li key={notificacion.id}>
                              <button
                                type="button"
                                onClick={() => {
                                  setMostrarNotificaciones(false)
                                  navigate(notificacion.ruta)
                                }}
                                className="w-full border-b border-gray-100 px-4 py-3 text-left hover:bg-blue-50 dark:border-gray-700 dark:hover:bg-eduai-deep/30"
                              >
                                <span className="block text-sm font-semibold text-gray-800 dark:text-white">{notificacion.nombre}</span>
                                <span className="mt-1 block truncate text-xs text-gray-600 dark:text-gray-300">{notificacion.contenido}</span>
                                <span className="mt-1 block text-[10px] text-gray-400">{notificacion.fecha}</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      ) : avisosNota.length === 0 && !errorSolicitudes ? (
                        <p className="px-4 py-6 text-center text-sm text-gray-500">{t('layout.no_new_messages')}</p>
                      ) : null}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </header>

          {ajustesPlataforma && <AvisoPlataforma mensaje={ajustesPlataforma.notice_message} nivel={ajustesPlataforma.notice_level} />}

          {notificacionReciente && (
            <button
              type="button"
              onClick={() => {
                setNotificacionReciente(null)
                navigate(notificacionReciente.ruta)
              }}
              className="fixed right-5 top-20 z-[70] max-w-sm rounded-xl border border-blue-100 bg-white p-4 text-left shadow-xl transition hover:-translate-y-0.5 dark:border-gray-700 dark:bg-eduai-surface"
              aria-live="polite"
            >
              <span className="block text-sm font-bold text-eduai-deep dark:text-white">{t('layout.new_message_from', { name: notificacionReciente.nombre })}</span>
              <span className="mt-1 block truncate text-xs text-gray-600 dark:text-gray-300">{notificacionReciente.contenido}</span>
              <span className="mt-2 block text-xs font-semibold text-eduai-primary">{t('layout.open_messaging')}</span>
            </button>
          )}

          {/* Contenido de la página */}
          <main className={esSimulador ? 'eduai-cosmic relative flex min-h-0 flex-1 flex-col' : 'eduai-cosmic relative min-h-[calc(100vh-80px)] p-4 sm:p-6 lg:p-8'}>
            {children}
            
            {/* 👇 AQUÍ ESTÁ LA MAGIA: KORA FLOTANTE SOBRE TODO EL CONTENIDO 👇 */}
            {!esSimulador && <KoraVoice role={role} setDarkMode={setVoiceDarkMode} />}
            
          </main>
        </div>
      </div>
      <VideoPlayer />
    </div>
  )
}
