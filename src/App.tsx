import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'
import Actividades from './pages/Actividades'
import MisClases from './pages/MisClases'
import Mensajeria from './pages/MensajeriaNueva'
import Entregas from './pages/Entregas'
import Presentaciones from './pages/Presentaciones'
import DetalleCarpeta from './pages/DetalleCarpeta'
import SimuladoresPage from './pages/SimuladoresPage' // O el nombre que le hayas puesto
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './contexts/AuthContext'
import Layout from './components/Layout'
import Asistente from './pages/Asistente'

// IMPORTS DE TODAS LAS PÁGINAS
import Login from './pages/Login'
import InicioEstudiante from './pages/InicioEstudiante'
import InicioDocente from './pages/InicioDocente'
import CalendarioDocente from './pages/CalendarioDocente'
import MisEstudiantes from './pages/MisEstudiantes'
import InicioAdmin from './pages/InicioAdmin'
import Asistencia from './pages/Asistencia'
import Calificaciones from './pages/Calificaciones'
import Perfil from './pages/Perfil'
import Kahoot from './pages/Kahoot'
import Youtube from './pages/Youtube'
import PausaSonora from './pages/PausaSonora'
import FamiliasCitas from './pages/FamiliasCitas'
import DetalleClase from './pages/DetalleClase'
import Publicaciones from './pages/Publicaciones' // 👈 AGREGADO PARA EVITAR ERRORES
import MisTrabajos from './pages/MisTrabajos'
import MisCalificaciones from './pages/MisCalificaciones'
import MiHorario from './pages/MiHorario'
import Materiales from './pages/Materiales'
import AnaliticaEducativa from './pages/AnaliticaEducativa'
import Ruleta from './pages/Ruleta'
import Cronometro from './pages/Cronometro'
import ObjetivosEstudiante from './pages/ObjetivosEstudiante'
import Workspace from './pages/Workspace'
import UsuariosAdministracion from './pages/UsuariosAdministracion'
import CursosAdmin from './pages/admin/CursosAdmin'
import RegistrosAdmin from './pages/admin/RegistrosAdmin'
import ComunicadosAdmin from './pages/admin/ComunicadosAdmin'
import ConfigIAAdmin from './pages/admin/ConfigIAAdmin'
import ConfiguracionAdmin from './pages/admin/ConfiguracionAdmin'
import { useTranslation } from 'react-i18next'
import { CalendarEventsProvider } from './contexts/CalendarEventsContext'
import { VideoPlayerProvider } from './contexts/VideoPlayerContext'
import { StopwatchProvider } from './contexts/StopwatchContext'
import { UnreadMessagesProvider } from './contexts/UnreadMessagesContext'

class ClaseErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Error al mostrar una página de clase:', error, errorInfo)
  }

  render() {
    if (this.state.error) {
      return <ClassErrorFallback error={this.state.error} />
    }

    return this.props.children
  }
}

function ClassErrorFallback({ error }: { error: Error }) {
  const { t } = useTranslation()

  return (
        <div role="alert" className="mx-auto max-w-3xl rounded-2xl border border-red-200 bg-white p-8 shadow-sm dark:border-red-900 dark:bg-eduai-surface">
          <h1 className="text-xl font-bold text-red-700 dark:text-red-300">{t('errors.class_unavailable')}</h1>
          <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
            {t('errors.class_rendering_detail')}
          </p>
          <details className="mt-4 text-xs text-gray-500 dark:text-gray-400">
            <summary className="cursor-pointer font-semibold">{t('errors.technical_details')}</summary>
            <pre className="mt-2 whitespace-pre-wrap">{error.message}</pre>
          </details>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 rounded-xl bg-eduai-primary px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
          >
            {t('errors.reload_app')}
          </button>
        </div>
      )
}

function AppContent() {
  // 👇 CAMBIO CRÍTICO: Agregar ', logout' aquí
  const { user, logout } = useAuth() 
  const { t } = useTranslation()
  
  if (!user) return <Login />

  let PaginaInicio
  if (user.rol === 'student') PaginaInicio = <InicioEstudiante />
  else if (user.rol === 'teacher') PaginaInicio = <InicioDocente />
  else PaginaInicio = <InicioAdmin />

  return (
    // 👇 CAMBIO CRÍTICO: Pasar onLogout={logout} al Layout
    <VideoPlayerProvider key={user.id}>
    <StopwatchProvider>
    <CalendarEventsProvider>
    <UnreadMessagesProvider key={user.id} userId={user.id}>
      <Layout
        role={user.rol}
        userName={`${user.nombre} ${user.apellido}`}
        userImage={user.avatarUrl}
        onLogout={logout}
      >
        <Routes>
          <Route path="/" element={PaginaInicio} />

          {/* RUTAS */}
          <Route path="/actividades" element={<Actividades />} />
          <Route path="/calendario" element={<CalendarioDocente />} />
          <Route path="/estudiantes" element={<MisEstudiantes />} />
          <Route path="/materiales" element={<Materiales />} />
          <Route path="/clases" element={<ClaseErrorBoundary><MisClases /></ClaseErrorBoundary>} />
          <Route path="/chats" element={<Mensajeria />} />
          <Route path="/clases/:id" element={<ClaseErrorBoundary><DetalleClase /></ClaseErrorBoundary>} />
          <Route path="/workspace/:contentId" element={<ClaseErrorBoundary><Workspace /></ClaseErrorBoundary>} />
          <Route path="/admin" element={user.rol === 'admin' ? <InicioAdmin /> : <Navigate to="/" replace />} />
          <Route path="/usuarios" element={user.rol === 'admin' ? <UsuariosAdministracion /> : <Navigate to="/" replace />} />
          <Route path="/admin/cursos" element={user.rol === 'admin' ? <CursosAdmin /> : <Navigate to="/" replace />} />
          <Route path="/admin/registros" element={user.rol === 'admin' ? <RegistrosAdmin /> : <Navigate to="/" replace />} />
          <Route path="/admin/comunicados" element={user.rol === 'admin' ? <ComunicadosAdmin /> : <Navigate to="/" replace />} />
          <Route path="/config-ia" element={user.rol === 'admin' ? <ConfigIAAdmin /> : <Navigate to="/" replace />} />
          <Route path="/config" element={user.rol === 'admin' ? <ConfiguracionAdmin /> : <Navigate to="/" replace />} />
          <Route path="/calificaciones" element={<Calificaciones />} />
          <Route path="/mis-calificaciones" element={<MisCalificaciones />} />
          <Route path="/horario" element={<MiHorario />} />
          <Route path="/objetivos" element={<ObjetivosEstudiante />} />
          <Route path="/analitica-educativa" element={<AnaliticaEducativa />} />
          <Route path="/ruleta" element={<Ruleta />} />
          <Route path="/cronometro" element={<Cronometro />} />
          <Route path="/perfil" element={<Perfil />} />
          <Route path="/kahoot" element={<Kahoot />} />
          <Route path="/asistencia" element={<Asistencia />} />
          <Route path="/familias-citas" element={<FamiliasCitas />} />
          <Route path="/asistente" element={<Asistente />} />
          <Route path="/asistente-kora" element={<Asistente />} />
          <Route path="/youtube" element={<Youtube />} /> {/* Corregido a minúscula para consistencia */}
          <Route path="/pausa-sonora" element={<PausaSonora />} />
          <Route path="/clases/:idClase/carpeta/:idCarpeta" element={<DetalleCarpeta />} />
          <Route path="/simuladores" element={<SimuladoresPage />} />
          <Route path="/presentaciones" element={<Presentaciones />} />
          <Route path="/plus-ai" element={<Navigate to="/presentaciones" replace />} />
          <Route path="/gamma" element={<Navigate to="/presentaciones" replace />} />
          <Route path="/canva-ia" element={<Navigate to="/presentaciones" replace />} />
          <Route path="/entregas" element={<Entregas />} />
          <Route path="/publicaciones" element={<Publicaciones />} /> {/* 👈 AGREGADO */}
          <Route path="/mis-trabajos" element={<MisTrabajos />} /> {/* Nueva ruta para Mis Trabajos */}
          <Route path="/trabajos" element={<MisTrabajos />} /> {/* Ruta agregada para Mis Trabajos usada por el menú */}
          <Route path="*" element={<div className="p-8 text-center">{t('errors.page_not_found')}</div>} />
        </Routes>
      </Layout>
    </UnreadMessagesProvider>
    </CalendarEventsProvider>
    </StopwatchProvider>
    </VideoPlayerProvider>
  )
}

export default function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </BrowserRouter>
  )
}