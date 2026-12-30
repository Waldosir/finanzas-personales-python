import {
  AlertCircle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  HandCoins,
  Loader2,
  Plus,
  Scale,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ApiError } from '../api/client'
import { listarCuentas } from '../api/cuentas'
import { listarMovimientos } from '../api/movimientos'
import { obtenerResumen } from '../api/resumen'
import { DonutChart, type DonutSlice } from '../components/DonutChart'
import type {
  CuentaResponse,
  MovimientoResponse,
  ResumenFinancieroResponse,
  TipoMovimientoNombre,
} from '../types/api'
import { formatDate, formatMoney } from '../utils/format'

const MESES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
]

const PALETA_GASTOS = [
  '#f43f5e', // rose-500
  '#f97316', // orange-500
  '#f59e0b', // amber-500
  '#ec4899', // pink-500
  '#a855f7', // purple-500
  '#ef4444', // red-500
  '#eab308', // yellow-500
  '#d946ef', // fuchsia-500
]

const PALETA_AHORROS = [
  '#10b981', // emerald-500
  '#3b82f6', // blue-500
  '#06b6d4', // cyan-500
  '#14b8a6', // teal-500
  '#6366f1', // indigo-500
  '#22c55e', // green-500
  '#0ea5e9', // sky-500
  '#8b5cf6', // violet-500
]

const TIPO_ETIQUETA: Record<TipoMovimientoNombre, string> = {
  ingreso: 'Ingreso',
  gasto: 'Gasto',
  prestamo_otorgado: 'Préstamo otorgado',
  pago_prestamo: 'Pago de préstamo',
  entrada_cuenta: 'Entrada traspaso',
  salida_cuenta: 'Salida traspaso',
}

type ModoPeriodo = 'mensual' | 'historico'
type ModoDonaGastos = 'propio' | 'ocupado'

function obtenerRangoMes(anio: number, mes: number): {
  fecha_desde: string
  fecha_hasta: string
} {
  const ultimoDia = new Date(anio, mes, 0).getDate()
  const mesStr = String(mes).padStart(2, '0')
  const diaStr = String(ultimoDia).padStart(2, '0')
  return {
    fecha_desde: `${anio}-${mesStr}-01`,
    fecha_hasta: `${anio}-${mesStr}-${diaStr}`,
  }
}

async function obtenerMovimientosPorTipo(
  tipo: TipoMovimientoNombre,
  filtros: {
    fecha_desde?: string
    fecha_hasta?: string
  },
): Promise<MovimientoResponse[]> {
  const todos: MovimientoResponse[] = []
  let offset = 0
  const limit = 100

  while (true) {
    const lote = await listarMovimientos({
      tipo,
      fecha_desde: filtros.fecha_desde,
      fecha_hasta: filtros.fecha_hasta,
      limit,
      offset,
    })
    todos.push(...lote)
    if (lote.length < limit) {
      break
    }
    offset += limit
  }

  return todos
}

export function DashboardPage() {
  const navigate = useNavigate()
  const [anioActual] = useState<number>(() => new Date().getFullYear())
  const [modo, setModo] = useState<ModoPeriodo>('mensual')
  const [anio, setAnio] = useState<number>(() => new Date().getFullYear())
  const [mes, setMes] = useState<number>(() => new Date().getMonth() + 1)
  const [recargaId, setRecargaId] = useState<number>(0)

  const [modoDonaGastos, setModoDonaGastos] = useState<ModoDonaGastos>('propio')
  const [resumen, setResumen] = useState<ResumenFinancieroResponse | null>(null)
  const [cuentas, setCuentas] = useState<CuentaResponse[]>([])
  const [gastosPeriodo, setGastosPeriodo] = useState<MovimientoResponse[]>([])
  const [prestamosOtorgadosPeriodo, setPrestamosOtorgadosPeriodo] = useState<
    MovimientoResponse[]
  >([])
  const [ultimosMovimientos, setUltimosMovimientos] = useState<MovimientoResponse[]>([])
  const [cargando, setCargando] = useState<boolean>(true)
  const [error, setError] = useState<string | null>(null)

  const aniosDisponibles = useMemo(() => {
    const lista: number[] = []
    for (let y = anioActual + 1; y >= anioActual - 6; y--) {
      lista.push(y)
    }
    return lista
  }, [anioActual])

  useEffect(() => {
    let cancelado = false
    const rango = modo === 'mensual' ? obtenerRangoMes(anio, mes) : {}

    Promise.all([
      obtenerResumen(modo === 'mensual' ? { anio, mes } : {}),
      listarCuentas(),
      obtenerMovimientosPorTipo('gasto', rango),
      obtenerMovimientosPorTipo('prestamo_otorgado', rango),
      listarMovimientos({ limit: 5 }),
    ])
      .then(
        ([
          resumenData,
          cuentasData,
          gastosData,
          prestamosPeriodoData,
          recientesData,
        ]) => {
          if (cancelado) return
          setResumen(resumenData)
          setCuentas(cuentasData)
          setGastosPeriodo(gastosData)
          setPrestamosOtorgadosPeriodo(prestamosPeriodoData)
          setUltimosMovimientos(recientesData)
          setError(null)
        },
      )
      .catch((err: unknown) => {
        if (cancelado) return
        if (err instanceof ApiError) {
          setError(err.detail)
        } else {
          setError('No se pudo cargar el resumen financiero.')
        }
      })
      .finally(() => {
        if (!cancelado) {
          setCargando(false)
        }
      })

    return () => {
      cancelado = true
    }
  }, [modo, anio, mes, recargaId])

  const reintentarCarga = () => {
    setCargando(true)
    setError(null)
    setRecargaId((prev) => prev + 1)
  }

  const cambiarMes = (delta: number) => {
    let nuevoMes = mes + delta
    let nuevoAnio = anio
    if (nuevoMes < 1) {
      nuevoMes = 12
      nuevoAnio -= 1
    } else if (nuevoMes > 12) {
      nuevoMes = 1
      nuevoAnio += 1
    }
    setMes(nuevoMes)
    setAnio(nuevoAnio)
  }

  const mapaCuentas = useMemo(() => {
    const mapa = new Map<number, CuentaResponse>()
    for (const cuenta of cuentas) {
      mapa.set(cuenta.id, cuenta)
    }
    return mapa
  }, [cuentas])

  // Dona 1: Gastos propios o Total ocupado (gastos + préstamos otorgados) por cuenta
  const slicesGastosPorCuenta: DonutSlice[] = useMemo(() => {
    const origen =
      modoDonaGastos === 'ocupado'
        ? [...gastosPeriodo, ...prestamosOtorgadosPeriodo]
        : gastosPeriodo

    const acumulados = new Map<number, number>()
    for (const mov of origen) {
      const monto = Number(mov.monto)
      if (!Number.isNaN(monto) && monto > 0) {
        acumulados.set(mov.cuenta_id, (acumulados.get(mov.cuenta_id) ?? 0) + monto)
      }
    }

    return Array.from(acumulados.entries())
      .map(([cuentaId, total]) => ({
        id: cuentaId,
        label: mapaCuentas.get(cuentaId)?.nombre ?? `Cuenta #${cuentaId}`,
        value: Number(total.toFixed(2)),
      }))
      .sort((a, b) => b.value - a.value)
  }, [gastosPeriodo, prestamosOtorgadosPeriodo, modoDonaGastos, mapaCuentas])

  // Dona 2: Ahorros / saldos positivos por cuenta
  const slicesAhorrosPorCuenta: DonutSlice[] = useMemo(() => {
    return cuentas
      .map((cuenta) => ({
        id: cuenta.id,
        label: cuenta.nombre,
        value: Number(cuenta.saldo_actual),
      }))
      .filter((item) => item.value > 0)
      .sort((a, b) => b.value - a.value)
  }, [cuentas])

  // Cuentas con deuda (saldo negativo), separadas de la dona de ahorros
  const cuentasConDeuda = useMemo(() => {
    return cuentas
      .filter((cuenta) => Number(cuenta.saldo_actual) < 0)
      .sort((a, b) => Number(a.saldo_actual) - Number(b.saldo_actual))
  }, [cuentas])

  const etiquetaPeriodo =
    modo === 'mensual' ? `${MESES[mes - 1]} ${anio}` : 'Histórico completo'

  const patrimonioNum = Number(resumen?.patrimonio_neto ?? 0)
  const flujoNum = Number(resumen?.flujo_neto ?? 0)
  const gastosNum = Number(resumen?.total_gastos ?? 0)
  const prestamosPeriodoNum = Number(resumen?.total_prestamos_periodo ?? 0)
  const totalOcupadoPeriodo = gastosNum + prestamosPeriodoNum
  const prestamosPendienteNum = Number(resumen?.total_prestamos_pendiente ?? 0)
  const prestamosPendientesCount = resumen?.cantidad_prestamos_pendientes ?? 0

  return (
    <section className="space-y-6">
      {/* Encabezado y accesos rápidos */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Resumen de tu patrimonio y actividad en{' '}
            <span className="font-medium text-slate-800 dark:text-slate-200">
              {etiquetaPeriodo}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={cuentas.length < 2}
            onClick={() => navigate('/movimientos?accion=traspaso')}
            title={
              cuentas.length < 2
                ? 'Necesitas al menos 2 cuentas activas para hacer un traspaso'
                : 'Transferir dinero entre dos cuentas propias'
            }
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-sm font-semibold text-blue-700 transition-colors hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-blue-900/60 dark:bg-blue-950/60 dark:text-blue-300 dark:hover:bg-blue-950"
          >
            <ArrowLeftRight className="h-4 w-4" />
            <span>Traspaso</span>
          </button>

          <button
            type="button"
            disabled={cuentas.length === 0}
            onClick={() => navigate('/movimientos?accion=movimiento')}
            title={
              cuentas.length === 0
                ? 'Crea primero una cuenta para registrar movimientos'
                : 'Registrar nuevo ingreso o gasto'
            }
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
          >
            <Plus className="h-4 w-4" />
            <span>Movimiento</span>
          </button>
        </div>
      </div>

      {/* Selector de periodo */}
      <div className="flex flex-wrap items-center gap-2">
          {/* Toggle Mensual / Histórico */}
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setModo('mensual')}
              className={[
                'cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors',
                modo === 'mensual'
                  ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white',
              ].join(' ')}
            >
              Por mes
            </button>
            <button
              type="button"
              onClick={() => setModo('historico')}
              className={[
                'cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors',
                modo === 'historico'
                  ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white',
              ].join(' ')}
            >
              Histórico
            </button>
          </div>

          {/* Controles de mes y año */}
          {modo === 'mensual' && (
            <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => cambiarMes(-1)}
                aria-label="Mes anterior"
                className="cursor-pointer rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <select
                aria-label="Seleccionar mes"
                value={mes}
                onChange={(e) => setMes(Number(e.target.value))}
                className="cursor-pointer rounded-lg bg-transparent px-2 py-1 text-xs font-semibold text-slate-800 focus:outline-none dark:bg-slate-900 dark:text-slate-100"
              >
                {MESES.map((nombre, index) => (
                  <option key={nombre} value={index + 1}>
                    {nombre}
                  </option>
                ))}
              </select>
              <select
                aria-label="Seleccionar año"
                value={anio}
                onChange={(e) => setAnio(Number(e.target.value))}
                className="cursor-pointer rounded-lg bg-transparent px-2 py-1 text-xs font-semibold text-slate-800 focus:outline-none dark:bg-slate-900 dark:text-slate-100"
              >
                {aniosDisponibles.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => cambiarMes(1)}
                aria-label="Mes siguiente"
                className="cursor-pointer rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
      </div>

      {/* Estado de error */}
      {error && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={reintentarCarga}
            className="cursor-pointer rounded-lg bg-rose-600 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-700"
          >
            Reintentar
          </button>
        </div>
      )}

      {/* Estado de carga inicial */}
      {cargando && !resumen ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-20 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3 text-sm font-medium text-slate-500 dark:text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin text-emerald-600 dark:text-emerald-400" />
            <span>Cargando tu resumen financiero...</span>
          </div>
        </div>
      ) : (
        <>
          {/* 4 Tarjetas KPI */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {/* Patrimonio Neto */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                  Patrimonio neto
                </span>
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400">
                  <Wallet className="h-4 w-4" />
                </div>
              </div>
              <p
                className={[
                  'mt-3 text-2xl font-bold tracking-tight',
                  patrimonioNum < 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-900 dark:text-slate-100',
                ].join(' ')}
              >
                {formatMoney(resumen?.patrimonio_neto ?? 0)}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {resumen?.cantidad_cuentas ?? 0}{' '}
                {resumen?.cantidad_cuentas === 1 ? 'cuenta activa' : 'cuentas activas'}
              </p>
            </div>

            {/* Ingresos */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                  Ingresos
                </span>
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400">
                  <TrendingUp className="h-4 w-4" />
                </div>
              </div>
              <p className="mt-3 text-2xl font-bold tracking-tight text-emerald-600 dark:text-emerald-400">
                {formatMoney(resumen?.total_ingresos ?? 0)}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {etiquetaPeriodo}
              </p>
            </div>

            {/* Gastos */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                  Gastos
                </span>
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-400">
                  <TrendingDown className="h-4 w-4" />
                </div>
              </div>
              <p className="mt-3 text-2xl font-bold tracking-tight text-rose-600 dark:text-rose-400">
                {formatMoney(resumen?.total_gastos ?? 0)}
              </p>
              {prestamosPeriodoNum > 0 ? (
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  + {formatMoney(prestamosPeriodoNum)} en préstamos (
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    {formatMoney(totalOcupadoPeriodo)} total ocupado
                  </span>
                  )
                </p>
              ) : (
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {etiquetaPeriodo}
                </p>
              )}
            </div>

            {/* Flujo Neto */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                  Flujo neto
                </span>
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-400">
                  <Scale className="h-4 w-4" />
                </div>
              </div>
              <p
                className={[
                  'mt-3 text-2xl font-bold tracking-tight',
                  flujoNum >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400',
                ].join(' ')}
              >
                {flujoNum > 0 ? '+' : ''}
                {formatMoney(resumen?.flujo_neto ?? 0)}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Ingresos menos gastos ({etiquetaPeriodo})
              </p>
            </div>
          </div>

          {/* Tarjeta separada: Préstamos por cobrar */}
          <div className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between dark:border-amber-900/60 dark:bg-slate-900">
            <div className="flex items-center gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400">
                <HandCoins className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-semibold tracking-wide text-amber-700 uppercase dark:text-amber-400">
                  Préstamos por cobrar
                </p>
                <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                  <span className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                    {formatMoney(prestamosPendienteNum)}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {prestamosPendientesCount === 0
                      ? 'Sin préstamos pendientes por cobrar'
                      : `${prestamosPendientesCount} ${
                          prestamosPendientesCount === 1
                            ? 'préstamo abierto'
                            : 'préstamos abiertos'
                        }`}
                  </span>
                </div>
              </div>
            </div>

            <Link
              to="/prestamos"
              className="inline-flex items-center gap-1.5 self-start rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-100 sm:self-auto dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300 dark:hover:bg-amber-950"
            >
              <span>Administrar préstamos</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {/* 2 Gráficas circulares (Donas) */}
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <DonutChart
              title={
                modoDonaGastos === 'propio'
                  ? 'Gastos por cuenta'
                  : 'Total ocupado por cuenta'
              }
              subtitle={
                modoDonaGastos === 'propio'
                  ? `Solo gastos propios registrados en ${etiquetaPeriodo}`
                  : `Gastos propios + préstamos otorgados en ${etiquetaPeriodo}`
              }
              slices={slicesGastosPorCuenta}
              palette={PALETA_GASTOS}
              centerLabel={
                modoDonaGastos === 'propio' ? 'Gasto propio' : 'Total ocupado'
              }
              emptyMessage={
                modoDonaGastos === 'propio'
                  ? `No registraste gastos propios en ${etiquetaPeriodo}.`
                  : `No registraste gastos ni préstamos en ${etiquetaPeriodo}.`
              }
              headerAction={
                <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-800 dark:bg-slate-950">
                  <button
                    type="button"
                    onClick={() => setModoDonaGastos('propio')}
                    className={[
                      'cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors',
                      modoDonaGastos === 'propio'
                        ? 'bg-rose-600 text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white',
                    ].join(' ')}
                  >
                    Gasto propio
                  </button>
                  <button
                    type="button"
                    onClick={() => setModoDonaGastos('ocupado')}
                    className={[
                      'cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors',
                      modoDonaGastos === 'ocupado'
                        ? 'bg-amber-600 text-white dark:bg-amber-500 dark:text-slate-950'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white',
                    ].join(' ')}
                  >
                    Total ocupado
                  </button>
                </div>
              }
            />

            <DonutChart
              title="Ahorros y saldos positivos por cuenta"
              subtitle="Distribución actual entre tus cuentas con saldo a favor"
              slices={slicesAhorrosPorCuenta}
              palette={PALETA_AHORROS}
              centerLabel="Saldo a favor"
              emptyMessage="Aún no tienes cuentas con saldo positivo."
            />
          </div>

          {/* Cuentas con saldo negativo / deudas (si existen) */}
          {cuentasConDeuda.length > 0 && (
            <div className="rounded-2xl border border-rose-200 bg-white p-5 shadow-sm dark:border-rose-900/60 dark:bg-slate-900">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CreditCard className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                  <h2 className="text-sm font-semibold text-rose-700 dark:text-rose-400">
                    Cuentas con saldo negativo (deudas)
                  </h2>
                </div>
                <Link
                  to="/cuentas"
                  className="text-xs font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                >
                  Administrar cuentas →
                </Link>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {cuentasConDeuda.map((cuenta) => (
                  <Link
                    key={cuenta.id}
                    to={`/movimientos?cuenta_id=${cuenta.id}`}
                    className="flex items-center justify-between rounded-xl border border-rose-100 bg-rose-50/60 px-4 py-3 text-sm transition-colors hover:bg-rose-50 dark:border-rose-900/50 dark:bg-rose-950/30 dark:hover:bg-rose-950/50"
                  >
                    <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                      {cuenta.nombre}
                    </span>
                    <span className="ml-3 shrink-0 font-bold text-rose-600 dark:text-rose-400">
                      {formatMoney(cuenta.saldo_actual)}
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* Últimos movimientos */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold tracking-tight">
                  Últimos movimientos
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Actividad más reciente en todas tus cuentas
                </p>
              </div>
              <Link
                to="/movimientos"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
              >
                <span>Ver todos</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            {cuentas.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 px-6 py-10 text-center dark:border-slate-700">
                <Wallet className="mx-auto h-8 w-8 text-slate-400" />
                <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-300">
                  Aún no tienes cuentas registradas
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Crea tu primera cuenta (Efectivo, Débito o Tarjeta) para empezar a registrar movimientos.
                </p>
                <Link
                  to="/cuentas"
                  className="mt-4 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
                >
                  <Wallet className="h-4 w-4" />
                  <span>Ir a Cuentas</span>
                </Link>
              </div>
            ) : ultimosMovimientos.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 px-6 py-10 text-center dark:border-slate-700">
                <ArrowLeftRight className="mx-auto h-8 w-8 text-slate-400" />
                <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-300">
                  Todavía no hay movimientos registrados
                </p>
                <Link
                  to="/movimientos?accion=movimiento"
                  className="mt-4 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
                >
                  <span>Registrar primer movimiento</span>
                </Link>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {ultimosMovimientos.map((mov) => {
                  const esPositivo = mov.signo === 1
                  const esTraspaso =
                    mov.tipo === 'entrada_cuenta' || mov.tipo === 'salida_cuenta'
                  const esPrestamoOtorgado = mov.tipo === 'prestamo_otorgado'
                  const esPagoPrestamo = mov.tipo === 'pago_prestamo'

                  return (
                    <li
                      key={mov.id}
                      className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div
                          className={[
                            'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
                            esTraspaso
                              ? 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-400'
                              : esPrestamoOtorgado
                                ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400'
                                : esPagoPrestamo
                                  ? 'bg-teal-100 text-teal-700 dark:bg-teal-950 dark:text-teal-400'
                                  : esPositivo
                                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400'
                                    : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-400',
                          ].join(' ')}
                        >
                          {esTraspaso ? (
                            <ArrowLeftRight className="h-4 w-4" />
                          ) : esPrestamoOtorgado ? (
                            <HandCoins className="h-4 w-4" />
                          ) : esPagoPrestamo ? (
                            <Banknote className="h-4 w-4" />
                          ) : esPositivo ? (
                            <ArrowDownLeft className="h-4 w-4" />
                          ) : (
                            <ArrowUpRight className="h-4 w-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                            {mov.nombre}
                          </p>
                          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                            {mapaCuentas.get(mov.cuenta_id)?.nombre ?? `Cuenta #${mov.cuenta_id}`} ·{' '}
                            {TIPO_ETIQUETA[mov.tipo]}
                            {mov.persona_nombre ? ` (${mov.persona_nombre})` : ''} ·{' '}
                            {formatDate(mov.fecha)}
                          </p>
                        </div>
                      </div>

                      <span
                        className={[
                          'shrink-0 text-sm font-semibold',
                          esTraspaso
                            ? 'text-blue-600 dark:text-blue-400'
                            : esPrestamoOtorgado
                              ? 'text-amber-600 dark:text-amber-400'
                              : esPagoPrestamo
                                ? 'text-teal-600 dark:text-teal-400'
                                : esPositivo
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400',
                        ].join(' ')}
                      >
                        {esPositivo ? '+' : '-'}
                        {formatMoney(mov.monto)}
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  )
}
