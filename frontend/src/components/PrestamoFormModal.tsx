import { AlertCircle, HandCoins, Loader2, Plus, UserPlus } from 'lucide-react'
import { useState, type SubmitEvent } from 'react'
import { ApiError } from '../api/client'
import { crearPersona } from '../api/personas'
import { crearPrestamo } from '../api/prestamos'
import type { CuentaResponse, PersonaResponse } from '../types/api'
import { formatMoney } from '../utils/format'
import { Modal } from './Modal'

interface PrestamoFormModalProps {
  open: boolean
  cuentas: CuentaResponse[]
  personas: PersonaResponse[]
  personaInicialId?: number
  onClose: () => void
  onCreated: () => void
  onPersonaCreada: (persona: PersonaResponse) => void
}

function obtenerFechaHoyIso(): string {
  const ahora = new Date()
  const anio = ahora.getFullYear()
  const mes = String(ahora.getMonth() + 1).padStart(2, '0')
  const dia = String(ahora.getDate()).padStart(2, '0')
  return `${anio}-${mes}-${dia}`
}

export function PrestamoFormModal({
  open,
  cuentas,
  personas,
  personaInicialId,
  onClose,
  onCreated,
  onPersonaCreada,
}: PrestamoFormModalProps) {
  const personaPorDefecto =
    personaInicialId && personas.some((p) => p.id === personaInicialId)
      ? personaInicialId
      : (personas[0]?.id ?? 0)

  const [personaId, setPersonaId] = useState<number>(personaPorDefecto)
  const [cuentaId, setCuentaId] = useState<number>(cuentas[0]?.id ?? 0)
  const [nombre, setNombre] = useState('')
  const [monto, setMonto] = useState('')
  const [fecha, setFecha] = useState<string>(() => obtenerFechaHoyIso())
  const [creandoPersona, setCreandoPersona] = useState(false)
  const [nuevoNombrePersona, setNuevoNombrePersona] = useState('')
  const [guardandoPersona, setGuardandoPersona] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const personaSeleccionadaId = personas.some((p) => p.id === personaId)
    ? personaId
    : personaPorDefecto
  const cuentaSeleccionadaId = cuentas.some((c) => c.id === cuentaId)
    ? cuentaId
    : (cuentas[0]?.id ?? 0)

  const resetYcerrar = () => {
    if (guardando || guardandoPersona) return
    setNombre('')
    setMonto('')
    setFecha(obtenerFechaHoyIso())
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
    setError(null)

    const nombreLimpio = nombre.trim()
    const montoNum = Number(monto)

    if (!personaSeleccionadaId) {
      setError('Selecciona o crea una persona.')
      return
    }
    if (!cuentaSeleccionadaId) {
      setError('Selecciona una cuenta de salida válida.')
      return
    }
    if (!nombreLimpio) {
      setError('Ingresa un concepto para el préstamo.')
      return
    }
    if (!monto || Number.isNaN(montoNum) || montoNum <= 0) {
      setError('El monto debe ser mayor a 0.')
      return
    }
    if (!/^\d+(\.\d{1,2})?$/.test(monto.trim())) {
      setError('El monto debe ser positivo y tener como máximo 2 decimales.')
      return
    }

    setGuardando(true)
    try {
      await crearPrestamo({
        persona_id: personaSeleccionadaId,
        cuenta_id: cuentaSeleccionadaId,
        nombre: nombreLimpio,
        monto: monto.trim(),
        fecha: fecha || undefined,
      })
      setNombre('')
      setMonto('')
      setFecha(obtenerFechaHoyIso())
      onCreated()
      onClose()
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.detail)
      } else {
        setError('No se pudo registrar el préstamo.')
      }
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Modal open={open} title="Nuevo préstamo" onClose={resetYcerrar}>
      {error && (
        <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Persona */}
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label
              htmlFor="prestamo-persona"
              className="text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              Persona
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
              id="prestamo-persona"
              required
              value={personaSeleccionadaId}
              onChange={(e) => setPersonaId(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              {personas.map((persona) => (
                <option key={persona.id} value={persona.id}>
                  {persona.nombre}
                </option>
              ))}
            </select>
          ) : (
            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {personas.length === 0
                  ? 'Crea primero una persona para registrar el préstamo:'
                  : 'Agrega una persona nueva:'}
              </p>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={100}
                  value={nuevoNombrePersona}
                  onChange={(e) => setNuevoNombrePersona(e.target.value)}
                  placeholder="Ej. Carlos, Ana"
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

        {/* Cuenta de salida */}
        <div>
          <label
            htmlFor="prestamo-cuenta"
            className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
          >
            Cuenta de salida
          </label>
          <select
            id="prestamo-cuenta"
            required
            value={cuentaSeleccionadaId}
            onChange={(e) => setCuentaId(Number(e.target.value))}
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            {cuentas.map((cuenta) => (
              <option key={cuenta.id} value={cuenta.id}>
                {cuenta.nombre} ({formatMoney(cuenta.saldo_actual)})
              </option>
            ))}
          </select>
        </div>

        {/* Concepto */}
        <div>
          <label
            htmlFor="prestamo-nombre"
            className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
          >
            Concepto
          </label>
          <input
            id="prestamo-nombre"
            type="text"
            required
            maxLength={255}
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            placeholder="Ej. Préstamo en efectivo, Compra tarjeta"
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
          />
        </div>

        {/* Monto y Fecha */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="prestamo-monto"
              className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              Monto
            </label>
            <input
              id="prestamo-monto"
              type="number"
              step="0.01"
              min="0.01"
              required
              value={monto}
              onChange={(e) => setMonto(e.target.value)}
              placeholder="0.00"
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
          </div>

          <div>
            <label
              htmlFor="prestamo-fecha"
              className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              Fecha
            </label>
            <input
              id="prestamo-fecha"
              type="date"
              required
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={guardando}
            onClick={resetYcerrar}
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
            <span>{guardando ? 'Guardando...' : 'Registrar préstamo'}</span>
          </button>
        </div>
      </form>
    </Modal>
  )
}
