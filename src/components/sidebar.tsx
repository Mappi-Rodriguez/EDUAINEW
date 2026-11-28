import { 
  Home, BookOpen, ClipboardList, FolderOpen, Bot, User, Moon, Sun, Users,
  MessageCircle, Beaker, Gamepad2, Video, Globe, Palette, CalendarDays,
  ClipboardCheck, BarChart3, Award, Headphones, Settings, LogOut, X, CircleDot, Timer,
  History, Megaphone,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import Logo from './logo'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useUnreadMessages } from '../contexts/UnreadMessagesContext'
import { LANGUAGE_CHOSEN_KEY } from '../hooks/usePlatformSettings'

interface SidebarProps {
  role: 'student' | 'teacher' | 'admin'
  isDarkMode: boolean
  toggleDarkMode: () => void
  onLogout: () => void
  onClose: () => void
}

type MenuItem = { name: string; icon: LucideIcon; path: string; key: string }

export default function Sidebar({ role, isDarkMode, toggleDarkMode, onLogout, onClose }: SidebarProps) {
  const location = useLocation()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const { t, i18n } = useTranslation()
  const { total: unreadTotal, error: unreadError } = useUnreadMessages()

  const menus: Record<'student' | 'teacher' | 'admin', MenuItem[]> = {
    student: [
      { name: t('sidebar.inicio'), icon: Home, path: '/', key: 'inicio' },
      { name: t('sidebar.mis_clases'), icon: BookOpen, path: '/clases', key: 'mis_clases' },
      { name: t('sidebar.mi_horario'), icon: CalendarDays, path: '/horario', key: 'mi_horario' },
      { name: t('sidebar.mis_calificaciones'), icon: Award, path: '/mis-calificaciones', key: 'mis_calificaciones' },
      { name: t('sidebar.actividades'), icon: ClipboardList, path: '/actividades', key: 'actividades' },
      { name: t('sidebar.materiales'), icon: BookOpen, path: '/materiales', key: 'materiales' },
      { name: t('sidebar.trabajos'), icon: FolderOpen, path: '/trabajos', key: 'trabajos' },
      { name: t('sidebar.youtube'), icon: Video, path: '/youtube', key: 'youtube' },
      { name: t('sidebar.simuladores'), icon: Beaker, path: '/simuladores', key: 'simuladores' },
      { name: t('sidebar.sound_space'), icon: Headphones, path: '/pausa-sonora', key: 'sound-space' },
      { name: 'Edunix', icon: Gamepad2, path: '/kahoot', key: 'kahoot' },
      { name: t('sidebar.chats'), icon: MessageCircle, path: '/chats', key: 'chats' },
      { name: t('sidebar.asistente'), icon: Bot, path: '/asistente', key: 'asistente' },
      { name: t('sidebar.perfil'), icon: User, path: '/perfil', key: 'perfil' },
    ],
    teacher: [
      { name: t('sidebar.inicio'), icon: Home, path: '/', key: 'inicio' },
      { name: t('sidebar.mis_estudiantes'), icon: Users, path: '/estudiantes', key: 'mis_estudiantes' },
      { name: t('sidebar.mis_clases'), icon: BookOpen, path: '/clases', key: 'mis_clases' },
      { name: t('sidebar.tasks_evaluations'), icon: ClipboardList, path: '/actividades', key: 'actividades' },
      { name: t('sidebar.analytics'), icon: BarChart3, path: '/analitica-educativa', key: 'analytics' },
      { name: t('roulette.title'), icon: CircleDot, path: '/ruleta', key: 'roulette' },
      { name: t('stopwatch.title'), icon: Timer, path: '/cronometro', key: 'stopwatch' },
      { name: t('sidebar.educational_library'), icon: BookOpen, path: '/materiales', key: 'materiales' },
      { name: t('sidebar.cora'), icon: Bot, path: '/asistente-kora', key: 'asistente-kora' },
      { name: t('sidebar.asistencia'), icon: ClipboardCheck, path: '/asistencia', key: 'asistencia' },
      { name: t('sidebar.families'), icon: CalendarDays, path: '/familias-citas', key: 'families' },
      { name: t('sidebar.chats'), icon: MessageCircle, path: '/chats', key: 'chats' },
      { name: t('sidebar.calificaciones'), icon: ClipboardList, path: '/calificaciones', key: 'calificaciones' },
      { name: t('slide_studio.title'), icon: Palette, path: '/presentaciones', key: 'presentaciones' },
      { name: t('sidebar.simuladores'), icon: Beaker, path: '/simuladores', key: 'simuladores' },
      { name: 'Edunix', icon: Gamepad2, path: '/kahoot', key: 'kahoot' },
      { name: t('sidebar.youtube'), icon: Video, path: '/youtube', key: 'youtube' },
      { name: t('sidebar.sound_space'), icon: Headphones, path: '/pausa-sonora', key: 'sound-space' },
      { name: t('sidebar.configuracion'), icon: User, path: '/perfil', key: 'configuracion' },
    ],
    admin: [
      { name: t('sidebar.panel_admin'), icon: Home, path: '/', key: 'admin-home' },
      { name: t('sidebar.usuarios'), icon: User, path: '/usuarios', key: 'usuarios' },
      { name: t('sidebar.cursos'), icon: BookOpen, path: '/admin/cursos', key: 'admin-cursos' },
      { name: t('sidebar.registros'), icon: History, path: '/admin/registros', key: 'registros' },
      { name: t('ai_settings.title'), icon: Bot, path: '/config-ia', key: 'config-ia' },
      { name: t('sidebar.comunicados'), icon: Megaphone, path: '/admin/comunicados', key: 'comunicados' },
    ],
  }

  const currentMenu = menus[role]
  const sections = [
    { key: 'general', items: ['inicio', 'admin-home'] },
    { key: role === 'student' ? 'study' : 'management', items: ['mis_clases', 'mi_horario', 'mis_calificaciones', 'actividades', 'trabajos', 'mis_estudiantes', 'asistencia', 'calificaciones', 'analytics', 'usuarios', 'admin-cursos', 'registros'] },
    { key: 'resources', items: ['materiales', 'youtube', 'simuladores', 'presentaciones', 'kahoot', 'roulette', 'stopwatch', 'config-ia'] },
    { key: 'community', items: ['chats', 'families', 'asistente', 'asistente-kora', 'comunicados'] },
    { key: 'personal', items: ['sound-space'] },
  ]

  const changeLanguage = (lng: string) => {
    localStorage.setItem(LANGUAGE_CHOSEN_KEY, '1')
    i18n.changeLanguage(lng)
  }

  const activeLanguage = i18n.resolvedLanguage === 'en' ? 'en' : 'es'
  const langNames = { es: 'Español', en: 'English' }

  return (
    <aside className="relative flex h-screen min-h-screen w-64 flex-col bg-gradient-to-b from-eduai-deep via-[#263D70] to-[#1d315d] text-white">
      <div className="p-6 border-b border-white/10">
        <div className="flex items-start justify-between">
          <Logo size="medium" showText={true} />
          <button type="button" onClick={onClose} aria-label={t('layout.hide_menu')} className="rounded-lg p-2 text-white hover:bg-white/10 sm:hidden"><X className="h-5 w-5" /></button>
        </div>
        <p className="text-xs text-gray-300 mt-2 ml-12">
          {role === 'teacher' ? t('sidebar.frase_docente') : role === 'admin' ? t('sidebar.frase_admin') : t('sidebar.frase_estudiante')}
        </p>
      </div>

      <nav className="flex-1 overflow-y-auto py-4 px-3">
        {sections.map((section) => {
          const items = currentMenu.filter((item) => section.items.includes(item.key))
          if (!items.length) return null
          return <section key={section.key} className="mb-5" aria-label={t(`sidebar.sections.${section.key}`)}>
            <h2 className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-blue-200/60">{t(`sidebar.sections.${section.key}`)}</h2>
            <ul className="space-y-1">
          {items.map((item) => {
            const activo = location.pathname === item.path
              || (item.path !== '/' && location.pathname.startsWith(`${item.path}/`))
            return (
              <li key={item.key || item.name}>
                <Link
                  to={item.path}
                  onClick={() => { if (window.innerWidth < 640) onClose() }}
                  aria-current={activo ? 'page' : undefined}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors group ${
                    activo
                      ? 'bg-gradient-to-r from-eduai-primary to-indigo-500 text-white shadow-md shadow-blue-950/20'
                      : 'text-gray-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <item.icon className="w-5 h-5" />
                  <span className="text-sm font-medium">{item.name}</span>
                  {item.key === 'chats' && unreadTotal > 0 && <span aria-label={t('messages.unread_count', { count: unreadTotal })} className="ml-auto min-w-6 rounded-full bg-red-500 px-2 py-0.5 text-center text-xs font-bold text-white">{unreadTotal > 99 ? '99+' : unreadTotal}</span>}
                  {item.key === 'chats' && unreadError && <span role="status" title={unreadError} aria-label={unreadError} className="ml-auto text-amber-300">!</span>}
                </Link>
              </li>
            )
          })}
        </ul>
          </section>
        })}
      </nav>

      <div className="flex items-center gap-2 border-t border-white/10 p-4">
        <div className="relative">
          <button type="button" onClick={() => setSettingsOpen(open => !open)}
            aria-label={t('sidebar.configuracion')} title={t('sidebar.configuracion')} aria-expanded={settingsOpen}
            className="rounded-xl p-3 text-gray-200 transition hover:bg-white/10 hover:text-white">
            <Settings className="h-5 w-5" />
          </button>
          {settingsOpen && <div className="absolute bottom-full left-0 z-50 mb-2 w-56 space-y-1 rounded-xl border border-gray-200 bg-white p-2 text-gray-800 shadow-xl dark:border-gray-600 dark:bg-eduai-surface dark:text-white">
            <Link to="/perfil" onClick={() => { setSettingsOpen(false); if (window.innerWidth < 640) onClose() }} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-gray-100 dark:hover:bg-white/10">
              <User className="h-4 w-4" />{t('sidebar.perfil')}
            </Link>
            {role === 'admin' && <Link to="/config" onClick={() => { setSettingsOpen(false); if (window.innerWidth < 640) onClose() }} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-gray-100 dark:hover:bg-white/10">
              <Settings className="h-4 w-4" />{t('platform_settings.title')}
            </Link>}
            <label className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm">
              <Globe className="h-4 w-4" /><span className="sr-only">{t('sidebar.language')}</span>
              <select aria-label={t('sidebar.language')} value={activeLanguage} onChange={event => changeLanguage(event.target.value)} className="min-w-0 flex-1 bg-transparent dark:bg-eduai-surface">
                {Object.entries(langNames).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
              </select>
            </label>
            <button type="button" onClick={toggleDarkMode} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-gray-100 dark:hover:bg-white/10">
              {isDarkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              {isDarkMode ? t('sidebar.modo_claro') : t('sidebar.modo_oscuro')}
            </button>
          </div>}
        </div>
        <button type="button" onClick={onLogout} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-white/10 px-3 py-3 text-sm font-semibold text-white transition hover:bg-red-500/80">
          <LogOut className="h-4 w-4" />{t('layout.logout')}
        </button>
      </div>
    </aside>
  )
}