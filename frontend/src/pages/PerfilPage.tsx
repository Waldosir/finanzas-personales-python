import { ThemeToggle } from '../components/ThemeToggle'

export function PerfilPage() {
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-bold tracking-tight">Perfil y Configuración</h1>
      <p className="text-sm text-slate-600 dark:text-slate-400">
        Aquí mostraremos tu perfil, cierre de sesión y borrado de cuenta en el Módulo 2.
      </p>
      <div className="pt-2">
        <ThemeToggle />
      </div>
    </section>
  )
}
