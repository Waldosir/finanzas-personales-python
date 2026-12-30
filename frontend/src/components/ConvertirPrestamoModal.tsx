import { AlertCircle, HandCoins, Loader2, Plus, UserPlus } from 'lucide-react'
import { useState, type SubmitEvent } from 'react'
import { ApiError } from '../api/client'
import { crearPersona } from '../api/personas'
import { convertirMovimientoAPrestamo } from '../api/prestamos'
import type { MovimientoResponse, PersonaResponse } from '../types/api'
import { formatDate, formatMoney } from '../utils/format'
import { Modal } from './Modal'

interface ConvertirPrestamoModalProps {
  open: boolean
  movimiento: MovimientoResponse | null
  cuentaNombre: string
  personas: PersonaResponse[]
  onClose: () => void
  onConverted: () => void
  onPersonaCreada: (persona: PersonaResponse) => void
}

export function ConvertirPrestamoModal({
  open,
  movimiento,
  cuentaNombre,
  personas,
  onClose,
  onConverted,
  onPersonaCreada,
}: ConvertirPrestamoModalProps) {
  const [personaId, setPersonaId] = useState<number>(personas[0]?.id ?? 0)
  const [creandoPersona, setCreandoPersona] = useState(false)
  const [nuevoNombrePersona, setNuevoNombrePersona] = useState('')
  const [guardandoPersona, setGuardandoPersona] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const personaSeleccionadaId = personas.some((p) => p.id === personaId)
    ? personaId
    : (personas[0]?.id ?? 0)

  const cerrar = () => {
    if (guardando || guardandoPersona) return
    setCreandoPersona(false)
    setNuevoNombrePersona('')
    setError(null)
    onClose()
  }

  const handleCrearPersonaRapida = async () => {
    const limpio = nuevoNombrePersona.trim()
    if (!limpio) {
      setError('Escribe el nombre de la persona.')
      return
    }
    setError(null)
    setGuardandoPersona(true)
    try {
      const nueva = await crearPersona({ nombre: limpio })
      onPersonaCreada(nueva)
      setPersonaId(nueva.id)
      setNuevoNombrePersona('')
      setCreandoPersona(false)
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.detail)
      } else {
        setError('No se pudo crear la persona.')
      }
    } finally {
      setGuardandoPersona(false)
    }
  }

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!movimiento) return
    setError(null)

    if (!personaSeleccionadaId) {
      setError('Selecciona o crea una persona para asignar este préstamo.')
      return
    }

    setGuardando(true)
    try {
      await convertirMovimientoAPrestamo(movimiento.id, {
        persona_id: personaSeleccionadaId,
      })
      setCreandoPersona(false)
      setNuevoNombrePersona('')
      onConverted()
      onClose()
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.detail)
      } else {
        setError('No se pudo marcar el movimiento como préstamo.')
      }
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Modal open={open} title="Marcar gasto como préstamo" onClose={cerrar}>
      {movimiento && (
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Resumen del movimiento */}
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-sm dark:border-amber-900/60 dark:bg-amber-950/30">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-semibold text-slate-900 dark:text-slate-100">
                  {movimiento.nombre}
                </p>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                  {cuentaNombre} · {formatDate(movimiento.fecha)}
                </p>
              </div>
              <span className="font-bold text-amber-700 dark:text-amber-400">
                {formatMoney(movimiento.monto)}
              </span>
            </div>
            <p className="mt-2 text-xs text-amber-800 dark:text-amber-300">
              El saldo real de tu cuenta seguirá exactamente igual, pero este monto dejará de contarse como gasto propio y pasará a tus préstamos por cobrar.
            </p>
          </div>

          {error && (
            <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Selección de persona */}
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label
                htmlFor="conv-persona"
                className="text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                ¿A quién le prestaste este dinero?
              </label>
              <button
                type="button"
                onClick={() => {
                  setCreandoPersona((prev) => !prev)
                  setError(null)
                }}
                className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>{creandoPersona ? 'Usar existente' : 'Nueva persona'}</span>
              </button>
            </div>

            {personas.length > 0 && !creandoPersona ? (
              <select
                id="conv-persona"
                required
                value={personaSeleccionadaId}
                onChange={(e) => setPersonaId(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {personas.map((persona) => (
                  <option key={persona.id} value={persona.id}>
                    {persona.nombre}
                    {Number(persona.saldo_pendiente) > 0
                      ? ` (debe ${formatMoney(persona.saldo_pendiente)})`
                      : ''}
                  </option>
                ))}
              </select>
            ) : (
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {personas.length === 0
                    ? 'Aún no tienes personas registradas. Crea la primera aquí:'
                    : 'Agrega una nueva persona a tu catálogo:'}
                </p>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={100}
                    value={nuevoNombrePersona}
                    onChange={(e) => setNuevoNombrePersona(e.target.value)}
                    placeholder="Ej. Carlos, Mamá, Ana"
                    className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    disabled={guardandoPersona}
                    onClick={handleCrearPersonaRapida}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 dark:bg-emerald-500 dark:text-slate-950"
                  >
                    {guardandoPersona ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    <span>Agregar</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={guardando}
              onClick={cerrar}
              className="cursor-pointer rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={guardando || !personaSeleccionadaId || creandoPersona}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-amber-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400"
            >
              {guardando ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <HandCoins className="h-4 w-4" />
              )}
              <span>{guardando ? 'Marcando...' : 'Marcar como préstamo'}</span>
            </button>
          </div>
        </form>
      )}
    </Modal>
  )
}
