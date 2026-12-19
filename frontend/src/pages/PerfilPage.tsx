import {
  AlertCircle,
  AlertTriangle,
  Calendar,
  Loader2,
  LogOut,
  Trash2,
  User as UserIcon,
} from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ApiError } from '../api/client'
import { ThemeToggle } from '../components/ThemeToggle'
import { useAuth } from '../hooks/useAuth'
import { formatDate } from '../utils/format'

export function PerfilPage() {
  const { usuario, logout, deleteAccount } = useAuth()
  const navigate = useNavigate()

  const [mostrarConfirmacion, setMostrarConfirmacion] = useState(false)
  const [confirmacionTexto, setConfirmacionTexto] = useState('')
  const [eliminando, setEliminando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!usuario) {
    return null
  }

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  const handleEliminarCuenta = async () => {
    setError(null)
    setEliminando(true)
    try {
      await deleteAccount()
      navigate('/login', {
        replace: true,
        state: {
          mensajeExito: 'Tu cuenta fue eliminada correctamente.',
        },
      })
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.detail)
      } else {
        setError('No se pudo eliminar la cuenta. Intenta de nuevo.')
      }
      setEliminando(false)
    }
  }

  const puedeConfirmarBorrado = confirmacionTexto.trim() === usuario.nombre_usuario

  return (
    <section className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Perfil y Configuración</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Administra tu información de usuario, apariencia y sesión.
        </p>
      </div>

      {/* Información del usuario */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 text-xl font-bold text-emerald-700 uppercase dark:bg-emerald-950 dark:text-emerald-300">
            {usuario.nombre_usuario.slice(0, 2)}
          </div>
          <div>
            <h2 className="text-lg font-semibold">{usuario.nombre_usuario}</h2>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <UserIcon className="h-3.5 w-3.5" />
                ID #{usuario.id}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5" />
                Miembro desde {formatDate(usuario.creado_en)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Apariencia y sesión */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-semibold">Apariencia y sesión</h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Elige entre modo claro u oscuro, o cierra tu sesión en este dispositivo.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <ThemeToggle />
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <LogOut className="h-4 w-4" />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </div>

      {/* Zona de peligro */}
      <div className="rounded-2xl border border-rose-200 bg-white p-6 shadow-sm dark:border-rose-900/60 dark:bg-slate-900">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
          <div className="flex-1">
            <h2 className="text-base font-semibold text-rose-700 dark:text-rose-400">
              Zona de peligro
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Al eliminar tu cuenta de usuario se desactivarán también todas tus cuentas financieras y movimientos asociados, y ya no podrás volver a iniciar sesión con este usuario.
            </p>

            {error && (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {!mostrarConfirmacion ? (
              <button
                type="button"
                onClick={() => setMostrarConfirmacion(true)}
                className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-lg border border-rose-300 bg-rose-50 px-3.5 py-2 text-sm font-semibold text-rose-700 transition-colors hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300 dark:hover:bg-rose-950"
              >
                <Trash2 className="h-4 w-4" />
                <span>Eliminar mi cuenta</span>
              </button>
            ) : (
              <div className="mt-4 space-y-3 rounded-xl border border-rose-200 bg-rose-50/70 p-4 dark:border-rose-900/60 dark:bg-rose-950/40">
                <p className="text-sm text-slate-700 dark:text-slate-300">
                  Escribe{' '}
                  <span className="font-mono font-semibold text-rose-700 dark:text-rose-300">
                    {usuario.nombre_usuario}
                  </span>{' '}
                  para confirmar la eliminación:
                </p>
                <input
                  type="text"
                  value={confirmacionTexto}
                  onChange={(e) => setConfirmacionTexto(e.target.value)}
                  placeholder={usuario.nombre_usuario}
                  className="w-full rounded-lg border border-rose-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20 focus:outline-none dark:border-rose-800 dark:bg-slate-950 dark:text-slate-100"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={!puedeConfirmarBorrado || eliminando}
                    onClick={handleEliminarCuenta}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-rose-600 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {eliminando && <Loader2 className="h-4 w-4 animate-spin" />}
                    <span>{eliminando ? 'Eliminando...' : 'Confirmar eliminación'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={eliminando}
                    onClick={() => {
                      setMostrarConfirmacion(false)
                      setConfirmacionTexto('')
                      setError(null)
                    }}
                    className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
