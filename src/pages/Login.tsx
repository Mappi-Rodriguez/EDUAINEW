import { useState } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { GraduationCap, Eye, EyeOff } from 'lucide-react'
import { useTranslation } from 'react-i18next'

export default function Login() {
  const { t } = useTranslation()
  const [isLogin, setIsLogin] = useState(true)
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')
  const [enProceso, setEnProceso] = useState(false)
  
const [formData, setFormData] = useState({
  nombre: '',
  apellido: '',
  email: '',
  password: '',
  rol: 'student' as 'student' | 'teacher',
  grado: '',
  seccion: '',
})



  const { login, register } = useAuth()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setSuccessMessage('')

    if (isLogin) {
      // Login
      setEnProceso(true)
      const resultado = await login(formData.email, formData.password)
      setEnProceso(false)
      if (!resultado.success) {
        setError(t(resultado.errorKey || 'login.invalid_credentials'))
      }
    } else {
      // Registro
       if (
        !formData.nombre ||
        !formData.apellido ||
        !formData.email ||
        !formData.password ||
        !formData.grado ||
        !formData.seccion
      ) {
        setError(t('login.required_fields'))
        return
      }

      setEnProceso(true)
      const resultado = await register(formData)
      setEnProceso(false)
      if (!resultado.success) {
        setError(resultado.message)
      } else {
        setSuccessMessage(resultado.message)
      }
    }
  }

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value })
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-eduai-deep via-eduai-primary to-eduai-lavender flex items-center justify-center p-4">
      <div className="bg-white dark:bg-eduai-surface rounded-2xl shadow-2xl w-full max-w-md p-8">
        {/* Logo */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 bg-gradient-to-br from-eduai-primary to-eduai-lavender rounded-2xl mb-4">
            <GraduationCap className="w-10 h-10 text-white" />
          </div>
          <h1 className="text-3xl font-bold text-eduai-deep dark:text-white">EDUAI</h1>
          <p className="text-gray-500 dark:text-gray-400 mt-2">
            {isLogin ? t('login.sign_in_to_account') : t('login.create_account')}
          </p>
        </div>

        {/* Toggle Login/Registro */}
        <div className="flex gap-2 mb-6 bg-gray-100 dark:bg-eduai-deep/30 p-1 rounded-lg">
          <button
            type="button"
            onClick={() => setIsLogin(true)}
            className={`flex-1 py-2 rounded-md text-sm font-medium transition-colors ${
              isLogin ? 'bg-white dark:bg-eduai-surface text-eduai-primary shadow-sm' : 'text-gray-500'
            }`}
          >
            {t('login.sign_in')}
          </button>
          <button
            type="button"
            onClick={() => setIsLogin(false)}
            className={`flex-1 py-2 rounded-md text-sm font-medium transition-colors ${
              !isLogin ? 'bg-white dark:bg-eduai-surface text-eduai-primary shadow-sm' : 'text-gray-500'
            }`}
          >
            {t('login.register')}
          </button>
        </div>

        {/* Formulario */}
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Campos de Registro (solo se muestran si no es login) */}
          {!isLogin && (
  <>
    <div className="grid grid-cols-2 gap-3">
      <label className="text-sm font-medium">
        Nombre *
        <input
          name="nombre"
          value={formData.nombre}
          onChange={handleChange}
          className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2"
          required
        />
      </label>

      <label className="text-sm font-medium">
        Apellido *
        <input
          name="apellido"
          value={formData.apellido}
          onChange={handleChange}
          className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2"
          required
        />
      </label>
    </div>

    <label className="block text-sm font-medium">
      Tipo de cuenta
      <select
        name="rol"
        value={formData.rol}
        onChange={handleChange}
        className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2"
      >
        <option value="student">Alumno</option>
        <option value="teacher">Docente</option>
      </select>
    </label>

    <label className="block text-sm font-medium">
      Grado
      <select
        name="grado"
        value={formData.grado}
        onChange={(event) =>
          setFormData({ ...formData, grado: event.target.value, seccion: '' })
        }
        className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2"
        required
      >
        <option value="">Selecciona un grado</option>
        <option value="8th">8.º</option>
        <option value="9th">9.º</option>
      </select>
    </label>

    <label className="block text-sm font-medium">
      Sección
      <select
        name="seccion"
        value={formData.seccion}
        onChange={handleChange}
        className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2"
        required
      >
        <option value="">Selecciona una sección</option>
        {formData.grado === '8th' && (
          <option value="Reflective — Matemática">Reflective</option>
        )}
        {formData.grado === '9th' && (
          <>
            <option value="Thinkers — Biología">Thinkers</option>
            <option value="Communicators — Física">Communicators</option>
          </>
        )}
      </select>
    </label>
  </>
)}


          {/* Email */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              {t('login.email')} *
            </label>
            <input
              type="email"
              name="email"
              value={formData.email}
              onChange={handleChange}
              className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-eduai-primary dark:bg-eduai-deep/30 dark:text-white"
              placeholder={t('login.email_placeholder')}
              required
            />
          </div>

          {/* Contraseña */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              {t('login.password')} *
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                name="password"
                value={formData.password}
                onChange={handleChange}
                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-eduai-primary dark:bg-eduai-deep/30 dark:text-white pr-10"
                placeholder="••••••••"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? t('login.hide_password') : t('login.show_password')}
                className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-500"
              >
                {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
              </button>
            </div>
          </div>

          {/* Mensajes de Error y Éxito */}
          {error && (
            <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 px-4 py-3 rounded-lg text-sm">
              {error}
            </div>
          )}
          {successMessage && (
            <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 text-green-700 dark:text-green-300 px-4 py-3 rounded-lg text-sm">
              {successMessage}
            </div>
          )}

          {/* Botón Submit */}
          <button
            type="submit"
            className="w-full bg-gradient-to-r from-eduai-primary to-eduai-lavender text-white py-3 rounded-lg font-semibold hover:shadow-lg transition-all"
            disabled={enProceso}
          >
            {enProceso
              ? t('login.processing')
              : isLogin
                ? t('login.sign_in')
                : t('login.create_account_action')}
          </button>
        </form>

        {/* Footer */}
        <p className="text-center text-sm text-gray-500 dark:text-gray-400 mt-6">
          {isLogin ? t('login.no_account') : t('login.already_have_account')}
          <button
            type="button"
            onClick={() => setIsLogin(!isLogin)}
            className="text-eduai-primary font-medium hover:underline"
          >
            {isLogin ? t('login.register_here') : t('login.sign_in_action')}
          </button>
        </p>
      </div>
    </div>
  )
}