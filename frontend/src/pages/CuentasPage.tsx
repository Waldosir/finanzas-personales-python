import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Calendar,
  CreditCard,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  Wallet,
} from 'lucide-react'
import { useEffect, useMemo, useState, type SubmitEvent } from 'react'
import { Link } from 'react-router-dom'
import { ApiError } from '../api/client'
import {
  actualizarCuenta,
  crearCuenta,
  eliminarCuenta,
  listarCuentas,
} from '../api/cuentas'
import { Modal } from '../components/Modal'
import type { CuentaResponse } from '../types/api'
import { formatDate, formatMoney } from '../utils/format'

export function CuentasPage() {
  const [cuentas, setCuentas] = useState<CuentaResponse[]>([])
  const [cargando, setCargando] = useState(true)
  const [errorCarga, setErrorCarga] = useState<string | null>(null)
  const [recargaId, setRecargaId] = useState(0)

  // Modal de crear / renombrar cuenta
  const [modalFormAbierto, setModalFormAbierto] = useState(false)
  const [cuentaEditando, setCuentaEditando] = useState<CuentaResponse | null>(null)
  const [nombreCuenta, setNombreCuenta] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [errorForm, setErrorForm] = useState<string | null>(null)

  // Modal de confirmar eliminación
  const [cuentaEliminando, setCuentaEliminando] = useState<CuentaResponse | null>(null)
  const [eliminando, setEliminando] = useState(false)
  const [errorEliminar, setErrorEliminar] = useState<string | null>(null)

  useEffect(() => {
    let cancelado = false

    listarCuentas()
      .then((lista) => {
        if (cancelado) return
        setCuentas(lista)
        setErrorCarga(null)
      })
      .catch((err: unknown) => {
        if (cancelado) return
        if (err instanceof ApiError) {
          setErrorCarga(err.detail)
        } else {
          setErrorCarga('No se pudieron cargar tus cuentas.')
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
  }, [recargaId])

  const totales = useMemo(() => {
    let activos = 0
    let deudas = 0
    for (const cuenta of cuentas) {
      const saldo = Number(cuenta.saldo_actual)
      if (saldo > 0) {
        activos += saldo
      } else if (saldo < 0) {
        deudas += saldo
      }
    }
    return {
      activos,
      deudas,
      neto: activos + deudas,
    }
  }, [cuentas])

  const reintentarCarga = () => {
    setCargando(true)
    setErrorCarga(null)
    setRecargaId((prev) => prev + 1)
  }

  const abrirModalCrear = () => {
    setCuentaEditando(null)
    setNombreCuenta('')
    setErrorForm(null)
    setModalFormAbierto(true)
  }

  const abrirModalEditar = (cuenta: CuentaResponse) => {
    setCuentaEditando(cuenta)
    setNombreCuenta(cuenta.nombre)
    setErrorForm(null)
    setModalFormAbierto(true)
  }

  const cerrarModalForm = () => {
    if (guardando) return
    setModalFormAbierto(false)
    setCuentaEditando(null)
    setNombreCuenta('')
    setErrorForm(null)
  }

  const handleGuardarCuenta = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErrorForm(null)

    const nombreLimpio = nombreCuenta.trim()
    if (!nombreLimpio) {
      setErrorForm('El nombre de la cuenta no puede estar vacío.')
      return
    }

    setGuardando(true)
    try {
      if (cuentaEditando) {
        const actualizada = await actualizarCuenta(cuentaEditando.id, {
          nombre: nombreLimpio,
        })
        setCuentas((prev) =>
          prev.map((c) => (c.id === actualizada.id ? actualizada : c)),
        )
      } else {
        const nueva = await crearCuenta({ nombre: nombreLimpio })
        setCuentas((prev) => [...prev, nueva])
      }
      setModalFormAbierto(false)
      setCuentaEditando(null)
      setNombreCuenta('')
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorForm(err.detail)
      } else {
        setErrorForm('No se pudo guardar la cuenta. Intenta de nuevo.')
      }
    } finally {
      setGuardando(false)
    }
  }

  const abrirModalEliminar = (cuenta: CuentaResponse) => {
    setCuentaEliminando(cuenta)
    setErrorEliminar(null)
  }

  const cerrarModalEliminar = () => {
    if (eliminando) return
    setCuentaEliminando(null)
    setErrorEliminar(null)
  }

  const handleConfirmarEliminar = async () => {
    if (!cuentaEliminando) return
    setErrorEliminar(null)
    setEliminando(true)
    try {
      await eliminarCuenta(cuentaEliminando.id)
      setCuentas((prev) => prev.filter((c) => c.id !== cuentaEliminando.id))
      setCuentaEliminando(null)
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorEliminar(err.detail)
      } else {
        setErrorEliminar('No se pudo eliminar la cuenta. Intenta de nuevo.')
      }
    } finally {
      setEliminando(false)
    }
  }

  const saldoCuentaEliminando = cuentaEliminando
    ? Number(cuentaEliminando.saldo_actual)
    : 0

  return (
    <section className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Cuentas</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Administra tus cuentas de efectivo, débito, ahorros y tarjetas de crédito.
          </p>
        </div>

        <button
          type="button"
          onClick={abrirModalCrear}
          className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
        >
          <Plus className="h-4 w-4" />
          <span>Nueva cuenta</span>
        </button>
      </div>

      {/* Error de carga */}
      {errorCarga && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorCarga}</span>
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

      {/* Resumen de saldos */}
      {!cargando && cuentas.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
              Saldo a favor
            </span>
            <p className="mt-1.5 text-xl font-bold text-emerald-600 dark:text-emerald-400">
              {formatMoney(totales.activos)}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
              Deudas
            </span>
            <p
              className={[
                'mt-1.5 text-xl font-bold',
                totales.deudas < 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-slate-700 dark:text-slate-300',
              ].join(' ')}
            >
              {formatMoney(totales.deudas)}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
              Patrimonio neto ({cuentas.length}{' '}
              {cuentas.length === 1 ? 'cuenta' : 'cuentas'})
            </span>
            <p
              className={[
                'mt-1.5 text-xl font-bold',
                totales.neto < 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-slate-900 dark:text-slate-100',
              ].join(' ')}
            >
              {formatMoney(totales.neto)}
            </p>
          </div>
        </div>
      )}

      {/* Listado de cuentas */}
      {cargando ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-20 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3 text-sm font-medium text-slate-500 dark:text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin text-emerald-600 dark:text-emerald-400" />
            <span>Cargando tus cuentas...</span>
          </div>
        </div>
      ) : cuentas.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center dark:border-slate-700 dark:bg-slate-900">
          <Wallet className="mx-auto h-10 w-10 text-slate-400" />
          <h2 className="mt-4 text-base font-semibold">Aún no tienes cuentas activas</h2>
          <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500 dark:text-slate-400">
            Crea tu primera cuenta (por ejemplo Efectivo, Débito o Tarjeta Crédito) para comenzar a registrar ingresos, gastos y traspasos.
          </p>
          <button
            type="button"
            onClick={abrirModalCrear}
            className="mt-5 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
          >
            <Plus className="h-4 w-4" />
            <span>Crear primera cuenta</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {cuentas.map((cuenta) => {
            const saldo = Number(cuenta.saldo_actual)
            const esDeuda = saldo < 0
            const esPositivo = saldo > 0

            return (
              <article
                key={cuenta.id}
                className={[
                  'flex flex-col justify-between rounded-2xl border bg-white p-5 shadow-sm transition-shadow hover:shadow-md dark:bg-slate-900',
                  esDeuda
                    ? 'border-rose-200 dark:border-rose-900/60'
                    : 'border-slate-200 dark:border-slate-800',
                ].join(' ')}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        className={[
                          'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                          esDeuda
                            ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-400'
                            : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400',
                        ].join(' ')}
                      >
                        {esDeuda ? (
                          <CreditCard className="h-5 w-5" />
                        ) : (
                          <Wallet className="h-5 w-5" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <h2 className="truncate text-base font-semibold text-slate-900 dark:text-slate-100">
                          {cuenta.nombre}
                        </h2>
                        <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                          <Calendar className="h-3 w-3" />
                          <span>Creada el {formatDate(cuenta.creado_en)}</span>
                        </p>
                      </div>
                    </div>

                    <span
                      className={[
                        'shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
                        esDeuda
                          ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                          : esPositivo
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
                      ].join(' ')}
                    >
                      {esDeuda ? 'Deuda' : esPositivo ? 'A favor' : 'Saldada'}
                    </span>
                  </div>

                  <div className="mt-5">
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Saldo actual
                    </span>
                    <p
                      className={[
                        'mt-0.5 text-2xl font-bold tracking-tight',
                        esDeuda
                          ? 'text-rose-600 dark:text-rose-400'
                          : esPositivo
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-800 dark:text-slate-200',
                      ].join(' ')}
                    >
                      {formatMoney(cuenta.saldo_actual)}
                    </p>
                  </div>
                </div>

                <div className="mt-5 flex items-center justify-between gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                  <Link
                    to={`/movimientos?cuenta_id=${cuenta.id}`}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                  >
                    <span>Ver movimientos</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => abrirModalEditar(cuenta)}
                      title="Renombrar cuenta"
                      aria-label={`Renombrar ${cuenta.nombre}`}
                      className="cursor-pointer rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => abrirModalEliminar(cuenta)}
                      title="Eliminar cuenta"
                      aria-label={`Eliminar ${cuenta.nombre}`}
                      className="cursor-pointer rounded-lg p-2 text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}

      {/* Modal Crear / Renombrar Cuenta */}
      <Modal
        open={modalFormAbierto}
        title={cuentaEditando ? 'Renombrar cuenta' : 'Nueva cuenta'}
        onClose={cerrarModalForm}
      >
        {errorForm && (
          <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorForm}</span>
          </div>
        )}

        <form onSubmit={handleGuardarCuenta} className="space-y-4">
          <div>
            <label
              htmlFor="cuenta-nombre"
              className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              Nombre de la cuenta
            </label>
            <input
              id="cuenta-nombre"
              type="text"
              required
              maxLength={100}
              autoFocus
              value={nombreCuenta}
              onChange={(e) => setNombreCuenta(e.target.value)}
              placeholder="Ej. Efectivo, Débito BBVA, Tarjeta Crédito"
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
            {!cuentaEditando && (
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                Toda cuenta nueva inicia con saldo de {formatMoney(0)}.
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={guardando}
              onClick={cerrarModalForm}
              className="cursor-pointer rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={guardando}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
            >
              {guardando && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>
                {guardando
                  ? 'Guardando...'
                  : cuentaEditando
                    ? 'Guardar cambios'
                    : 'Crear cuenta'}
              </span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Confirmar Eliminación */}
      <Modal
        open={cuentaEliminando !== null}
        title="Eliminar cuenta"
        onClose={cerrarModalEliminar}
      >
        {cuentaEliminando && (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
              <div className="text-sm text-slate-600 dark:text-slate-300">
                <p>
                  ¿Seguro que deseas eliminar la cuenta{' '}
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {cuentaEliminando.nombre}
                  </span>
                  ?
                </p>
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                  Se aplicará borrado lógico a la cuenta y a sus movimientos asociados. Podrás volver a usar este nombre en una cuenta nueva después.
                </p>
              </div>
            </div>

            {saldoCuentaEliminando !== 0 && !errorEliminar && (
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/60 dark:text-amber-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Esta cuenta tiene un saldo actual de{' '}
                  <strong>{formatMoney(cuentaEliminando.saldo_actual)}</strong>. Solo es posible eliminar cuentas cuyo saldo sea exactamente {formatMoney(0)}.
                </span>
              </div>
            )}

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
                onClick={cerrarModalEliminar}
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
                <span>{eliminando ? 'Eliminando...' : 'Eliminar cuenta'}</span>
              </button>
            </div>
          </div>
        )}
      </Modal>
    </section>
  )
}
