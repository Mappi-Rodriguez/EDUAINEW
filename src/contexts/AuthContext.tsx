import { createContext, useContext, useState, useEffect } from 'react'
import type { ReactNode } from 'react'
import { isSupabaseConfigured, supabase } from '../lib/supabase'

// 1. Definimos la interfaz del usuario incluyendo password opcional para el contexto interno
interface User {
  id: string
  nombre: string
  apellido: string
  email: string
  grado?: string
  seccion?: string
  rol: 'student' | 'teacher' | 'admin'
  password?: string // Agregamos esto para poder acceder a ella en el perfil si es necesario
  /** Ruta en Storage (Supabase) o data URL (modo local) de la fotografía de perfil. */
  avatarPath?: string
  /** URL lista para mostrar en <img>. En Supabase es una URL firmada temporal. */
  avatarUrl?: string
}

interface AuthContextType {
  user: User | null
  login: (email: string, password: string) => Promise<{ success: boolean; errorKey?: string }>
  register: (userData: Pick<User, 'nombre' | 'apellido' | 'email'> & {
  password: string
  rol: 'student' | 'teacher'
  grado: string
  seccion: string
}) => Promise<{ success: boolean; message: string }>
  updateProfile: (changes: Pick<User, 'nombre' | 'apellido'>) => Promise<{ success: boolean; message: string }>
  updateAvatar: (imagen: Blob | null) => Promise<{ success: boolean; message: string }>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

const AVATAR_BUCKET = 'eduai-documents'
const AVATAR_URL_TTL_SECONDS = 60 * 60 * 24

async function firmarAvatar(ruta?: string | null): Promise<string | undefined> {
  if (!ruta) return undefined
  const { data, error } = await supabase.storage.from(AVATAR_BUCKET).createSignedUrl(ruta, AVATAR_URL_TTL_SECONDS)
  return error ? undefined : data.signedUrl
}

function leerComoDataUrl(imagen: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const lector = new FileReader()
    lector.onload = () => resolve(String(lector.result))
    lector.onerror = () => reject(lector.error)
    lector.readAsDataURL(imagen)
  })
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  const cargarPerfil = async (authUser: { id: string; email?: string }) => {
    let { data: profile, error } = await supabase
      .from('profiles')
      .select('id,email,first_name,last_name,role,grade,section,avatar_url')
      .eq('id', authUser.id)
      .maybeSingle()

    if (error?.code === '42703') {
      const respaldo = await supabase
        .from('profiles')
        .select('id,email,first_name,last_name,role,grade,section')
        .eq('id', authUser.id)
        .maybeSingle()
      profile = respaldo.data ? { ...respaldo.data, avatar_url: null } : null
      error = respaldo.error
    }

    if (error || !profile) {
      console.error('No se pudo cargar el perfil de la cuenta:', error?.message || 'Perfil no encontrado')
      setUser(null)
      return false
    }

    setUser({
      id: profile.id,
      email: profile.email,
      nombre: profile.first_name,
      apellido: profile.last_name,
      rol: profile.role,
      grado: profile.grade || undefined,
      seccion: profile.section || undefined,
      avatarPath: profile.avatar_url || undefined,
      avatarUrl: await firmarAvatar(profile.avatar_url),
    })
    return true
  }

  useEffect(() => {
    const iniciarSesion = async () => {
      if (!isSupabaseConfigured) {
        const savedUser = localStorage.getItem('eduai_user')
        if (savedUser) {
          try { setUser(JSON.parse(savedUser)) } catch { localStorage.removeItem('eduai_user') }
        }
        setIsLoading(false)
        return
      }

      const { data } = await supabase.auth.getSession()
      if (data.session?.user) await cargarPerfil(data.session.user)

      const { data: listener } = supabase.auth.onAuthStateChange(async (_event, session) => {
        if (session?.user) await cargarPerfil(session.user)
        else setUser(null)
      })

      setIsLoading(false)
      return () => listener.subscription.unsubscribe()
    }

    void iniciarSesion()
  }, [])

  const login = async (email: string, password: string): Promise<{ success: boolean; errorKey?: string }> => {
    if (!isSupabaseConfigured) {
      const users = JSON.parse(localStorage.getItem('eduai_users') || '[]')
      const foundUser = users.find((item: User) => item.email === email && item.password === password)
      if (!foundUser) return { success: false, errorKey: 'login.invalid_credentials' }
      setUser(foundUser)
      localStorage.setItem('eduai_user', JSON.stringify(foundUser))
      return { success: true }
    }

    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error || !data.user) {
      return { success: false, errorKey: error && error.status !== 400 && error.status !== 401
        ? 'school_access.sign_in_error' : 'login.invalid_credentials' }
    }
    const perfilCargado = await cargarPerfil(data.user)
    if (!perfilCargado) await supabase.auth.signOut()
    return perfilCargado ? { success: true } : { success: false, errorKey: 'school_access.profile_unavailable' }
  }

const register = async (
  userData: Pick<User, 'nombre' | 'apellido' | 'email'> & {
    password: string
    rol: 'student' | 'teacher'
    grado: string
    seccion: string
  }
): Promise<{ success: boolean; message: string }> => {
  if (!isSupabaseConfigured) {
    const users = JSON.parse(localStorage.getItem('eduai_users') || '[]') as User[]

    if (users.some((item) => item.email === userData.email)) {
      return { success: false, message: 'Este email ya está registrado.' }
    }

    const newUser: User = {
      ...userData,
      id: Date.now().toString(),
      rol: userData.rol,
    }

    users.push(newUser)
    localStorage.setItem('eduai_users', JSON.stringify(users))
    localStorage.setItem('eduai_user', JSON.stringify(newUser))
    setUser(newUser)

    return { success: true, message: 'Cuenta creada correctamente.' }
  }

  const { data, error } = await supabase.auth.signUp({
    email: userData.email,
    password: userData.password,
    options: {
      data: {
        first_name: userData.nombre,
        last_name: userData.apellido,
        role: userData.rol,
        grade: userData.grado,
        section: userData.seccion,
      },
    },
  })

  if (error) {
    const texto = error.message.toLowerCase()

    if (texto.includes('rate limit') || texto.includes('email rate')) {
      return {
        success: false,
        message: 'Supabase bloqueó temporalmente los correos. Espera unos minutos e intenta de nuevo.',
      }
    }

    if (texto.includes('already registered') || texto.includes('already exists')) {
      return { success: false, message: 'Este email ya está registrado. Inicia sesión.' }
    }

    return { success: false, message: error.message }
  }

  if (!data.user) {
    return { success: false, message: 'No fue posible crear la cuenta.' }
  }

  if (!data.session) {
    return {
      success: true,
      message: 'Cuenta creada. Confirma tu correo antes de iniciar sesión.',
    }
  }

  if (!await cargarPerfil(data.user)) {
    await supabase.auth.signOut()
    return {
      success: false,
      message: 'La cuenta se creó, pero no se pudo cargar el perfil.',
    }
  }

  return { success: true, message: 'Cuenta creada correctamente.' }
}
const updateProfile = async (
  changes: Pick<User, 'nombre' | 'apellido'>
  ): Promise<{ success: boolean; message: string }> => {
    if (!user) return { success: false, message: 'Inicia sesión para editar tu perfil.' }

    if (!isSupabaseConfigured) {
      const updatedUser = {
        ...user,
        nombre: changes.nombre,
        apellido: changes.apellido,
      }
      const users = JSON.parse(localStorage.getItem('eduai_users') || '[]') as User[]
      localStorage.setItem('eduai_users', JSON.stringify(
        users.map((savedUser) => savedUser.id === user.id ? updatedUser : savedUser)
      ))
      localStorage.setItem('eduai_user', JSON.stringify(updatedUser))
      setUser(updatedUser)
      return { success: true, message: 'Perfil actualizado.' }
    }

    const profileChanges = {
      first_name: changes.nombre,
      last_name: changes.apellido,
    }
    const { data, error } = await supabase
      .from('profiles')
      .update(profileChanges)
      .eq('id', user.id)
      .select('id')
      .maybeSingle()

    if (error) return { success: false, message: `No se pudo actualizar el perfil: ${error.message}` }
    if (!data) return { success: false, message: 'No se encontró el perfil o no tienes permiso para editarlo.' }

    setUser({
      ...user,
      nombre: changes.nombre,
      apellido: changes.apellido,
    })
    return { success: true, message: 'Perfil actualizado.' }
  }

  const updateAvatar = async (imagen: Blob | null): Promise<{ success: boolean; message: string }> => {
    if (!user) return { success: false, message: 'Inicia sesión para cambiar tu fotografía.' }
    if (user.rol !== 'student') return { success: false, message: 'Solo los estudiantes pueden cambiar esta fotografía.' }

    if (!isSupabaseConfigured) {
      const dataUrl = imagen ? await leerComoDataUrl(imagen) : undefined
      const updatedUser = { ...user, avatarPath: dataUrl, avatarUrl: dataUrl }
      const users = JSON.parse(localStorage.getItem('eduai_users') || '[]') as User[]
      try {
        localStorage.setItem('eduai_users', JSON.stringify(
          users.map((savedUser) => savedUser.id === user.id ? { ...savedUser, avatarPath: dataUrl, avatarUrl: dataUrl } : savedUser)
        ))
        localStorage.setItem('eduai_user', JSON.stringify(updatedUser))
      } catch {
        return { success: false, message: 'No hay espacio suficiente en este navegador para guardar la fotografía.' }
      }
      setUser(updatedUser)
      return { success: true, message: imagen ? 'Fotografía guardada.' : 'Fotografía eliminada.' }
    }

    const rutaAnterior = user.avatarPath
    let rutaNueva: string | null = null

    if (imagen) {
      // Carpeta propia del usuario: las políticas de Storage solo permiten su UID como primer segmento.
      rutaNueva = `${user.id}/avatar/${Date.now()}.jpg`
      const { error: errorSubida } = await supabase.storage
        .from(AVATAR_BUCKET)
        .upload(rutaNueva, imagen, { contentType: 'image/jpeg', upsert: false })
      if (errorSubida) return { success: false, message: `No se pudo subir la fotografía: ${errorSubida.message}` }
    }

    const { data, error } = await supabase
      .from('profiles')
      .update({ avatar_url: rutaNueva })
      .eq('id', user.id)
      .select('id')
      .maybeSingle()

    if (error || !data) {
      if (rutaNueva) await supabase.storage.from(AVATAR_BUCKET).remove([rutaNueva])
      return {
        success: false,
        message: error ? `No se pudo guardar la fotografía: ${error.message}` : 'No tienes permiso para modificar esta fotografía.',
      }
    }

    if (rutaAnterior && rutaAnterior !== rutaNueva) {
      await supabase.storage.from(AVATAR_BUCKET).remove([rutaAnterior])
    }

    const avatarUrl = await firmarAvatar(rutaNueva)
    setUser((actual) => actual && actual.id === user.id
      ? { ...actual, avatarPath: rutaNueva || undefined, avatarUrl }
      : actual)
    return { success: true, message: imagen ? 'Fotografía guardada.' : 'Fotografía eliminada.' }
  }

  const logout = async () => {
    if (isSupabaseConfigured) await supabase.auth.signOut()
    else localStorage.removeItem('eduai_user')
    setUser(null)
  }

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-eduai-light">
        <div className="text-eduai-primary text-xl font-bold">Cargando EDUAI...</div>
      </div>
    )
  }

  return <AuthContext.Provider value={{ user, login, register, updateProfile, updateAvatar, logout }}>{children}</AuthContext.Provider>
}

// Muestra páginas como otro rol para la vista previa del administrador, sin permitir cambios de cuenta.
export function AuthPreviewProvider({ rol, grado, seccion, children }: { rol: 'student' | 'teacher'; grado?: string; seccion?: string; children: ReactNode }) {
  const actual = useAuth()
  const bloqueado = async () => ({ success: false, message: 'preview' })
  const value: AuthContextType = {
    ...actual,
    user: actual.user && { ...actual.user, rol, grado, seccion },
    register: bloqueado,
    updateProfile: bloqueado,
    updateAvatar: bloqueado,
    logout: async () => {},
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}