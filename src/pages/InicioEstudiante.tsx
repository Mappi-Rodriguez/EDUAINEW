// src/pages/Inicio.tsx
import koraBanner from '../assets/kora-banner.png';
import { useAuth } from '../contexts/AuthContext'
import TarjetaGamificacion from '../components/TarjetaGamificacion'
import { BookOpen, MessageCircle, ArrowRight, Award, CalendarDays, Clock, Dumbbell, Gamepad2, LibraryBig, Target, TrendingUp, Video } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import CalendarioInicio from '../components/CalendarioInicio'
import KoraEstudiantePanel from '../components/KoraEstudiantePanel'
import CompanerosAula from '../components/CompanerosAula'
import ProgresoEstudiante from '../components/ProgresoEstudiante'
import { useCalendarEvents } from '../contexts/CalendarEventsContext'
import { textoPlanoEnriquecido } from '../lib/contenidoEnriquecido'
import MotivacionEstudiante from '../components/MotivacionEstudiante'
import AvisosEscolares from '../components/AvisosEscolares'



export default function Inicio() {
  const { user } = useAuth()
  const { t, i18n } = useTranslation()
  const { events, loading: cargandoEventos } = useCalendarEvents()
  const proximaActividad = events.find((evento) => new Date(evento.dueAt).getTime() >= Date.now())
  const fechaHoy = new Intl.DateTimeFormat(i18n.resolvedLanguage, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date())
  const fechaProxima = proximaActividad
    ? new Intl.DateTimeFormat(i18n.resolvedLanguage, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(proximaActividad.dueAt))
    : ''

  return (
    <div className="edu-student-home mx-auto max-w-7xl space-y-6 px-4 py-5 sm:px-6">

<header className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-eduai-deep to-eduai-primary p-6 text-white shadow-lg sm:p-8">

  <div className="relative z-10 min-w-0">

    <div>

      <p className="mb-1 text-sm font-semibold uppercase tracking-wider text-blue-200">
        {t('layout.student')}
      </p>

<h1 className="edu-saludo">
  <span className="edu-hola">¡Hola, </span>
  <span className="edu-nombre">
    {user?.nombre || t('login.student')}
  </span>
  <span className="edu-hola">!</span>
</h1>

<h2 className="edu-bienvenida">
  Bienvenid@ a <span>EDUAI</span>
</h2>

      <p className="mt-2 text-sm text-blue-100 sm:text-base">
        {t('student_home.keep_learning')}
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-2 text-xs font-medium text-blue-50 sm:text-sm">

        {(user?.grado || user?.seccion) && (
          <span className="rounded-full bg-white/10 px-3 py-1.5">
            {t('student_home.grade_section', {
              grade: user?.grado || t('my_schedule.no_grade'),
              section: user?.seccion || t('assistant.no_class'),
            })}
          </span>
        )}

        <span className="rounded-full bg-white/10 px-3 py-1.5 capitalize">
          {fechaHoy}
        </span>

      </div>

    </div>

  </div>

  <div className="absolute -right-8 -top-12 h-40 w-40 rounded-full bg-white/10" />

  <div className="absolute -bottom-16 right-24 h-32 w-32 rounded-full bg-white/5" />

<div className="relative z-10 edu-proxima-actividad">

    <Link
      to={proximaActividad?.href || '/actividades'}
      className="flex min-w-0 items-center gap-3 rounded-2xl border border-white/15 bg-white/10 p-4 text-left backdrop-blur-sm transition"
    >

      <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl bg-white/15">

        {proximaActividad?.source === 'evaluation'
          ? <Award className="h-5 w-5" />
          : proximaActividad?.source === 'class_content'
            ? <BookOpen className="h-5 w-5" />
            : <Clock className="h-5 w-5" />
        }

      </span>

      <span className="min-w-0">

        <span className="block text-xs font-semibold uppercase tracking-wide text-blue-100">
          {t('student_home.next_activity')}
        </span>

        {cargandoEventos ? (

          <span className="mt-1 block text-sm">
            {t('student_home.loading_next_activity')}
          </span>

        ) : proximaActividad ? (

          <>
            <span className="mt-1 block text-sm font-bold">
              {textoPlanoEnriquecido(proximaActividad.title)}
            </span>

            <span className="mt-1 block text-xs text-blue-100">
              {fechaProxima}
            </span>
          </>

        ) : (

          <span className="mt-1 block text-sm">
            {t('student_home.no_next_activity')}
          </span>

        )}

      </span>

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
  alt="KORA"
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

<div className="edu-avance-card">
  <ProgresoEstudiante />
</div>


      <AvisosEscolares />

      <nav aria-label={t('dashboard.quick_access')} className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        <Link to="/mis-calificaciones" className="group flex min-h-20 items-center gap-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-eduai-primary/30 hover:shadow-md dark:border-gray-700 dark:bg-eduai-surface">
          <span className="rounded-xl bg-amber-50 p-2.5 text-amber-600 dark:bg-amber-900/30 dark:text-amber-300"><Award className="h-5 w-5" /></span>
          <span className="min-w-0 flex-1 text-sm font-bold text-eduai-deep dark:text-white">{t('sidebar.mis_calificaciones')}</span>
          <ArrowRight className="h-4 w-4 text-gray-400 transition group-hover:translate-x-1" />
        </Link>
        <Link to="/horario" className="group flex min-h-20 items-center gap-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-eduai-primary/30 hover:shadow-md dark:border-gray-700 dark:bg-eduai-surface">
          <span className="rounded-xl bg-blue-50 p-2.5 text-eduai-primary dark:bg-blue-900/30"><CalendarDays className="h-5 w-5" /></span>
          <span className="min-w-0 flex-1 text-sm font-bold text-eduai-deep dark:text-white">{t('sidebar.mi_horario')}</span>
          <ArrowRight className="h-4 w-4 text-gray-400 transition group-hover:translate-x-1" />
        </Link>
        <Link to="/clases" className="group flex min-h-20 items-center gap-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-eduai-primary/30 hover:shadow-md dark:border-gray-700 dark:bg-eduai-surface">
          <span className="rounded-xl bg-violet-50 p-2.5 text-violet-600 dark:bg-violet-900/30 dark:text-violet-300"><BookOpen className="h-5 w-5" /></span>
          <span className="min-w-0 flex-1 text-sm font-bold text-eduai-deep dark:text-white">{t('dashboard.my_classes')}</span>
          <ArrowRight className="h-4 w-4 text-gray-400 transition group-hover:translate-x-1" />
        </Link>
        <Link to="/chats" className="group flex min-h-20 items-center gap-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-eduai-primary/30 hover:shadow-md dark:border-gray-700 dark:bg-eduai-surface">
          <span className="rounded-xl bg-emerald-50 p-2.5 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-300"><MessageCircle className="h-5 w-5" /></span>
          <span className="min-w-0 flex-1 text-sm font-bold text-eduai-deep dark:text-white">{t('dashboard.open_chat')}</span>
          <ArrowRight className="h-4 w-4 text-gray-400 transition group-hover:translate-x-1" />
        </Link>
        <Link to="/actividades" className="group flex min-h-20 items-center gap-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-eduai-primary/30 hover:shadow-md dark:border-gray-700 dark:bg-eduai-surface">
          <span className="rounded-xl bg-rose-50 p-2.5 text-rose-600 dark:bg-rose-900/30 dark:text-rose-300"><Clock className="h-5 w-5" /></span>
          <span className="min-w-0 flex-1 text-sm font-bold text-eduai-deep dark:text-white">{t('student_home.quick_pending_tasks')}</span>
          <ArrowRight className="h-4 w-4 text-gray-400 transition group-hover:translate-x-1" />
        </Link>
      </nav>

      <MotivacionEstudiante />

   <section className="edu-explora" aria-labelledby="student-discover-title">
        <h2 id="student-discover-title" className="mb-3 text-lg font-bold text-eduai-deep dark:text-white">
          {t('student_home.explore_title')}
        </h2>
<div className="edu-learning-grid grid grid-cols-2 gap-3 lg:grid-cols-3">
          <Link to="/mis-calificaciones" className="group rounded-2xl border border-gray-100 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md dark:border-gray-700 dark:bg-eduai-surface">
            <TrendingUp className="mb-3 h-5 w-5 text-eduai-primary" />
            <span className="block text-sm font-bold text-eduai-deep dark:text-white">{t('student_home.progress_link')}</span>
            <ArrowRight className="mt-3 h-4 w-4 text-gray-400 transition group-hover:translate-x-1" />
          </Link>
          <Link to="/materiales" className="group rounded-2xl border border-gray-100 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md dark:border-gray-700 dark:bg-eduai-surface">
            <LibraryBig className="mb-3 h-5 w-5 text-indigo-500" />
            <span className="block text-sm font-bold text-eduai-deep dark:text-white">{t('student_home.library_link')}</span>
            <ArrowRight className="mt-3 h-4 w-4 text-gray-400 transition group-hover:translate-x-1" />
          </Link>
          <Link to="/simuladores" className="group rounded-2xl border border-gray-100 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md dark:border-gray-700 dark:bg-eduai-surface">
            <Dumbbell className="mb-3 h-5 w-5 text-emerald-600" />
            <span className="block text-sm font-bold text-eduai-deep dark:text-white">{t('student_home.practice_link')}</span>
            <ArrowRight className="mt-3 h-4 w-4 text-gray-400 transition group-hover:translate-x-1" />
          </Link>
          <Link to="/objetivos" className="group rounded-2xl border border-gray-100 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md dark:border-gray-700 dark:bg-eduai-surface">
            <Target className="mb-3 h-5 w-5 text-amber-600" />
            <span className="block text-sm font-bold text-eduai-deep dark:text-white">{t('student_home.goals_link')}</span>
            <ArrowRight className="mt-3 h-4 w-4 text-gray-400 transition group-hover:translate-x-1" />
          </Link>
          <Link to="/youtube" className="group rounded-2xl border border-gray-100 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md dark:border-gray-700 dark:bg-eduai-surface">
            <Video className="mb-3 h-5 w-5 text-rose-500" />
            <span className="block text-sm font-bold text-eduai-deep dark:text-white">{t('sidebar.youtube')}</span>
            <ArrowRight className="mt-3 h-4 w-4 text-gray-400 transition group-hover:translate-x-1" />
          </Link>
          <Link to="/kahoot" className="group rounded-2xl border border-gray-100 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md dark:border-gray-700 dark:bg-eduai-surface">
            <Gamepad2 className="mb-3 h-5 w-5 text-violet-500" />
            <span className="block text-sm font-bold text-eduai-deep dark:text-white">{t('student_kahoot.menu')}</span>
            <ArrowRight className="mt-3 h-4 w-4 text-gray-400 transition group-hover:translate-x-1" />
          </Link>
        </div>
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(280px,0.8fr)]">
<div className="edu-kora-columna">

  <KoraEstudiantePanel />

  <div className="edu-circuito-kora" aria-hidden="true">
    <svg viewBox="0 0 720 130">
      <g className="circuito-cyan">
        <path d="M0 85 H100 L150 35 H245 L285 75 H420 L470 25 H630 L690 65 H720" />
        <path d="M0 105 H130 L180 55 H230 L270 95 H440 L490 45 H610" />
        <circle cx="610" cy="45" r="4" />
        <circle cx="245" cy="35" r="4" />
      </g>

      <g className="circuito-lila">
        <path d="M30 23 H120 L160 63 H200" />
        <path d="M320 115 H500 L540 75 H670" />
        <circle cx="200" cy="63" r="4" />
        <circle cx="670" cy="75" r="4" />
      </g>

      <g className="circuito-estrellas">
        <text x="80" y="45">✦</text>
        <text x="350" y="30">✧</text>
        <text x="565" y="115">✦</text>
        <text x="650" y="20">✧</text>
        <text x="290" y="120">✦</text>
      </g>

      <path
        className="circuito-energia"
        d="M0 85 H100 L150 35 H245 L285 75 H420 L470 25 H630 L690 65 H720"
      />
    </svg>
  </div>

</div>
        <TarjetaGamificacion />
      </div>
      <CompanerosAula />
<div className="edu-calendario-cosmic">
  <CalendarioInicio />
</div>
    </div>
  )
}
import './InicioEstudiante.css'