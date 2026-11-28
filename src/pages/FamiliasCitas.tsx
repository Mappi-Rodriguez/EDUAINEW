import './FamiliasCitas.css'
import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, LoaderCircle, Phone, Plus, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../contexts/AuthContext'
import { isSupabaseConfigured, supabase } from '../lib/supabase'

interface Alumno {
  id: string
  first_name: string
  last_name: string
  grade: string | null
  section: string | null
}

interface ContactoFamiliar {
  id: string
  student_id: string
  family_name: string
  contact_name: string
  relationship: string
  phone: string
  notes: string
}

interface CitaFamiliar {
  id: string
  student_id: string
  family_contact_id: string
  scheduled_at: string
  meeting_type: 'in_person' | 'phone' | 'video_call'
  status: 'scheduled' | 'completed' | 'cancelled'
  notes: string
}

export default function FamiliasCitas() {
  const { t, i18n } = useTranslation()
  const { user } = useAuth()
  const [alumnos, setAlumnos] = useState<Alumno[]>([])
  const [contactos, setContactos] = useState<ContactoFamiliar[]>([])
  const [citas, setCitas] = useState<CitaFamiliar[]>([])
  const [cargando, setCargando] = useState(true)
  const [guardandoContacto, setGuardandoContacto] = useState(false)
  const [guardandoCita, setGuardandoCita] = useState(false)
  const [error, setError] = useState('')
  const [alumnoId, setAlumnoId] = useState('')
  const [nombreFamilia, setNombreFamilia] = useState('')
  const [nombreContacto, setNombreContacto] = useState('')
  const [parentesco, setParentesco] = useState('')
  const [telefono, setTelefono] = useState('')
  const [notasContacto, setNotasContacto] = useState('')
  const [contactoCitaId, setContactoCitaId] = useState('')
  const [fechaCita, setFechaCita] = useState('')
  const [tipoCita, setTipoCita] = useState<CitaFamiliar['meeting_type']>('in_person')
  const [notasCita, setNotasCita] = useState('')
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    let cancelado = false

    const cargar = async () => {
      if (user?.rol !== 'teacher') {
        setCargando(false)
        return
      }
      if (!isSupabaseConfigured) {
        setError(t('families.supabase_required'))
        setCargando(false)
        return
      }

      setCargando(true)
      setError('')
      try {
        const [alumnosResult, contactosResult, citasResult] = await Promise.all([
          supabase
            .from('profiles')
            .select('id,first_name,last_name,grade,section')
            .eq('role', 'student')
            .order('last_name'),
          supabase
            .from('student_family_contacts')
            .select('id,student_id,family_name,contact_name,relationship,phone,notes')
            .eq('teacher_id', user.id)
            .order('family_name'),
          supabase
            .from('family_appointments')
            .select('id,student_id,family_contact_id,scheduled_at,meeting_type,status,notes')
            .eq('teacher_id', user.id)
            .order('scheduled_at'),
        ])

        if (cancelado) return

        const errores = [alumnosResult.error, contactosResult.error, citasResult.error].filter(Boolean)
        if (errores.length > 0) {
          const errorTabla = errores.find((item) => item?.code === 'PGRST205')
          setError(errorTabla
            ? t('families.migration_required')
            : t('families.load_error', { error: errores.map((item) => item?.message).join(' · ') }))
        }
        setAlumnos((alumnosResult.data || []) as Alumno[])
        setContactos((contactosResult.data || []) as ContactoFamiliar[])
        setCitas((citasResult.data || []) as CitaFamiliar[])
      } catch (loadError) {
        if (!cancelado) {
          setError(t('families.load_error', {
            error: loadError instanceof Error ? loadError.message : t('common.connection_error'),
          }))
        }
      } finally {
        if (!cancelado) setCargando(false)
      }
    }

    void cargar()
    return () => { cancelado = true }
  }, [user, revision, t])

  const alumnosPorId = useMemo(() => new Map(alumnos.map((alumno) => [alumno.id, alumno])), [alumnos])
  const contactosPorId = useMemo(() => new Map(contactos.map((contacto) => [contacto.id, contacto])), [contactos])
  const nombreAlumno = (id: string) => {
    const alumno = alumnosPorId.get(id)
    return alumno
      ? `${alumno.first_name} ${alumno.last_name}`.trim()
      : t('families.student_unknown')
  }

  const guardarContacto = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!user || !alumnoId || guardandoContacto) return

    setGuardandoContacto(true)
    setError('')
    const { error: insertError } = await supabase.from('student_family_contacts').insert({
      teacher_id: user.id,
      student_id: alumnoId,
      family_name: nombreFamilia.trim(),
      contact_name: nombreContacto.trim(),
      relationship: parentesco.trim(),
      phone: telefono.trim(),
      notes: notasContacto.trim(),
    })

    setGuardandoContacto(false)
    if (insertError) {
      setError(t('families.save_contact_error', { error: insertError.message }))
      return
    }

    setNombreFamilia('')
    setNombreContacto('')
    setParentesco('')
    setTelefono('')
    setNotasContacto('')
    setRevision((value) => value + 1)
  }

  const guardarCita = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!user || !contactoCitaId || !fechaCita || guardandoCita) return

    const contacto = contactosPorId.get(contactoCitaId)
    const fecha = new Date(fechaCita)
    if (!contacto || Number.isNaN(fecha.getTime()) || fecha <= new Date()) {
      setError(t('families.invalid_appointment'))
      return
    }

    setGuardandoCita(true)
    setError('')
    const { error: insertError } = await supabase.from('family_appointments').insert({
      teacher_id: user.id,
      student_id: contacto.student_id,
      family_contact_id: contacto.id,
      scheduled_at: fecha.toISOString(),
      meeting_type: tipoCita,
      status: 'scheduled',
      notes: notasCita.trim(),
    })

    setGuardandoCita(false)
    if (insertError) {
      setError(t('families.save_appointment_error', { error: insertError.message }))
      return
    }

    setFechaCita('')
    setNotasCita('')
    setRevision((value) => value + 1)
  }

  const actualizarEstadoCita = async (cita: CitaFamiliar, status: CitaFamiliar['status']) => {
    if (!user) return
    setError('')
    const { error: updateError } = await supabase
      .from('family_appointments')
      .update({ status })
      .eq('id', cita.id)
      .eq('teacher_id', user.id)

    if (updateError) {
      setError(t('families.update_appointment_error', { error: updateError.message }))
      return
    }
    setRevision((value) => value + 1)
  }

  if (user?.rol !== 'teacher') {
    return (
      <div className="mx-auto max-w-4xl rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-900/20 dark:text-amber-200">
        {t('families.teacher_only')}
      </div>
    )
  }

return (
  <div className="edu-familias mx-auto max-w-6xl space-y-6 p-6">
  <header className="fc-banner">

    <div className="fc-banner-icon">
      <Users />
    </div>

    <div className="fc-banner-content">
      <h1 className="fc-title">
        Familias <span>y citas</span>
      </h1>

      <div className="fc-line" />
    </div>

    <div className="fc-stars" aria-hidden="true">
      <span>✦</span>
      <span>✧</span>
      <span>✦</span>
      <span>✧</span>
    </div>

  </header>

      {error && (
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-900/20 dark:text-amber-200">
          {error}
        </p>
      )}

      {cargando ? (
        <div className="flex items-center justify-center gap-2 py-12 text-gray-500">
          <LoaderCircle className="h-5 w-5 animate-spin" />
          {t('families.loading')}
        </div>
      ) : (
        <>
          <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
            <h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-eduai-deep dark:text-white">
              <Plus className="h-5 w-5 text-eduai-primary" />
              {t('families.add_contact')}
            </h2>
            <form onSubmit={(event) => void guardarContacto(event)} className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-medium text-gray-700 dark:text-gray-200">
                {t('families.student')}
                <select
                  required
                  value={alumnoId}
                  onChange={(event) => setAlumnoId(event.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 dark:border-gray-600 dark:bg-eduai-deep/30"
                >
                  <option value="">{t('families.select_student')}</option>
                  {alumnos.map((alumno) => (
                    <option key={alumno.id} value={alumno.id}>
                      {alumno.first_name} {alumno.last_name} · {alumno.grade || '—'} {alumno.section || ''}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-medium text-gray-700 dark:text-gray-200">
                {t('families.family_name')}
                <input required value={nombreFamilia} onChange={(event) => setNombreFamilia(event.target.value)} className="mt-1.5 w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 dark:border-gray-600 dark:bg-eduai-deep/30" />
              </label>
              <label className="text-sm font-medium text-gray-700 dark:text-gray-200">
                {t('families.contact_name')}
                <input required value={nombreContacto} onChange={(event) => setNombreContacto(event.target.value)} className="mt-1.5 w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 dark:border-gray-600 dark:bg-eduai-deep/30" />
              </label>
              <label className="text-sm font-medium text-gray-700 dark:text-gray-200">
                {t('families.relationship')}
                <input required value={parentesco} onChange={(event) => setParentesco(event.target.value)} placeholder={t('families.relationship_placeholder')} className="mt-1.5 w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 dark:border-gray-600 dark:bg-eduai-deep/30" />
              </label>
              <label className="text-sm font-medium text-gray-700 dark:text-gray-200">
                {t('families.phone')}
                <input required type="tel" value={telefono} onChange={(event) => setTelefono(event.target.value)} className="mt-1.5 w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 dark:border-gray-600 dark:bg-eduai-deep/30" />
              </label>
              <label className="text-sm font-medium text-gray-700 dark:text-gray-200">
                {t('families.notes')}
                <input value={notasContacto} onChange={(event) => setNotasContacto(event.target.value)} className="mt-1.5 w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 dark:border-gray-600 dark:bg-eduai-deep/30" />
              </label>
              <div className="sm:col-span-2">
                <button disabled={guardandoContacto || alumnos.length === 0} className="inline-flex items-center gap-2 rounded-lg bg-eduai-primary px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
                  {guardandoContacto ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                  {t('families.save_contact')}
                </button>
              </div>
            </form>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-eduai-deep dark:text-white">{t('families.contacts')}</h2>
            {contactos.length === 0 ? (
              <p className="rounded-xl border border-dashed border-gray-300 p-6 text-sm text-gray-500 dark:border-gray-700">{t('families.no_contacts')}</p>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {contactos.map((contacto) => (
                  <article key={contacto.id} className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-eduai-surface">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="font-bold text-gray-800 dark:text-white">{contacto.family_name}</h3>
                        <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">{contacto.contact_name} · {contacto.relationship}</p>
                      </div>
                      <Phone className="h-5 w-5 flex-shrink-0 text-eduai-primary" />
                    </div>
                    <p className="mt-3 text-sm text-gray-600 dark:text-gray-300">{t('families.student')}: {nombreAlumno(contacto.student_id)}</p>
                    <p className="mt-1 text-sm font-semibold text-eduai-deep dark:text-white">{t('families.phone')}: {contacto.phone}</p>
                    {contacto.notes && <p className="mt-1 text-xs text-gray-500">{contacto.notes}</p>}
                    <button
                      type="button"
                      onClick={() => {
                        setContactoCitaId(contacto.id)
                        document.getElementById('form-cita-familiar')?.scrollIntoView({ behavior: 'smooth' })
                      }}
                      className="mt-4 rounded-lg border border-eduai-primary/30 px-3 py-2 text-sm font-semibold text-eduai-primary hover:bg-eduai-primary/5"
                    >
                      {t('families.schedule')}
                    </button>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section id="form-cita-familiar" className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
            <h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-eduai-deep dark:text-white">
              <CalendarDays className="h-5 w-5 text-eduai-primary" />
              {t('families.schedule_appointment')}
            </h2>
            {contactos.length === 0 ? (
              <p className="text-sm text-gray-500 dark:text-gray-400">{t('families.add_contact_first')}</p>
            ) : (
              <form onSubmit={(event) => void guardarCita(event)} className="grid gap-4 sm:grid-cols-2">
                <label className="text-sm font-medium text-gray-700 dark:text-gray-200">
                  {t('families.family')}
                  <select required value={contactoCitaId} onChange={(event) => setContactoCitaId(event.target.value)} className="mt-1.5 w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 dark:border-gray-600 dark:bg-eduai-deep/30">
                    <option value="">{t('families.select_family')}</option>
                    {contactos.map((contacto) => (
                      <option key={contacto.id} value={contacto.id}>
                        {contacto.family_name} · {nombreAlumno(contacto.student_id)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-sm font-medium text-gray-700 dark:text-gray-200">
                  {t('families.date_time')}
                  <input required type="datetime-local" value={fechaCita} onChange={(event) => setFechaCita(event.target.value)} className="mt-1.5 w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 dark:border-gray-600 dark:bg-eduai-deep/30" />
                </label>
                <label className="text-sm font-medium text-gray-700 dark:text-gray-200">
                  {t('families.meeting_type')}
                  <select value={tipoCita} onChange={(event) => setTipoCita(event.target.value as CitaFamiliar['meeting_type'])} className="mt-1.5 w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 dark:border-gray-600 dark:bg-eduai-deep/30">
                    <option value="in_person">{t('families.in_person')}</option>
                    <option value="phone">{t('families.phone_call')}</option>
                    <option value="video_call">{t('families.video_call')}</option>
                  </select>
                </label>
                <label className="text-sm font-medium text-gray-700 dark:text-gray-200">
                  {t('families.notes')}
                  <input value={notasCita} onChange={(event) => setNotasCita(event.target.value)} className="mt-1.5 w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 dark:border-gray-600 dark:bg-eduai-deep/30" />
                </label>
                <div className="sm:col-span-2">
                  <button disabled={guardandoCita || !contactoCitaId} className="inline-flex items-center gap-2 rounded-lg bg-eduai-primary px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
                    {guardandoCita ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <CalendarDays className="h-4 w-4" />}
                    {t('families.save_appointment')}
                  </button>
                </div>
              </form>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-eduai-deep dark:text-white">{t('families.appointments')}</h2>
            {citas.length === 0 ? (
              <p className="rounded-xl border border-dashed border-gray-300 p-6 text-sm text-gray-500 dark:border-gray-700">{t('families.no_appointments')}</p>
            ) : (
              <div className="space-y-3">
                {citas.map((cita) => {
                  const contacto = contactosPorId.get(cita.family_contact_id)
                  return (
                    <article key={cita.id} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-eduai-surface">
                      <div>
                        <h3 className="font-semibold text-gray-800 dark:text-white">
                          {contacto?.family_name || t('families.family')} · {nombreAlumno(cita.student_id)}
                        </h3>
                        <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">
                          {new Date(cita.scheduled_at).toLocaleString(i18n.resolvedLanguage, { dateStyle: 'medium', timeStyle: 'short' })}
                          {' · '}{cita.meeting_type === 'phone'
                            ? t('families.phone_call')
                            : t(`families.${cita.meeting_type}`)}
                          {contacto ? ` · ${contacto.phone}` : ''}
                        </p>
                        {cita.notes && <p className="mt-1 text-xs text-gray-500">{cita.notes}</p>}
                        <span className={`mt-2 inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${cita.status === 'scheduled' ? 'bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-200' : cita.status === 'completed' ? 'bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-200' : 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300'}`}>
                          {t(`families.status_${cita.status}`)}
                        </span>
                      </div>
                      {cita.status === 'scheduled' && (
                        <div className="flex gap-2">
                          <button type="button" onClick={() => void actualizarEstadoCita(cita, 'completed')} className="rounded-lg border border-green-300 px-3 py-2 text-xs font-semibold text-green-700 hover:bg-green-50 dark:border-green-800 dark:text-green-300">
                            {t('families.mark_completed')}
                          </button>
                          <button type="button" onClick={() => void actualizarEstadoCita(cita, 'cancelled')} className="rounded-lg border border-gray-300 px-3 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300">
                            {t('families.cancel')}
                          </button>
                        </div>
                      )}
                    </article>
                  )
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  )
}
