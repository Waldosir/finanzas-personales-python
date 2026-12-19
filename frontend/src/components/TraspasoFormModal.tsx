import { AlertCircle, ArrowLeftRight, Loader2 } from 'lucide-react'
import { useState, type SubmitEvent } from 'react'
import { ApiError } from '../api/client'
import { crearTraspaso } from '../api/movimientos'
import type { CuentaResponse } from '../types/api'
import { formatMoney } from '../utils/format'
import { Modal } from './Modal'

interface TraspasoFormModalProps {
  open: boolean
  cuentas: CuentaResponse[]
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

export function TraspasoFormModal({
  open,
  cuentas,
  onClose,
  onCreated,
}: TraspasoFormModalProps) {
  const origenDefecto = cuentas[0]?.id ?? 0
  const destinoDefecto = cuentas[1]?.id ?? cuentas[0]?.id ?? 0

  const [origenId, setOrigenId] = useState<number>(origenDefecto)
  const [destinoId, setDestinoId] = useState<number>(destinoDefecto)
  const [monto, setMonto] = useState('')
  const [nombre, setNombre] = useState('')
  const [fecha, setFecha] = useState<string>(() => obtenerFechaHoyIso())
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const origenValidoId = cuentas.some((c) => c.id === origenId)
    ? origenId
    : origenDefecto
  const destinoValidoId = cuentas.some((c) => c.id === destinoId)
    ? destinoId
    : destinoDefecto

  const resetYcerrar = () => {
    if (guardando) return
    setMonto('')
    setNombre('')
    setFecha(obtenerFechaHoyIso())
    setError(null)
    onClose()
  }

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)

    const montoNum = Number(monto)
    if (!origenValidoId || !destinoValidoId) {
      setError('Selecciona cuenta origen y destino.')
      return
    }
    if (origenValidoId === destinoValidoId) {
      setError('La cuenta origen y la cuenta destino deben ser distintas.')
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

    const nombreLimpio = nombre.trim()
    setGuardando(true)
    try {
      await crearTraspaso({
        cuenta_origen_id: origenValidoId,
        cuenta_destino_id: destinoValidoId,
        monto: monto.trim(),
        nombre: nombreLimpio || undefined,
        fecha: fecha || undefined,
      })
      setMonto('')
      setNombre('')
      setFecha(obtenerFechaHoyIso())
      onCreated()
      onClose()
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.detail)
      } else {
        setError('No se pudo realizar el traspaso.')
      }
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Modal open={open} title="Traspaso entre cuentas" onClose={resetYcerrar}>
      {error && (
        <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <p className="mb-4 text-xs text-slate-500 dark:text-slate-400">
        Mueve dinero entre dos de tus cuentas (por ejemplo, pagar tu tarjeta de crédito desde débito). No altera tu patrimonio neto ni se cuenta como ingreso o gasto.
      </p>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="traspaso-origen"
            className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
          >
            Cuenta origen (sale dinero)
          </label>
          <select
            id="traspaso-origen"
            required
            value={origenValidoId}
            onChange={(e) => setOrigenId(Number(e.target.value))}
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            {cuentas.map((cuenta) => (
              <option key={cuenta.id} value={cuenta.id}>
                {cuenta.nombre} ({formatMoney(cuenta.saldo_actual)})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="traspaso-destino"
            className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
          >
            Cuenta destino (entra dinero)
          </label>
          <select
            id="traspaso-destino"
            required
            value={destinoValidoId}
            onChange={(e) => setDestinoId(Number(e.target.value))}
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            {cuentas.map((cuenta) => (
              <option key={cuenta.id} value={cuenta.id}>
                {cuenta.nombre} ({formatMoney(cuenta.saldo_actual)})
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="traspaso-monto"
              className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              Monto
            </label>
            <input
              id="traspaso-monto"
              type="number"
              step="0.01"
              min="0.01"
              required
              value={monto}
              onChange={(e) => setMonto(e.target.value)}
              placeholder="0.00"
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
          </div>

          <div>
            <label
              htmlFor="traspaso-fecha"
              className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              Fecha
            </label>
            <input
              id="traspaso-fecha"
              type="date"
              required
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="traspaso-nombre"
            className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
          >
            Concepto <span className="text-xs font-normal text-slate-400">(opcional)</span>
          </label>
          <input
            id="traspaso-nombre"
            type="text"
            maxLength={255}
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            placeholder="Traspaso entre cuentas"
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
          />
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
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {guardando ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ArrowLeftRight className="h-4 w-4" />
            )}
            <span>{guardando ? 'Transfiriendo...' : 'Realizar traspaso'}</span>
          </button>
        </div>
      </form>
    </Modal>
  )
}
