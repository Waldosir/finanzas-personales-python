import { AlertCircle, CheckCircle2, Info, Loader2, Sparkles } from 'lucide-react'
import { useMemo, useState, type SubmitEvent } from 'react'
import { ApiError } from '../api/client'
import { cobrarPrestamos } from '../api/prestamos'
import type {
  CuentaResponse,
  PersonaResponse,
  PrestamoResponse,
} from '../types/api'
import { formatDate, formatMoney } from '../utils/format'
import { Modal } from './Modal'

interface CobrarPrestamoModalProps {
  open: boolean
  persona: PersonaResponse
  prestamosPendientes: PrestamoResponse[]
  prestamosInicialesIds: number[]
  cuentas: CuentaResponse[]
  onClose: () => void
  onCobrado: () => void
}

function obtenerFechaHoyIso(): string {
  const ahora = new Date()
  const anio = ahora.getFullYear()
  const mes = String(ahora.getMonth() + 1).padStart(2, '0')
  const dia = String(ahora.getDate()).padStart(2, '0')
  return `${anio}-${mes}-${dia}`
}

export function CobrarPrestamoModal({
  open,
  persona,
  prestamosPendientes,
  prestamosInicialesIds,
  cuentas,
  onClose,
  onCobrado,
}: CobrarPrestamoModalProps) {
  // Ordenados FIFO (más antiguos primero) igual que los distribuye el backend
  const prestamosOrdenados = useMemo(
    () =>
      [...prestamosPendientes].sort((a, b) => {
        if (a.fecha !== b.fecha) return a.fecha.localeCompare(b.fecha)
        return a.id - b.id
      }),
    [prestamosPendientes],
  )

  const [seleccionados, setSeleccionados] = useState<number[]>(
    prestamosInicialesIds,
  )
  const [cuentaDestinoId, setCuentaDestinoId] = useState<number>(
    cuentas[0]?.id ?? 0,
  )
  const [monto, setMonto] = useState<string>(() => {
    const totalInicial = prestamosOrdenados
      .filter((p) => prestamosInicialesIds.includes(p.id))
      .reduce((acc, p) => acc + Number(p.monto_pendiente), 0)
    return totalInicial > 0 ? totalInicial.toFixed(2) : ''
  })
  const [fecha, setFecha] = useState<string>(() => obtenerFechaHoyIso())
  const [nota, setNota] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const totalSeleccionado = useMemo(
    () =>
      prestamosOrdenados
        .filter((p) => seleccionados.includes(p.id))
        .reduce((acc, p) => acc + Number(p.monto_pendiente), 0),
    [prestamosOrdenados, seleccionados],
  )

  const cuentaSeleccionadaId = cuentas.some((c) => c.id === cuentaDestinoId)
    ? cuentaDestinoId
    : (cuentas[0]?.id ?? 0)

  const montoNumerico = Number(monto)
  const montoValido = !Number.isNaN(montoNumerico) && montoNumerico > 0
  const excedente =
    montoValido && totalSeleccionado > 0
      ? Math.max(0, Math.round((montoNumerico - totalSeleccionado) * 100) / 100)
      : 0
  const aplicado =
    montoValido && totalSeleccionado > 0
      ? Math.min(montoNumerico, totalSeleccionado)
      : 0

  const togglePrestamo = (id: number) => {
    setSeleccionados((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    )
  }

  const seleccionarTodos = () => {
    const todos = prestamosOrdenados.map((p) => p.id)
    setSeleccionados(todos)
    const suma = prestamosOrdenados.reduce(
      (acc, p) => acc + Number(p.monto_pendiente),
      0,
    )
    setMonto(suma.toFixed(2))
  }

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)

    if (seleccionados.length === 0) {
      setError('Selecciona al menos un préstamo pendiente para cobrar.')
      return
    }
    if (!cuentaSeleccionadaId) {
      setError('Selecciona la cuenta donde recibes el pago.')
      return
    }
    if (!monto || Number.isNaN(montoNumerico) || montoNumerico <= 0) {
      setError('El monto recibido debe ser mayor a 0.')
      return
    }
    if (!/^\d+(\.\d{1,2})?$/.test(monto.trim())) {
      setError('El monto debe ser positivo y tener como máximo 2 decimales.')
      return
    }

    setGuardando(true)
    try {
      await cobrarPrestamos({
        persona_id: persona.id,
        prestamo_ids: seleccionados,
        cuenta_destino_id: cuentaSeleccionadaId,
        monto: monto.trim(),
        fecha: fecha || undefined,
        nombre: nota.trim() || undefined,
      })
      onCobrado()
      onClose()
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.detail)
      } else {
        setError('No se pudo registrar el cobro.')
      }
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Modal
      open={open}
      title={`Registrar cobro · ${persona.nombre}`}
      onClose={() => {
        if (!guardando) onClose()
      }}
    >
      {error && (
        <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Lista de préstamos seleccionables */}
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
              Préstamos a abonar (orden más antiguo primero)
            </span>
            {prestamosOrdenados.length > 1 && (
              <button
                type="button"
                onClick={seleccionarTodos}
                className="cursor-pointer text-xs font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
              >
                Seleccionar todos
              </button>
            )}
          </div>

          <div className="max-h-48 space-y-2 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/80 p-2.5 dark:border-slate-800 dark:bg-slate-950/60">
            {prestamosOrdenados.map((p) => {
              const checked = seleccionados.includes(p.id)
              return (
                <label
                  key={p.id}
                  className={[
                    'flex cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm transition-colors',
                    checked
                      ? 'border-emerald-400 bg-emerald-50/70 dark:border-emerald-600/60 dark:bg-emerald-950/40'
                      : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/60',
                  ].join(' ')}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => togglePrestamo(p.id)}
                      className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-900 dark:text-slate-100">
                        {p.nombre}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {p.cuenta_nombre} · {formatDate(p.fecha)}
                        {Number(p.monto_abonado) > 0 &&
                          ` · Abonado ${formatMoney(p.monto_abonado)}`}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 font-semibold text-amber-700 dark:text-amber-400">
                    {formatMoney(p.monto_pendiente)}
                  </span>
                </label>
              )
            })}
          </div>

          <div className="mt-2 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
            <span>
              {seleccionados.length}{' '}
              {seleccionados.length === 1
                ? 'préstamo seleccionado'
                : 'préstamos seleccionados'}
            </span>
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              Pendiente seleccionado: {formatMoney(totalSeleccionado)}
            </span>
          </div>
        </div>

        {/* Cuenta destino */}
        <div>
          <label
            htmlFor="cobro-cuenta"
            className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
          >
            Cuenta donde recibes el dinero
          </label>
          <select
            id="cobro-cuenta"
            required
            value={cuentaSeleccionadaId}
            onChange={(e) => setCuentaDestinoId(Number(e.target.value))}
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            {cuentas.map((cuenta) => (
              <option key={cuenta.id} value={cuenta.id}>
                {cuenta.nombre} ({formatMoney(cuenta.saldo_actual)})
              </option>
            ))}
          </select>
        </div>

        {/* Monto recibido y fecha */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="cobro-monto"
                className="text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Monto recibido
              </label>
              {totalSeleccionado > 0 && (
                <button
                  type="button"
                  onClick={() => setMonto(totalSeleccionado.toFixed(2))}
                  className="cursor-pointer text-xs font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                >
                  Exacto
                </button>
              )}
            </div>
            <input
              id="cobro-monto"
              type="number"
              step="0.01"
              min="0.01"
              required
              value={monto}
              onChange={(e) => setMonto(e.target.value)}
              placeholder="0.00"
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div>
            <label
              htmlFor="cobro-fecha"
              className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              Fecha
            </label>
            <input
              id="cobro-fecha"
              type="date"
              required
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
        </div>

        {/* Nota opcional */}
        <div>
          <label
            htmlFor="cobro-nota"
            className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
          >
            Concepto <span className="text-xs font-normal text-slate-400">(opcional)</span>
          </label>
          <input
            id="cobro-nota"
            type="text"
            maxLength={255}
            value={nota}
            onChange={(e) => setNota(e.target.value)}
            placeholder={`Pago de préstamo - ${persona.nombre}`}
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>

        {/* Vista previa en vivo del efecto */}
        {montoValido && seleccionados.length > 0 && (
          <div
            className={[
              'flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs',
              excedente > 0
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300'
                : montoNumerico < totalSeleccionado
                  ? 'border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300'
                  : 'border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-900/60 dark:bg-teal-950/40 dark:text-teal-300',
            ].join(' ')}
          >
            {excedente > 0 ? (
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0" />
            ) : montoNumerico < totalSeleccionado ? (
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <div>
              {excedente > 0 ? (
                <p>
                  Se aplicarán <strong>{formatMoney(aplicado)}</strong> como pago de
                  préstamo y el excedente de{' '}
                  <strong>{formatMoney(excedente)}</strong> se registrará como{' '}
                  <strong>ingreso propio</strong> en la misma cuenta.
                </p>
              ) : montoNumerico < totalSeleccionado ? (
                <p>
                  Abono parcial de <strong>{formatMoney(aplicado)}</strong>: se
                  aplicará en orden del préstamo más antiguo al más reciente. Quedarán{' '}
                  <strong>{formatMoney(totalSeleccionado - aplicado)}</strong>{' '}
                  pendientes.
                </p>
              ) : (
                <p>
                  Liquidará por completo{' '}
                  {seleccionados.length === 1
                    ? 'el préstamo seleccionado'
                    : `los ${seleccionados.length} préstamos seleccionados`}{' '}
                  por <strong>{formatMoney(aplicado)}</strong>.
                </p>
              )}
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={guardando}
            onClick={onClose}
            className="cursor-pointer rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={guardando || seleccionados.length === 0}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
          >
            {guardando && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{guardando ? 'Registrando...' : 'Registrar cobro'}</span>
          </button>
        </div>
      </form>
    </Modal>
  )
}
