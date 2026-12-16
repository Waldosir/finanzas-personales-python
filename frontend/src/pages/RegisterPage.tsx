import { Link } from 'react-router-dom'
import { ThemeToggle } from '../components/ThemeToggle'

export function RegisterPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 dark:bg-slate-950">
      <div className="absolute top-4 right-4">
        <ThemeToggle compact />
      </div>
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h1 className="text-2xl font-bold">Crear cuenta</h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Esqueleto de registro (al registrarse redirigirá a /login en el Módulo 2).
        </p>
        <div className="mt-6 text-sm">
          <Link to="/login" className="font-medium text-emerald-600 hover:underline dark:text-emerald-400">
            ← Volver a iniciar sesión
          </Link>
        </div>
      </div>
    </div>
  )
}
