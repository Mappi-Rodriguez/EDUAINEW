import './Asistencia.css'
import koraAsistencia from '../assets/kora-asistencia.png'
import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, CheckCheck, LoaderCircle, Save, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../contexts/AuthContext'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { CLASES_EDUAI } from '../data/clases'

type EstadoAsistencia = '' | 'present' | 'late' | 'absent'

interface AlumnoAsistencia {
  id: string
  first_name: string
  last_name: string
  status: EstadoAsistencia
}

interface RegistroAsistencia {
  student_id: string
  status: Exclude<EstadoAsistencia, ''>
}

interface DiaAsistencia {
  attendance_date: string
  present_count: number
  late_count: number
  absent_count: number
  total_count: number
}

function fechaLocalActual() {
  const ahora = new Date()
  const mes = String(ahora.getMonth() + 1).padStart(2, '0')
  const dia = String(ahora.getDate()).padStart(2, '0')
  return `${ahora.getFullYear()}-${mes}-${dia}`
}

export default function Asistencia() {
  const { t, i18n } = useTranslation()
  const { user } = useAuth()
  const [claseId, setClaseId] = useState(String(CLASES_EDUAI[0]?.id ?? ''))
  const [fecha, setFecha] = useState(fechaLocalActual)
  const [alumnos, setAlumnos] = useState<AlumnoAsistencia[]>([])
  const [diasGuardados, setDiasGuardados] = useState<DiaAsistencia[]>([])
  const [cargando, setCargando] = useState(true)
  const [guardando, setGuardando] = useState(false)
  const [estado, setEstado] = useState('')

  const clase = useMemo(
    () => CLASES_EDUAI.find((item) => String(item.id) === claseId),
    [claseId],
  )

  useEffect(() => {
    let cancelado = false

    const cargar = async () => {
      if (user?.rol !== 'teacher') {
        setCargando(false)
        return
      }
      if (!isSupabaseConfigured) {
        setEstado(t('attendance.supabase_required'))
        setCargando(false)
        return
      }
      if (!clase) {
        setEstado(t('attendance.class_required'))
        setCargando(false)
        return
      }

      setCargando(true)
      setEstado('')
      setAlumnos([])
      setDiasGuardados([])
      try {
        const [alumnosResult, asistenciaResult, diasResult] = await Promise.all([
          supabase
            .from('profiles')
            .select('id,first_name,last_name')
            .eq('role', 'student')
            .eq('grade', clase.grado)
            .eq('section', clase.seccion)
            .order('last_name'),
          supabase
            .from('class_attendance')
            .select('student_id,status')
            .eq('teacher_id', user.id)
            .eq('class_grade', clase.grado)
            .eq('class_section', clase.seccion)
            .eq('attendance_date', fecha),
          supabase.rpc('get_class_attendance_days', {
            target_grade: clase.grado,
            target_section: clase.seccion,
          }),
        ])

        if (cancelado) return

        const errores = [alumnosResult.error, asistenciaResult.error, diasResult.error].filter(Boolean)
        if (errores.length > 0) {
          const error = errores[0]
          setEstado(errores.some((item) => item?.code === 'PGRST205' || item?.code === 'PGRST202')
            ? t('attendance.migration_required')
            : t('attendance.load_error', { error: error?.message || t('common.connection_error') }))
        }

        const marcas = new Map(
          ((asistenciaResult.data || []) as RegistroAsistencia[])
            .map((registro) => [registro.student_id, registro.status]),
        )
        setAlumnos(((alumnosResult.data || []) as Omit<AlumnoAsistencia, 'status'>[])
          .map((alumno) => ({
            ...alumno,
            status: marcas.get(alumno.id) || '',
          })))
        setDiasGuardados((diasResult.data || []) as DiaAsistencia[])
      } catch (error) {
        if (!cancelado) {
          setEstado(t('attendance.load_error', {
            error: error instanceof Error ? error.message : t('common.connection_error'),
          }))
        }
      } finally {
        if (!cancelado) setCargando(false)
      }
    }

    void cargar()
    return () => { cancelado = true }
  }, [user, clase, fecha, t])

  const conteos = useMemo(() => ({
    present: alumnos.filter((alumno) => alumno.status === 'present').length,
    late: alumnos.filter((alumno) => alumno.status === 'late').length,
    absent: alumnos.filter((alumno) => alumno.status === 'absent').length,
    pending: alumnos.filter((alumno) => !alumno.status).length,
  }), [alumnos])

  const actualizarEstado = (studentId: string, status: EstadoAsistencia) => {
    setEstado('')
    setAlumnos((anteriores) => anteriores.map((alumno) =>
      alumno.id === studentId ? { ...alumno, status } : alumno
    ))
  }

  const marcarTodosPresentes = () => {
    setEstado('')
    setAlumnos((anteriores) => anteriores.map((alumno) => ({ ...alumno, status: 'present' })))
  }

  const guardarAsistencia = async () => {
    if (!user || !clase || guardando || alumnos.length === 0) return
    if (conteos.pending > 0) {
      setEstado(t('attendance.pending_students', { count: conteos.pending }))
      return
    }

    setGuardando(true)
    setEstado('')
    const registros = alumnos.map((alumno) => ({
      teacher_id: user.id,
      student_id: alumno.id,
      class_grade: clase.grado,
      class_section: clase.seccion,
      attendance_date: fecha,
      status: alumno.status as Exclude<EstadoAsistencia, ''>,
    }))

    const { error } = await supabase
      .from('class_attendance')
      .upsert(registros, {
        onConflict: 'teacher_id,class_grade,class_section,student_id,attendance_date',
      })

    setGuardando(false)
    if (error) {
      setEstado(error.code === 'PGRST205'
        ? t('attendance.migration_required')
        : t('attendance.save_error', { error: error.message }))
      return
    }

    const resumen: DiaAsistencia = {
      attendance_date: fecha,
      present_count: conteos.present,
      late_count: conteos.late,
      absent_count: conteos.absent,
      total_count: alumnos.length,
    }
    setDiasGuardados((dias) => [
      resumen,
      ...dias.filter((dia) => dia.attendance_date !== fecha),
    ].sort((a, b) => b.attendance_date.localeCompare(a.attendance_date)))
    setEstado(t('attendance.saved_for_date', {
      date: new Date(`${fecha}T00:00:00`).toLocaleDateString(i18n.resolvedLanguage, {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }),
    }))
  }

  if (user?.rol !== 'teacher') {
    return (
      <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-900/20 dark:text-amber-200">
        {t('attendance.teacher_only')}
      </p>
    )
  }

  return (
   <div className="edu-asistencia mx-auto max-w-7xl space-y-6 p-6">

  <header className="as-banner">

    <div className="as-content">

      <h1 className="as-title">
        {t('attendance.title')}
      </h1>

      <div className="as-line" />

    </div>

    <div className="as-illustration">
      <img src={koraAsistencia} alt="" />
    </div>

    <div className="as-stars" aria-hidden="true">
      <span>✦</span>
      <span>✧</span>
      <span>✦</span>
      <span>✧</span>
      <span>✦</span>
      <span>✧</span>
    </div>

  </header>

      {estado && (
        <p role="status" className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900 dark:border-blue-900 dark:bg-blue-900/20 dark:text-blue-100">
          {estado}
        </p>
      )}

      <section className="grid gap-4 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-eduai-surface sm:grid-cols-2">
        <label className="text-sm font-semibold text-gray-700 dark:text-gray-200">
          {t('attendance.grade_class')}
          <select
            value={claseId}
            onChange={(event) => setClaseId(event.target.value)}
            className="mt-1.5 w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 dark:border-gray-600 dark:bg-eduai-deep/30"
          >
            {CLASES_EDUAI.map((item) => (
              <option key={item.id} value={item.id}>
                {item.grado} · {item.materia} — {item.seccion}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-semibold text-gray-700 dark:text-gray-200">
          {t('attendance.date')}
          <span className="mt-1.5 flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 dark:border-gray-600 dark:bg-eduai-deep/30">
            <CalendarDays className="h-4 w-4 text-gray-400" />
            <input
              required
              type="date"
              value={fecha}
              onChange={(event) => setFecha(event.target.value)}
              className="w-full bg-transparent py-2.5 outline-none dark:text-white"
            />
          </span>
        </label>
      </section>

      {clase && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-eduai-deep dark:text-white">{clase.materia} · {clase.grado}</h2>
              <p className="text-sm text-gray-500 dark:text-gray-400">{clase.seccion}</p>
            </div>
            <div className="flex flex-wrap gap-2 text-xs font-semibold">
              <span className="rounded-full bg-green-50 px-3 py-1.5 text-green-700 dark:bg-green-900/30 dark:text-green-200">{t('attendance.present')}: {conteos.present}</span>
              <span className="rounded-full bg-amber-50 px-3 py-1.5 text-amber-700 dark:bg-amber-900/30 dark:text-amber-200">{t('attendance.late')}: {conteos.late}</span>
              <span className="rounded-full bg-red-50 px-3 py-1.5 text-red-700 dark:bg-red-900/30 dark:text-red-200">{t('attendance.absent')}: {conteos.absent}</span>
            </div>
          </div>

          <section className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-eduai-surface">
            <h3 className="mb-3 font-semibold text-eduai-deep dark:text-white">{t('attendance.saved_days')}</h3>
            {diasGuardados.length === 0 ? (
              <p className="text-sm text-gray-500 dark:text-gray-400">{t('attendance.no_saved_days')}</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {diasGuardados.map((dia) => (
                  <button
                    key={dia.attendance_date}
                    type="button"
                    onClick={() => setFecha(dia.attendance_date)}
                    aria-pressed={fecha === dia.attendance_date}
                    className={`rounded-lg border px-3 py-2 text-left text-sm ${
                      fecha === dia.attendance_date
                        ? 'border-eduai-primary bg-eduai-primary/10 text-eduai-deep dark:text-white'
                        : 'border-gray-200 text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-eduai-deep/30'
                    }`}
                  >
                    <span className="block font-semibold">
                      {new Date(`${dia.attendance_date}T00:00:00`).toLocaleDateString(i18n.resolvedLanguage, {
                        day: '2-digit',
                        month: '2-digit',
                        year: 'numeric',
                      })}
                    </span>
                    <span className="mt-1 block text-xs text-gray-500 dark:text-gray-400">
                      {t('attendance.present')}: {dia.present_count} · {t('attendance.late')}: {dia.late_count} · {t('attendance.absent')}: {dia.absent_count}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
              <Users className="h-4 w-4" />
              {t('attendance.students_count', { count: alumnos.length })}
              {conteos.pending > 0 && ` · ${t('attendance.pending_count', { count: conteos.pending })}`}
            </p>
            <button
              type="button"
              onClick={marcarTodosPresentes}
              disabled={alumnos.length === 0 || cargando}
              className="inline-flex items-center gap-2 rounded-lg border border-green-300 px-3 py-2 text-sm font-semibold text-green-700 hover:bg-green-50 disabled:opacity-50 dark:border-green-800 dark:text-green-300 dark:hover:bg-green-900/20"
            >
              <CheckCheck className="h-4 w-4" />
              {t('attendance.mark_all_present')}
            </button>
          </div>

          {cargando ? (
            <div className="flex items-center justify-center gap-2 py-12 text-gray-500">
              <LoaderCircle className="h-5 w-5 animate-spin" />
              {t('attendance.loading')}
            </div>
          ) : alumnos.length === 0 ? (
            <p className="rounded-xl border border-dashed border-gray-300 p-8 text-center text-sm text-gray-500 dark:border-gray-700">
              {t('attendance.no_students')}
            </p>
          ) : (
            <div className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white dark:divide-gray-700 dark:border-gray-700 dark:bg-eduai-surface">
              {alumnos.map((alumno, index) => (
                <div key={alumno.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <p className="font-medium text-gray-800 dark:text-white">
                    <span className="mr-3 text-sm text-gray-400">{index + 1}.</span>
                    {alumno.last_name}, {alumno.first_name}
                  </p>
                  <select
                    value={alumno.status}
                    onChange={(event) => actualizarEstado(alumno.id, event.target.value as EstadoAsistencia)}
                    aria-label={t('attendance.mark_student', { name: `${alumno.first_name} ${alumno.last_name}` })}
                    className={`min-w-40 rounded-lg border px-3 py-2 text-sm font-semibold ${
                      alumno.status === 'present'
                        ? 'border-green-200 bg-green-50 text-green-800 dark:border-green-800 dark:bg-green-900/20 dark:text-green-200'
                        : alumno.status === 'late'
                          ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-200'
                          : alumno.status === 'absent'
                            ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-900/20 dark:text-red-200'
                            : 'border-gray-200 bg-white text-gray-600 dark:border-gray-600 dark:bg-eduai-deep/30 dark:text-gray-300'
                    }`}
                  >
                    <option value="">{t('attendance.unmarked')}</option>
                    <option value="present">{t('attendance.present')}</option>
                    <option value="late">{t('attendance.late')}</option>
                    <option value="absent">{t('attendance.absent')}</option>
                  </select>
                </div>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => void guardarAsistencia()}
            disabled={guardando || cargando || alumnos.length === 0 || conteos.pending > 0}
            className="inline-flex items-center gap-2 rounded-lg bg-eduai-primary px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
          >
            {guardando ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {t('attendance.save')}
          </button>
        </section>
      )}
    </div>
  )
}
