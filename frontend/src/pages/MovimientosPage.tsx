import {
  AlertCircle,
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Banknote,
  ChevronLeft,
  ChevronRight,
  Filter,
  HandCoins,
  Loader2,
  Plus,
  RotateCcw,
  Trash2,
  Wallet,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ApiError } from '../api/client'
import { listarCuentas } from '../api/cuentas'
import { eliminarMovimiento, listarMovimientos } from '../api/movimientos'
import { listarPersonas } from '../api/personas'
import { ConvertirPrestamoModal } from '../components/ConvertirPrestamoModal'
import { Modal } from '../components/Modal'
import { MovimientoFormModal } from '../components/MovimientoFormModal'
import { TraspasoFormModal } from '../components/TraspasoFormModal'
import type {
  CuentaResponse,
  MovimientoResponse,
  PersonaResponse,
  TipoMovimientoNombre,
} from '../types/api'
import { formatDate, formatMoney } from '../utils/format'

const PAGE_SIZE = 15

const TIPOS_VALIDOS: TipoMovimientoNombre[] = [
  'ingreso',
  'gasto',
  'prestamo_otorgado',
  'pago_prestamo',
  'entrada_cuenta',
  'salida_cuenta',
]

const TIPO_ETIQUETA: Record<TipoMovimientoNombre, string> = {
  ingreso: 'Ingreso',
  gasto: 'Gasto',
  prestamo_otorgado: 'Préstamo otorgado',
  pago_prestamo: 'Pago de préstamo',
  entrada_cuenta: 'Entrada traspaso',
  salida_cuenta: 'Salida traspaso',
}

export function MovimientosPage() {
  const [searchParams, setSearchParams] = useSearchParams()

  // Filtros sincronizados con la URL (?cuenta_id=...&tipo=...&fecha_desde=...&fecha_hasta=...)
  const cuentaIdParam = searchParams.get('cuenta_id')
  const cuentaIdFiltro =
    cuentaIdParam && /^\d+$/.test(cuentaIdParam) ? Number(cuentaIdParam) : undefined

  const tipoParam = searchParams.get('tipo')
  const tipoFiltro =
    tipoParam && TIPOS_VALIDOS.includes(tipoParam as TipoMovimientoNombre)
      ? (tipoParam as TipoMovimientoNombre)
      : undefined

  const fechaDesdeFiltro = searchParams.get('fecha_desde') || undefined
  const fechaHastaFiltro = searchParams.get('fecha_hasta') || undefined

  const paginaParam = searchParams.get('pagina')
  const pagina =
    paginaParam && /^\d+$/.test(paginaParam) ? Math.max(1, Number(paginaParam)) : 1

  const accionParam = searchParams.get('accion')

  const [cuentas, setCuentas] = useState<CuentaResponse[]>([])
  const [personas, setPersonas] = useState<PersonaResponse[]>([])
  const [movimientos, setMovimientos] = useState<MovimientoResponse[]>([])
  const [haySiguiente, setHaySiguiente] = useState(false)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [recargaId, setRecargaId] = useState(0)

  // Modales
  const [modalMovimientoManual, setModalMovimientoManual] = useState(false)
  const [modalTraspasoManual, setModalTraspasoManual] = useState(false)
  const [movimientoConvirtiendo, setMovimientoConvirtiendo] =
    useState<MovimientoResponse | null>(null)
  const [movimientoEliminando, setMovimientoEliminando] =
    useState<MovimientoResponse | null>(null)
  const [eliminando, setEliminando] = useState(false)
  const [errorEliminar, setErrorEliminar] = useState<string | null>(null)

  const modalMovimientoAbierto =
    modalMovimientoManual ||
    (!cargando && accionParam === 'movimiento' && cuentas.length > 0)
  const modalTraspasoAbierto =
    modalTraspasoManual ||
    (!cargando && accionParam === 'traspaso' && cuentas.length >= 2)

  const limpiarAccionUrl = () => {
    if (!searchParams.has('accion')) return
    const next = new URLSearchParams(searchParams)
    next.delete('accion')
    setSearchParams(next, { replace: true })
  }

  const cerrarModalMovimiento = () => {
    setModalMovimientoManual(false)
    limpiarAccionUrl()
  }

  const cerrarModalTraspaso = () => {
    setModalTraspasoManual(false)
    limpiarAccionUrl()
  }

  useEffect(() => {
    let cancelado = false
    const offset = (pagina - 1) * PAGE_SIZE

    Promise.all([
      listarCuentas(),
      listarPersonas(),
      listarMovimientos({
        cuenta_id: cuentaIdFiltro,
        tipo: tipoFiltro,
        fecha_desde: fechaDesdeFiltro,
        fecha_hasta: fechaHastaFiltro,
        limit: PAGE_SIZE + 1,
        offset,
      }),
    ])
      .then(([cuentasData, personasData, movsData]) => {
        if (cancelado) return
        setCuentas(cuentasData)
        setPersonas(personasData)
        setHaySiguiente(movsData.length > PAGE_SIZE)
        setMovimientos(movsData.slice(0, PAGE_SIZE))
        setError(null)
      })
      .catch((err: unknown) => {
        if (cancelado) return
        if (err instanceof ApiError) {
          setError(err.detail)
        } else {
          setError('No se pudieron cargar los movimientos.')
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
  }, [cuentaIdFiltro, tipoFiltro, fechaDesdeFiltro, fechaHastaFiltro, pagina, recargaId])

  const mapaCuentas = useMemo(() => {
    const mapa = new Map<number, CuentaResponse>()
    for (const cuenta of cuentas) {
      mapa.set(cuenta.id, cuenta)
    }
    return mapa
  }, [cuentas])

  const tieneFiltrosActivos = Boolean(
    cuentaIdFiltro !== undefined ||
      tipoFiltro ||
      fechaDesdeFiltro ||
      fechaHastaFiltro,
  )

  const actualizarFiltro = (clave: string, valor: string) => {
    const next = new URLSearchParams(searchParams)
    if (valor) {
      next.set(clave, valor)
    } else {
      next.delete(clave)
    }
    next.delete('pagina')
    setSearchParams(next)
  }

  const limpiarFiltros = () => {
    setSearchParams({})
  }

  const irAPagina = (nuevaPagina: number) => {
    const next = new URLSearchParams(searchParams)
    if (nuevaPagina <= 1) {
      next.delete('pagina')
    } else {
      next.set('pagina', String(nuevaPagina))
    }
    setSearchParams(next)
  }

  const recargar = () => {
    setRecargaId((prev) => prev + 1)
  }

  const handleConfirmarEliminar = async () => {
    if (!movimientoEliminando) return
    setErrorEliminar(null)
    setEliminando(true)
    try {
      await eliminarMovimiento(movimientoEliminando.id)
      setMovimientoEliminando(null)
      // Si borramos el único elemento de una página > 1, retrocedemos una página
      if (movimientos.length === 1 && pagina > 1) {
        irAPagina(pagina - 1)
      } else {
        recargar()
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorEliminar(err.detail)
      } else {
        setErrorEliminar('No se pudo eliminar el movimiento.')
      }
    } finally {
      setEliminando(false)
    }
  }

  return (
    <section className="space-y-6">
      {/* Encabezado y acciones */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Movimientos y Traspasos</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Registra ingresos, gastos o traspasos entre tus cuentas y filtra tu historial.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={cuentas.length < 2}
            onClick={() => setModalTraspasoManual(true)}
            title={
              cuentas.length < 2
                ? 'Necesitas al menos 2 cuentas activas para hacer un traspaso'
                : 'Transferir dinero entre dos cuentas propias'
            }
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm font-semibold text-blue-700 transition-colors hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-blue-900/60 dark:bg-blue-950/60 dark:text-blue-300 dark:hover:bg-blue-950"
          >
            <ArrowLeftRight className="h-4 w-4" />
            <span>Traspaso</span>
          </button>

          <button
            type="button"
            disabled={cuentas.length === 0}
            onClick={() => setModalMovimientoManual(true)}
            title={
              cuentas.length === 0
                ? 'Crea primero una cuenta para registrar movimientos'
                : 'Registrar nuevo ingreso o gasto'
            }
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
          >
            <Plus className="h-4 w-4" />
            <span>Nuevo movimiento</span>
          </button>
        </div>
      </div>

      {/* Barra de filtros */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
            <Filter className="h-3.5 w-3.5" />
            <span>Filtros</span>
          </div>
          {tieneFiltrosActivos && (
            <button
              type="button"
              onClick={limpiarFiltros}
              className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Limpiar filtros</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label
              htmlFor="filtro-cuenta"
              className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              Cuenta
            </label>
            <select
              id="filtro-cuenta"
              value={cuentaIdFiltro ?? ''}
              onChange={(e) => actualizarFiltro('cuenta_id', e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              <option value="">Todas las cuentas</option>
              {cuentas.map((cuenta) => (
                <option key={cuenta.id} value={cuenta.id}>
                  {cuenta.nombre}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="filtro-tipo"
              className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              Tipo
            </label>
            <select
              id="filtro-tipo"
              value={tipoFiltro ?? ''}
              onChange={(e) => actualizarFiltro('tipo', e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              <option value="">Todos los tipos</option>
              {TIPOS_VALIDOS.map((tipo) => (
                <option key={tipo} value={tipo}>
                  {TIPO_ETIQUETA[tipo]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="filtro-desde"
              className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              Desde
            </label>
            <input
              id="filtro-desde"
              type="date"
              value={fechaDesdeFiltro ?? ''}
              onChange={(e) => actualizarFiltro('fecha_desde', e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div>
            <label
              htmlFor="filtro-hasta"
              className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              Hasta
            </label>
            <input
              id="filtro-hasta"
              type="date"
              value={fechaHastaFiltro ?? ''}
              onChange={(e) => actualizarFiltro('fecha_hasta', e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={recargar}
            className="cursor-pointer rounded-lg bg-rose-600 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-700"
          >
            Reintentar
          </button>
        </div>
      )}

      {/* Contenido principal */}
      {cargando ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-20 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3 text-sm font-medium text-slate-500 dark:text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin text-emerald-600 dark:text-emerald-400" />
            <span>Cargando movimientos...</span>
          </div>
        </div>
      ) : cuentas.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center dark:border-slate-700 dark:bg-slate-900">
          <Wallet className="mx-auto h-10 w-10 text-slate-400" />
          <h2 className="mt-4 text-base font-semibold">Primero necesitas crear una cuenta</h2>
          <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500 dark:text-slate-400">
            Crea al menos una cuenta en la sección Cuentas para poder registrar ingresos y gastos (y al menos dos para hacer traspasos).
          </p>
          <Link
            to="/cuentas"
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
          >
            <Wallet className="h-4 w-4" />
            <span>Ir a Cuentas</span>
          </Link>
        </div>
      ) : movimientos.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center dark:border-slate-700 dark:bg-slate-900">
          <ArrowLeftRight className="mx-auto h-10 w-10 text-slate-400" />
          <h2 className="mt-4 text-base font-semibold">
            {tieneFiltrosActivos
              ? 'No hay movimientos que coincidan con esos filtros'
              : 'Aún no has registrado movimientos'}
          </h2>
          <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500 dark:text-slate-400">
            {tieneFiltrosActivos
              ? 'Prueba cambiando o limpiando los filtros para ver más resultados.'
              : 'Registra tu primer ingreso o gasto con el botón "Nuevo movimiento".'}
          </p>
          {tieneFiltrosActivos ? (
            <button
              type="button"
              onClick={limpiarFiltros}
              className="mt-5 inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Limpiar filtros</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setModalMovimientoManual(true)}
              className="mt-5 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
            >
              <Plus className="h-4 w-4" />
              <span>Nuevo movimiento</span>
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3.5">Concepto</th>
                  <th className="px-4 py-3.5">Cuenta</th>
                  <th className="px-4 py-3.5">Tipo</th>
                  <th className="px-4 py-3.5">Fecha</th>
                  <th className="px-4 py-3.5 text-right">Monto</th>
                  <th className="px-4 py-3.5 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {movimientos.map((mov) => {
                  const esPositivo = mov.signo === 1
                  const esTraspaso =
                    mov.tipo === 'entrada_cuenta' || mov.tipo === 'salida_cuenta'
                  const esPrestamoOtorgado = mov.tipo === 'prestamo_otorgado'
                  const esPagoPrestamo = mov.tipo === 'pago_prestamo'

                  return (
                    <tr
                      key={mov.id}
                      className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <div
                            className={[
                              'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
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
                          <div>
                            <span className="font-medium text-slate-900 dark:text-slate-100">
                              {mov.nombre}
                            </span>
                            {mov.persona_nombre && (
                              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                {esPrestamoOtorgado
                                  ? `A ${mov.persona_nombre}${
                                      mov.prestamo_estado
                                        ? ` · ${
                                            mov.prestamo_estado === 'saldado'
                                              ? 'Saldado'
                                              : 'Pendiente'
                                          }`
                                        : ''
                                    }`
                                  : `De ${mov.persona_nombre}`}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3.5 text-slate-600 dark:text-slate-300">
                        {mapaCuentas.get(mov.cuenta_id)?.nombre ?? `Cuenta #${mov.cuenta_id}`}
                      </td>

                      <td className="px-4 py-3.5">
                        <span
                          className={[
                            'inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold',
                            esTraspaso
                              ? 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300'
                              : esPrestamoOtorgado
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                                : esPagoPrestamo
                                  ? 'bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300'
                                  : esPositivo
                                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                                    : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
                          ].join(' ')}
                        >
                          {TIPO_ETIQUETA[mov.tipo]}
                        </span>
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap text-slate-600 dark:text-slate-400">
                        {formatDate(mov.fecha)}
                      </td>

                      <td
                        className={[
                          'px-4 py-3.5 text-right font-semibold whitespace-nowrap',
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
                      </td>

                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          {mov.tipo === 'gasto' && (
                            <button
                              type="button"
                              onClick={() => setMovimientoConvirtiendo(mov)}
                              title="Marcar este gasto como préstamo"
                              aria-label={`Marcar ${mov.nombre} como préstamo`}
                              className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-amber-50 hover:text-amber-700 dark:hover:bg-amber-950/60 dark:hover:text-amber-400"
                            >
                              <HandCoins className="h-4 w-4" />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setMovimientoEliminando(mov)
                              setErrorEliminar(null)
                            }}
                            title="Eliminar movimiento"
                            aria-label={`Eliminar ${mov.nombre}`}
                            className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {/* Controles de paginación */}
          {(pagina > 1 || haySiguiente) && (
            <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3.5 text-sm dark:border-slate-800">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Página {pagina} · Mostrando {movimientos.length} registros
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={pagina <= 1}
                  onClick={() => irAPagina(pagina - 1)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  <span>Anterior</span>
                </button>
                <button
                  type="button"
                  disabled={!haySiguiente}
                  onClick={() => irAPagina(pagina + 1)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <span>Siguiente</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal Nuevo Movimiento */}
      <MovimientoFormModal
        open={modalMovimientoAbierto}
        cuentas={cuentas}
        cuentaInicialId={cuentaIdFiltro}
        onClose={cerrarModalMovimiento}
        onCreated={recargar}
      />

      {/* Modal Traspaso */}
      <TraspasoFormModal
        open={modalTraspasoAbierto}
        cuentas={cuentas}
        onClose={cerrarModalTraspaso}
        onCreated={recargar}
      />

      {/* Modal Marcar Gasto como Préstamo */}
      <ConvertirPrestamoModal
        open={movimientoConvirtiendo !== null}
        movimiento={movimientoConvirtiendo}
        cuentaNombre={
          movimientoConvirtiendo
            ? (mapaCuentas.get(movimientoConvirtiendo.cuenta_id)?.nombre ??
              `Cuenta #${movimientoConvirtiendo.cuenta_id}`)
            : ''
        }
        personas={personas}
        onClose={() => setMovimientoConvirtiendo(null)}
        onConverted={recargar}
        onPersonaCreada={(nueva) => setPersonas((prev) => [...prev, nueva])}
      />

      {/* Modal Confirmar Eliminación */}
      <Modal
        open={movimientoEliminando !== null}
        title="Eliminar movimiento"
        onClose={() => {
          if (eliminando) return
          setMovimientoEliminando(null)
          setErrorEliminar(null)
        }}
      >
        {movimientoEliminando && (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
              <div className="text-sm text-slate-600 dark:text-slate-300">
                <p>
                  ¿Eliminar el movimiento{' '}
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {movimientoEliminando.nombre}
                  </span>{' '}
                  por{' '}
                  <span className="font-semibold">
                    {formatMoney(movimientoEliminando.monto)}
                  </span>
                  ?
                </p>
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                  El saldo de la cuenta se recalculará automáticamente al excluir este movimiento.
                </p>
              </div>
            </div>

            {errorEliminar && (
              <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{errorEliminar}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={eliminando}
                onClick={() => {
                  setMovimientoEliminando(null)
                  setErrorEliminar(null)
                }}
                className="cursor-pointer rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={eliminando}
                onClick={handleConfirmarEliminar}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {eliminando && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{eliminando ? 'Eliminando...' : 'Eliminar'}</span>
              </button>
            </div>
          </div>
        )}
      </Modal>
    </section>
  )
}
