import { AlertCircle, ArrowDownLeft, ArrowUpRight, Loader2 } from 'lucide-react'
import { useState, type SubmitEvent } from 'react'
import { ApiError } from '../api/client'
import { crearMovimiento } from '../api/movimientos'
import type { CuentaResponse, TipoMovimientoManual } from '../types/api'
import { formatMoney } from '../utils/format'
import { Modal } from './Modal'

interface MovimientoFormModalProps {
  open: boolean
  cuentas: CuentaResponse[]
  cuentaInicialId?: number
  onClose: () => void
  onCreated: () => void
}

function obtenerFechaHoyIso(): string {
  const ahora = new Date()
  const anio = ahora.getFullYear()
  const mes = String(ahora.getMonth() + 1).padStart(2, '0')
  const dia = String(ahora.getDate()).padStart(2, '0')
  return `${anio}-${mes}-${dia}`
}

export function MovimientoFormModal({
  open,
  cuentas,
  cuentaInicialId,
  onClose,
  onCreated,
}: MovimientoFormModalProps) {
  const cuentaPorDefecto =
    cuentaInicialId && cuentas.some((c) => c.id === cuentaInicialId)
      ? cuentaInicialId
      : (cuentas[0]?.id ?? 0)

  const [tipo, setTipo] = useState<TipoMovimientoManual>('gasto')
  const [cuentaId, setCuentaId] = useState<number>(cuentaPorDefecto)
  const [nombre, setNombre] = useState('')
  const [monto, setMonto] = useState('')
  const [fecha, setFecha] = useState<string>(() => obtenerFechaHoyIso())
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const cuentaSeleccionadaId = cuentas.some((c) => c.id === cuentaId)
    ? cuentaId
    : cuentaPorDefecto

  const resetYcerrar = () => {
    if (guardando) return
    setNombre('')
    setMonto('')
    setFecha(obtenerFechaHoyIso())
    setError(null)
    onClose()
  }

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)

    const nombreLimpio = nombre.trim()
    const montoNum = Number(monto)

    if (!cuentaSeleccionadaId) {
      setError('Selecciona una cuenta válida.')
      return
    }
    if (!nombreLimpio) {
      setError('Ingresa un concepto para el movimiento.')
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
      await crearMovimiento({
        cuenta_id: cuentaSeleccionadaId,
        tipo,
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
        setError('No se pudo registrar el movimiento.')
      }
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Modal open={open} title="Nuevo movimiento" onClose={resetYcerrar}>
      {error && (
        <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Selector Ingreso / Gasto */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setTipo('gasto')}
            className={[
              'flex cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors',
              tipo === 'gasto'
                ? 'border-rose-500 bg-rose-50 text-rose-700 dark:border-rose-500 dark:bg-rose-950/60 dark:text-rose-300'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400 dark:hover:bg-slate-800',
            ].join(' ')}
          >
            <ArrowUpRight className="h-4 w-4" />
            <span>Gasto</span>
          </button>
          <button
            type="button"
            onClick={() => setTipo('ingreso')}
            className={[
              'flex cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors',
              tipo === 'ingreso'
                ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:border-emerald-500 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400 dark:hover:bg-slate-800',
            ].join(' ')}
          >
            <ArrowDownLeft className="h-4 w-4" />
            <span>Ingreso</span>
          </button>
        </div>

        {/* Cuenta */}
        <div>
          <label
            htmlFor="mov-cuenta"
            className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
          >
            Cuenta
          </label>
          <select
            id="mov-cuenta"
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
            htmlFor="mov-nombre"
            className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
          >
            Concepto
          </label>
          <input
            id="mov-nombre"
            type="text"
            required
            maxLength={255}
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            placeholder={tipo === 'gasto' ? 'Ej. Supermercado, Renta' : 'Ej. Nómina, Bono'}
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
          />
        </div>

        {/* Monto y Fecha */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="mov-monto"
              className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              Monto
            </label>
            <input
              id="mov-monto"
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
              htmlFor="mov-fecha"
              className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              Fecha
            </label>
            <input
              id="mov-fecha"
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
            disabled={guardando}
            className={[
              'inline-flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white transition-colors disabled:cursor-not-allowed disabled:opacity-60',
              tipo === 'gasto'
                ? 'bg-rose-600 hover:bg-rose-700'
                : 'bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400',
            ].join(' ')}
          >
            {guardando && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>
              {guardando
                ? 'Guardando...'
                : tipo === 'gasto'
                  ? 'Registrar gasto'
                  : 'Registrar ingreso'}
            </span>
          </button>
        </div>
      </form>
    </Modal>
  )
}
