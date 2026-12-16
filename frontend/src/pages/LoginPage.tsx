import { Link } from 'react-router-dom'
import { ThemeToggle } from '../components/ThemeToggle'

export function LoginPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 dark:bg-slate-950">
      <div className="absolute top-4 right-4">
        <ThemeToggle compact />
      </div>
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h1 className="text-2xl font-bold">Iniciar sesión</h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Esqueleto de la pantalla de login (se implementará en el Módulo 2).
        </p>
        <div className="mt-6 flex items-center justify-between text-sm">
          <Link to="/register" className="font-medium text-emerald-600 hover:underline dark:text-emerald-400">
            Crear cuenta
          </Link>
          <Link to="/" className="text-slate-500 hover:underline dark:text-slate-400">
            Ir al Dashboard →
          </Link>
        </div>
      </div>
    </div>
  )
}
