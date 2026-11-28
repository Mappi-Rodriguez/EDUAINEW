type Role = 'student' | 'teacher' | 'admin'
export type VoiceLanguage = 'es' | 'en'

interface Section {
  path?: string
  roles: Role[]
  names: string[]
  label: Record<VoiceLanguage, string>
  help: Record<VoiceLanguage, string>
}

const everyone: Role[] = ['student', 'teacher', 'admin']
const school: Role[] = ['student', 'teacher']

const sections: Section[] = [
  { path: '/', roles: everyone, names: ['inicio', 'home'], label: { es: 'Inicio', en: 'Home' }, help: { es: 'Inicio reúne los accesos y novedades de tu cuenta.', en: 'Home brings together shortcuts and updates for your account.' } },
  { path: '/clases', roles: school, names: ['mis clases', 'clases', 'my classes', 'classes'], label: { es: 'Mis clases', en: 'My classes' }, help: { es: 'En Mis clases abre una clase para consultar sus contenidos y actividades.', en: 'In My classes, open a class to see its content and activities.' } },
  { path: '/horario', roles: ['student'], names: ['mi horario', 'horario', 'schedule', 'timetable'], label: { es: 'Mi horario', en: 'My schedule' }, help: { es: 'En Mi horario puedes consultar las horas de tus clases.', en: 'In My schedule you can check your class times.' } },
  { path: '/objetivos', roles: ['student'], names: ['mis objetivos', 'objetivos', 'my goals', 'goals'], label: { es: 'Mis objetivos', en: 'My goals' }, help: { es: 'En Mis objetivos puedes gestionar tus metas de aprendizaje.', en: 'In My goals you can manage your learning goals.' } },
  { path: '/calendario', roles: ['teacher'], names: ['calendario', 'calendar'], label: { es: 'Calendario', en: 'Calendar' }, help: { es: 'En el calendario puedes consultar y organizar actividades.', en: 'In the calendar you can view and organize activities.' } },
  { path: '/mis-calificaciones', roles: ['student'], names: ['mis calificaciones', 'calificaciones', 'notas', 'nota', 'my grades', 'grades', 'grade'], label: { es: 'Mis calificaciones', en: 'My grades' }, help: { es: 'En Mis calificaciones puedes consultar tus notas y promedio. Para solicitar una nota abre Mis trabajos.', en: 'In My grades you can check your grades and average. To request a grade, open My assignments.' } },
  { path: '/calificaciones', roles: ['teacher'], names: ['calificaciones', 'notas', 'nota', 'grades', 'grade', 'gradebook'], label: { es: 'Calificaciones', en: 'Gradebook' }, help: { es: 'En Calificaciones puedes registrar notas y revisar solicitudes de nota.', en: 'In Gradebook you can record grades and review grade requests.' } },
  { path: '/actividades', roles: school, names: ['actividades', 'tareas', 'activities', 'tasks'], label: { es: 'Actividades', en: 'Activities' }, help: { es: 'En Actividades puedes consultar las tareas y fechas del calendario.', en: 'In Activities you can see tasks and calendar dates.' } },
  { path: '/materiales', roles: school, names: ['material de clase', 'biblioteca educativa', 'materiales', 'class materials', 'educational library', 'materials'], label: { es: 'Materiales', en: 'Materials' }, help: { es: 'En Materiales puedes consultar recursos educativos de tus clases.', en: 'In Materials you can find educational resources for your classes.' } },
  { path: '/trabajos', roles: ['student'], names: ['mis trabajos', 'trabajos', 'entregas', 'my assignments', 'assignments', 'submissions'], label: { es: 'Mis trabajos', en: 'My assignments' }, help: { es: 'En Mis trabajos revisa tus entregas y solicita una nota al profesor.', en: 'In My assignments, check your submissions and request a grade from your teacher.' } },
  { path: '/estudiantes', roles: ['teacher'], names: ['mis estudiantes', 'estudiantes', 'alumnos', 'my students', 'students'], label: { es: 'Mis estudiantes', en: 'My students' }, help: { es: 'En Mis estudiantes puedes consultar la información de tus alumnos.', en: 'In My students you can review student information.' } },
  { path: '/analitica-educativa', roles: ['teacher'], names: ['analitica educativa', 'analitica', 'analytics'], label: { es: 'Analítica educativa', en: 'Educational analytics' }, help: { es: 'En Analítica educativa puedes revisar el seguimiento de tus clases.', en: 'In Educational analytics you can review your classes’ progress.' } },
  { path: '/ruleta', roles: ['teacher'], names: ['ruleta', 'sorteo', 'spinner', 'student spinner'], label: { es: 'Ruleta de estudiantes', en: 'Student spinner' }, help: { es: 'En la ruleta elige una clase y sortea un estudiante.', en: 'In the student spinner, choose a class and draw a student.' } },
  { path: '/cronometro', roles: ['teacher'], names: ['cronometro', 'stopwatch', 'cuenta regresiva', 'countdown'], label: { es: 'Cronómetro', en: 'Stopwatch' }, help: { es: 'En Cronómetro puedes medir el tiempo o configurar una cuenta regresiva con minutos y segundos. Ambos permiten iniciar, pausar y reiniciar, siguen al cambiar de sección y la cuenta regresiva avisa al terminar.', en: 'In Stopwatch you can measure elapsed time or set a countdown in minutes and seconds. Both support start, pause and reset and keep running across sections. The countdown notifies you when time is up.' } },
  { path: '/asistencia', roles: ['teacher'], names: ['asistencia', 'attendance'], label: { es: 'Asistencia', en: 'Attendance' }, help: { es: 'En Asistencia puedes gestionar el registro de asistencia.', en: 'In Attendance you can manage attendance records.' } },
  { path: '/familias-citas', roles: ['teacher'], names: ['familias y citas', 'familias', 'citas', 'families', 'appointments'], label: { es: 'Familias y citas', en: 'Families and appointments' }, help: { es: 'En Familias y citas puedes consultar y organizar citas.', en: 'In Families and appointments you can view and organize appointments.' } },
  { path: '/chats', roles: school, names: ['mensajes', 'mensajeria', 'chats', 'chat', 'messages', 'grupo', 'grupos', 'group', 'groups'], label: { es: 'Mensajes', en: 'Messages' }, help: { es: 'En Mensajes puedes conversar; los estudiantes también pueden crear grupos de clase.', en: 'In Messages you can chat; students can also create class groups.' } },
  { path: '/asistente', roles: ['student'], names: ['asistente', 'kora', 'assistant'], label: { es: 'Asistente Kora', en: 'Kora assistant' }, help: { es: 'En el asistente puedes escribirle preguntas a Kora.', en: 'In the assistant you can type questions for Kora.' } },
  { path: '/asistente-kora', roles: ['teacher'], names: ['asistente', 'kora', 'assistant'], label: { es: 'Asistente Kora', en: 'Kora assistant' }, help: { es: 'En el asistente puedes escribirle preguntas a Kora.', en: 'In the assistant you can type questions for Kora.' } },
  { path: '/youtube', roles: school, names: ['youtube', 'videos'], label: { es: 'YouTube', en: 'YouTube' }, help: { es: 'En YouTube puedes elegir videos para reproducir dentro de EDUAI.', en: 'In YouTube you can choose videos to play inside EDUAI.' } },
  { path: '/pausa-sonora', roles: ['student'], names: ['rincon musical', 'pausa sonora', 'musica', 'music corner', 'sound space', 'music'], label: { es: 'Rincón musical', en: 'Music corner' }, help: { es: 'En Rincón musical puedes escuchar la lista de tu salón y sugerir canciones al profesor.', en: 'In Music corner you can listen to your class playlist and suggest songs to your teacher.' } },
  { path: '/pausa-sonora', roles: ['teacher'], names: ['rincon musical', 'pausa sonora', 'musica', 'music corner', 'sound space', 'music'], label: { es: 'Rincón musical', en: 'Music corner' }, help: { es: 'En Rincón musical puedes crear listas de música por salón y aprobar sugerencias.', en: 'In Music corner you can create class music playlists and approve suggestions.' } },
  { path: '/kahoot', roles: school, names: ['edunix', 'kahoot'], label: { es: 'Edunix', en: 'Edunix' }, help: { es: 'Edunix ofrece acceso a juegos de preguntas.', en: 'Edunix gives you access to quiz games.' } },
  { path: '/simuladores', roles: school, names: ['simuladores', 'simulador', 'nobook', 'simulators', 'simulator'], label: { es: 'NoBook', en: 'NoBook' }, help: { es: 'En Simuladores puedes abrir NoBook junto al menú lateral.', en: 'In Simulators you can open NoBook beside the sidebar.' } },
  { path: '/presentaciones', roles: ['teacher'], names: ['estudio de presentaciones', 'presentation studio', 'plus ai', 'presentaciones', 'presentations', 'gamma', 'gama', 'canva'], label: { es: 'Estudio de presentaciones', en: 'Presentation Studio' }, help: { es: 'En Estudio de presentaciones puedes crear diapositivas de temas generales, editar el texto y diseño, añadir imágenes propias, ordenar las diapositivas, guardar y descargar PDF o PowerPoint. Cada diapositiva tiene una ilustración diferente y puedes elegir entre ocho paletas de colores. Solo docentes. Requiere configurar el servicio autorizado por EDUAI.', en: 'In Presentation Studio you can create general-topic slides, edit text and design, add your own images, reorder slides, save and download PDF or PowerPoint. Each slide has a different illustration, with eight color palettes to choose from. Teachers only. EDUAI’s approved service must be configured.' } },
  { path: '/perfil', roles: everyone, names: ['mi perfil', 'perfil', 'my profile', 'profile'], label: { es: 'Perfil', en: 'Profile' }, help: { es: 'En Perfil puedes consultar y editar tus datos permitidos.', en: 'In Profile you can view and edit your permitted details.' } },
  { roles: everyone, names: ['configuracion', 'ajustes', 'settings'], label: { es: 'Configuración', en: 'Settings' }, help: { es: 'Abre el engranaje del menú para cambiar el idioma o el tema y acceder a tu perfil.', en: 'Open the sidebar gear to change the language or theme and access your profile.' } },
  { path: '/usuarios', roles: ['admin'], names: ['usuarios', 'users'], label: { es: 'Usuarios', en: 'Users' }, help: { es: 'En Usuarios la administración verificada puede asignar roles y clases.', en: 'In Users verified administrators can assign roles and classes.' } },
  { roles: school, names: ['workspace', 'espacio de trabajo'], label: { es: 'Workspace', en: 'Workspace' }, help: { es: 'Abre una actividad de clase y elige Workspace para ver la ficha, guardar respuestas y entregarla.', en: 'Open a class activity and choose Workspace to view the worksheet, save answers and submit it.' } },
  { roles: everyone, names: ['notificaciones', 'campanita', 'campana', 'notifications', 'notification bell'], label: { es: 'Notificaciones', en: 'Notifications' }, help: { es: 'La campana superior muestra avisos, incluidas las solicitudes de nota disponibles.', en: 'The bell at the top shows notifications, including available grade requests.' } },
]

const normalize = (text: string) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()

export function understandVoice(text: string, role: Role, language: VoiceLanguage) {
  const phrase = normalize(text)
  const padded = ` ${phrase} `
  const match = sections.filter(section => section.roles.includes(role))
    .flatMap(section => section.names.map(name => ({ section, name: normalize(name) })))
    .filter(({ name }) => padded.includes(` ${name} `))
    .sort((a, b) => b.name.length - a.name.length)[0]
  const isHelp = /\b(como|que|para que|ayuda|explica|explicame|how|what|help|explain)\b/.test(phrase)
  const isOpen = /\b(abrir|abre|ir|ve|vamos|lleva|llevame|mostrar|muestra|open|go|show|take)\b/.test(phrase)
  if (match && (isHelp || isOpen || phrase === match.name)) {
    const { section } = match
    return { message: isHelp || !section.path ? section.help[language] : language === 'es' ? `Abriendo ${section.label.es}.` : `Opening ${section.label.en}.`, path: !isHelp ? section.path : undefined }
  }
  return null
}
