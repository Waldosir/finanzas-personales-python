import {
  AlertCircle,
  AlertTriangle,
  Banknote,
  CheckCircle2,
  Clock,
  HandCoins,
  History,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState, type SubmitEvent } from 'react'
import { Link } from 'react-router-dom'
import { ApiError } from '../api/client'
import { listarCuentas } from '../api/cuentas'
import { eliminarMovimiento } from '../api/movimientos'
import {
  actualizarPersona,
  crearPersona,
  eliminarPersona,
  listarPersonas,
} from '../api/personas'
import {
  listarPrestamos,
  obtenerPrestamoDetalle,
  revertirPrestamoAGasto,
} from '../api/prestamos'
import { CobrarPrestamoModal } from '../components/CobrarPrestamoModal'
import { Modal } from '../components/Modal'
import { PrestamoFormModal } from '../components/PrestamoFormModal'
import type {
  CuentaResponse,
  EstadoPrestamo,
  PersonaResponse,
  PrestamoDetalleResponse,
  PrestamoResponse,
} from '../types/api'
import { formatDate, formatMoney } from '../utils/format'

type FiltroEstado = 'todos' | EstadoPrestamo

interface CobroContexto {
  persona: PersonaResponse
  prestamosPendientes: PrestamoResponse[]
  prestamosInicialesIds: number[]
  key: string
}

export function PrestamosPage() {
  const [cuentas, setCuentas] = useState<CuentaResponse[]>([])
  const [personas, setPersonas] = useState<PersonaResponse[]>([])
  const [prestamos, setPrestamos] = useState<PrestamoResponse[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [recargaId, setRecargaId] = useState(0)

  // Filtros
  const [estadoFiltro, setEstadoFiltro] = useState<FiltroEstado>('pendiente')
  const [personaIdFiltro, setPersonaIdFiltro] = useState<number | null>(null)
  const [cuentaIdFiltro, setCuentaIdFiltro] = useState<number | null>(null)

  // Modales de préstamo / cobro
  const [modalNuevoPrestamo, setModalNuevoPrestamo] = useState(false)
  const [cobroContexto, setCobroContexto] = useState<CobroContexto | null>(null)

  // Modal detalle de abonos
  const [detallePrestamo, setDetallePrestamo] =
    useState<PrestamoDetalleResponse | null>(null)
  const [cargandoDetalle, setCargandoDetalle] = useState(false)
  const [errorDetalle, setErrorDetalle] = useState<string | null>(null)
  const [eliminandoAbonoMovId, setEliminandoAbonoMovId] = useState<number | null>(
    null,
  )

  // Modal revertir a gasto
  const [prestamoRevirtiendo, setPrestamoRevirtiendo] =
    useState<PrestamoResponse | null>(null)
  const [revirtiendo, setRevirtiendo] = useState(false)
  const [errorRevertir, setErrorRevertir] = useState<string | null>(null)

  // Modales de persona (crear / renombrar / eliminar)
  const [modalPersonaAbierto, setModalPersonaAbierto] = useState(false)
  const [personaEditando, setPersonaEditando] = useState<PersonaResponse | null>(
    null,
  )
  const [nombrePersonaInput, setNombrePersonaInput] = useState('')
  const [guardandoPersona, setGuardandoPersona] = useState(false)
  const [errorPersona, setErrorPersona] = useState<string | null>(null)

  const [personaEliminando, setPersonaEliminando] =
    useState<PersonaResponse | null>(null)
  const [eliminandoPersona, setEliminandoPersona] = useState(false)
  const [errorEliminarPersona, setErrorEliminarPersona] = useState<string | null>(
    null,
  )

  useEffect(() => {
    let cancelado = false

    Promise.all([listarCuentas(), listarPersonas(), listarPrestamos()])
      .then(([cuentasData, personasData, prestamosData]) => {
        if (cancelado) return
        setCuentas(cuentasData)
        setPersonas(personasData)
        setPrestamos(prestamosData)
        setError(null)
      })
      .catch((err: unknown) => {
        if (cancelado) return
        if (err instanceof ApiError) {
          setError(err.detail)
        } else {
          setError('No se pudieron cargar los préstamos.')
        }
      })
      .finally(() => {
        if (!cancelado) setCargando(false)
      })

    return () => {
      cancelado = true
    }
  }, [recargaId])

  const recargar = () => setRecargaId((prev) => prev + 1)

  const resumen = useMemo(() => {
    let totalPorCobrar = 0
    let prestamosPendientesCount = 0
    let personasConDeuda = 0

    for (const p of personas) {
      const saldo = Number(p.saldo_pendiente)
      if (saldo > 0) {
        totalPorCobrar += saldo
        personasConDeuda += 1
      }
      prestamosPendientesCount += p.cantidad_prestamos_pendientes
    }

    return {
      totalPorCobrar,
      prestamosPendientesCount,
      personasConDeuda,
    }
  }, [personas])

  const personaActivaFiltro = useMemo(
    () => personas.find((p) => p.id === personaIdFiltro) ?? null,
    [personas, personaIdFiltro],
  )

  const prestamosFiltrados = useMemo(
    () =>
      prestamos.filter((p) => {
        if (estadoFiltro !== 'todos' && p.estado !== estadoFiltro) return false
        if (personaIdFiltro !== null && p.persona_id !== personaIdFiltro)
          return false
        if (cuentaIdFiltro !== null && p.cuenta_id !== cuentaIdFiltro)
          return false
        return true
      }),
    [prestamos, estadoFiltro, personaIdFiltro, cuentaIdFiltro],
  )

  const abrirCobroPersona = (
    persona: PersonaResponse,
    soloPrestamoId?: number,
  ) => {
    const pendientesPersona = prestamos.filter(
      (p) => p.persona_id === persona.id && p.estado === 'pendiente',
    )
    if (pendientesPersona.length === 0) return

    const iniciales =
      soloPrestamoId !== undefined
        ? [soloPrestamoId]
        : pendientesPersona.map((p) => p.id)

    setCobroContexto({
      persona,
      prestamosPendientes: pendientesPersona,
      prestamosInicialesIds: iniciales,
      key: `${persona.id}-${iniciales.join(',')}-${recargaId}`,
    })
  }

  const abrirDetalleAbonos = async (prestamoId: number) => {
    setErrorDetalle(null)
    setCargandoDetalle(true)
    try {
      const detalle = await obtenerPrestamoDetalle(prestamoId)
      setDetallePrestamo(detalle)
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorDetalle(err.detail)
      } else {
        setErrorDetalle('No se pudo cargar el detalle de abonos.')
      }
    } finally {
      setCargandoDetalle(false)
    }
  }

  const handleEliminarPagoDesdeDetalle = async (movimientoPagoId: number) => {
    if (!detallePrestamo) return
    setErrorDetalle(null)
    setEliminandoAbonoMovId(movimientoPagoId)
    try {
      await eliminarMovimiento(movimientoPagoId)
      const actualizado = await obtenerPrestamoDetalle(detallePrestamo.id)
      setDetallePrestamo(actualizado)
      recargar()
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorDetalle(err.detail)
      } else {
        setErrorDetalle('No se pudo eliminar el movimiento de pago.')
      }
    } finally {
      setEliminandoAbonoMovId(null)
    }
  }

  const handleConfirmarRevertir = async () => {
    if (!prestamoRevirtiendo) return
    setErrorRevertir(null)
    setRevirtiendo(true)
    try {
      await revertirPrestamoAGasto(prestamoRevirtiendo.id)
      setPrestamoRevirtiendo(null)
      recargar()
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorRevertir(err.detail)
      } else {
        setErrorRevertir('No se pudo revertir el préstamo a gasto.')
      }
    } finally {
      setRevirtiendo(false)
    }
  }

  const abrirModalCrearPersona = () => {
    setPersonaEditando(null)
    setNombrePersonaInput('')
    setErrorPersona(null)
    setModalPersonaAbierto(true)
  }

  const abrirModalEditarPersona = (persona: PersonaResponse) => {
    setPersonaEditando(persona)
    setNombrePersonaInput(persona.nombre)
    setErrorPersona(null)
    setModalPersonaAbierto(true)
  }

  const handleGuardarPersona = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    const limpio = nombrePersonaInput.trim()
    if (!limpio) {
      setErrorPersona('El nombre de la persona no puede estar vacío.')
      return
    }
    setErrorPersona(null)
    setGuardandoPersona(true)
    try {
      if (personaEditando) {
        await actualizarPersona(personaEditando.id, { nombre: limpio })
      } else {
        await crearPersona({ nombre: limpio })
      }
      setModalPersonaAbierto(false)
      setPersonaEditando(null)
      setNombrePersonaInput('')
      recargar()
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorPersona(err.detail)
      } else {
        setErrorPersona('No se pudo guardar la persona.')
      }
    } finally {
      setGuardandoPersona(false)
    }
  }

  const handleConfirmarEliminarPersona = async () => {
    if (!personaEliminando) return
    setErrorEliminarPersona(null)
    setEliminandoPersona(true)
    try {
      await eliminarPersona(personaEliminando.id)
      if (personaIdFiltro === personaEliminando.id) {
        setPersonaIdFiltro(null)
      }
      setPersonaEliminando(null)
      recargar()
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorEliminarPersona(err.detail)
      } else {
        setErrorEliminarPersona('No se pudo eliminar la persona.')
      }
    } finally {
      setEliminandoPersona(false)
    }
  }

  return (
    <section className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Préstamos</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Lleva el control de a quién le prestaste dinero, registra abonos parciales o múltiples y cobra en cualquier cuenta.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={abrirModalCrearPersona}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <UserPlus className="h-4 w-4" />
            <span>Nueva persona</span>
          </button>

          <button
            type="button"
            disabled={cuentas.length === 0}
            onClick={() => setModalNuevoPrestamo(true)}
            title={
              cuentas.length === 0
                ? 'Crea primero una cuenta para registrar préstamos'
                : 'Registrar un nuevo préstamo directo'
            }
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400"
          >
            <Plus className="h-4 w-4" />
            <span>Nuevo préstamo</span>
          </button>
        </div>
      </div>

      {/* Error global */}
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

      {cargando ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-20 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3 text-sm font-medium text-slate-500 dark:text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin text-amber-600 dark:text-amber-400" />
            <span>Cargando préstamos...</span>
          </div>
        </div>
      ) : cuentas.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center dark:border-slate-700 dark:bg-slate-900">
          <Wallet className="mx-auto h-10 w-10 text-slate-400" />
          <h2 className="mt-4 text-base font-semibold">
            Primero necesitas crear una cuenta
          </h2>
          <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500 dark:text-slate-400">
            Crea al menos una cuenta para poder registrar de dónde sale el dinero que prestas y dónde recibes los cobros.
          </p>
          <Link
            to="/cuentas"
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
          >
            <Wallet className="h-4 w-4" />
            <span>Ir a Cuentas</span>
          </Link>
        </div>
      ) : (
        <>
          {/* Tarjetas resumen */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                  Total por cobrar
                </span>
                <HandCoins className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              </div>
              <p className="mt-2 text-2xl font-bold text-amber-600 dark:text-amber-400">
                {formatMoney(resumen.totalPorCobrar)}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Saldo pendiente global
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                  Préstamos abiertos
                </span>
                <Clock className="h-4 w-4 text-slate-500 dark:text-slate-400" />
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">
                {resumen.prestamosPendientesCount}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Con saldo pendiente mayor a $0.00
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                  Personas
                </span>
                <Users className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">
                {resumen.personasConDeuda}{' '}
                <span className="text-sm font-normal text-slate-500 dark:text-slate-400">
                  / {personas.length}
                </span>
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Con deuda activa en tu catálogo
              </p>
            </div>
          </div>

          {/* Catálogo de Personas */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold tracking-wide text-slate-600 uppercase dark:text-slate-400">
                Personas ({personas.length})
              </h2>
              {personaActivaFiltro && (
                <button
                  type="button"
                  onClick={() => setPersonaIdFiltro(null)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-200 dark:bg-amber-950 dark:text-amber-300"
                >
                  <span>Filtrando: {personaActivaFiltro.nombre}</span>
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            {personas.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center dark:border-slate-700 dark:bg-slate-900">
                <Users className="mx-auto h-9 w-9 text-slate-400" />
                <p className="mt-3 text-sm font-semibold">
                  Aún no has registrado personas
                </p>
                <p className="mx-auto mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
                  Agrega una persona aquí o convierte un gasto existente desde Movimientos para empezar a rastrear préstamos.
                </p>
                <button
                  type="button"
                  onClick={abrirModalCrearPersona}
                  className="mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>Agregar persona</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {personas.map((persona) => {
                  const saldo = Number(persona.saldo_pendiente)
                  const seleccionada = personaIdFiltro === persona.id

                  return (
                    <div
                      key={persona.id}
                      className={[
                        'flex flex-col justify-between rounded-2xl border bg-white p-4 shadow-sm transition-colors dark:bg-slate-900',
                        seleccionada
                          ? 'border-amber-500 ring-2 ring-amber-500/20 dark:border-amber-400'
                          : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700',
                      ].join(' ')}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setPersonaIdFiltro((prev) =>
                              prev === persona.id ? null : persona.id,
                            )
                          }
                          className="min-w-0 flex-1 cursor-pointer text-left"
                        >
                          <p className="truncate text-base font-semibold text-slate-900 dark:text-slate-100">
                            {persona.nombre}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            {persona.cantidad_prestamos_pendientes === 0
                              ? 'Sin préstamos pendientes'
                              : `${persona.cantidad_prestamos_pendientes} ${
                                  persona.cantidad_prestamos_pendientes === 1
                                    ? 'préstamo pendiente'
                                    : 'préstamos pendientes'
                                }`}
                          </p>
                        </button>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => abrirModalEditarPersona(persona)}
                            title="Renombrar persona"
                            aria-label={`Renombrar ${persona.nombre}`}
                            className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPersonaEliminando(persona)
                              setErrorEliminarPersona(null)
                            }}
                            title={
                              saldo > 0
                                ? 'Salda sus préstamos antes de eliminar'
                                : 'Eliminar persona'
                            }
                            aria-label={`Eliminar ${persona.nombre}`}
                            className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="mt-4 flex items-end justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                        <div>
                          <span className="text-[11px] font-medium text-slate-500 uppercase dark:text-slate-400">
                            Te debe
                          </span>
                          <p
                            className={[
                              'text-lg font-bold',
                              saldo > 0
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-600 dark:text-emerald-400',
                            ].join(' ')}
                          >
                            {formatMoney(saldo)}
                          </p>
                        </div>

                        {saldo > 0 ? (
                          <button
                            type="button"
                            onClick={() => abrirCobroPersona(persona)}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
                          >
                            <Banknote className="h-3.5 w-3.5" />
                            <span>Cobrar</span>
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Al día</span>
                          </span>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* Lista de Préstamos */}
          <div className="space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
                {(
                  [
                    { valor: 'pendiente', etiqueta: 'Pendientes' },
                    { valor: 'saldado', etiqueta: 'Saldados' },
                    { valor: 'todos', etiqueta: 'Todos' },
                  ] as const
                ).map(({ valor, etiqueta }) => (
                  <button
                    key={valor}
                    type="button"
                    onClick={() => setEstadoFiltro(valor)}
                    className={[
                      'cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors',
                      estadoFiltro === valor
                        ? 'bg-amber-600 text-white dark:bg-amber-500 dark:text-slate-950'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800',
                    ].join(' ')}
                  >
                    {etiqueta}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <select
                  aria-label="Filtrar préstamos por cuenta"
                  value={cuentaIdFiltro ?? ''}
                  onChange={(e) =>
                    setCuentaIdFiltro(
                      e.target.value ? Number(e.target.value) : null,
                    )
                  }
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <option value="">Todas las cuentas</option>
                  {cuentas.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {prestamosFiltrados.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center dark:border-slate-700 dark:bg-slate-900">
                <HandCoins className="mx-auto h-9 w-9 text-slate-400" />
                <h3 className="mt-3 text-sm font-semibold">
                  No hay préstamos en esta vista
                </h3>
                <p className="mx-auto mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                  {estadoFiltro === 'pendiente'
                    ? 'No tienes préstamos pendientes con los filtros actuales. Puedes registrar uno directo o marcar un gasto existente desde Movimientos.'
                    : 'Prueba cambiando el filtro de estado, persona o cuenta.'}
                </p>
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                      <tr>
                        <th className="px-5 py-3.5">Préstamo</th>
                        <th className="px-4 py-3.5">Persona</th>
                        <th className="px-4 py-3.5">Cuenta origen</th>
                        <th className="px-4 py-3.5">Fecha</th>
                        <th className="px-4 py-3.5 text-right">Progreso</th>
                        <th className="px-4 py-3.5 text-right">Pendiente</th>
                        <th className="px-4 py-3.5 text-right">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {prestamosFiltrados.map((p) => {
                        const original = Number(p.monto_original)
                        const abonado = Number(p.monto_abonado)
                        const pendiente = Number(p.monto_pendiente)
                        const porcentaje =
                          original > 0
                            ? Math.min(100, Math.round((abonado / original) * 100))
                            : 0
                        const personaObj = personas.find(
                          (per) => per.id === p.persona_id,
                        )

                        return (
                          <tr
                            key={p.id}
                            className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                          >
                            <td className="px-5 py-3.5">
                              <p className="font-medium text-slate-900 dark:text-slate-100">
                                {p.nombre}
                              </p>
                              <span
                                className={[
                                  'mt-1 inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold',
                                  p.estado === 'pendiente'
                                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                                    : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
                                ].join(' ')}
                              >
                                {p.estado === 'pendiente' ? 'Pendiente' : 'Saldado'}
                              </span>
                            </td>

                            <td className="px-4 py-3.5 font-medium text-slate-700 dark:text-slate-200">
                              {p.persona_nombre}
                            </td>

                            <td className="px-4 py-3.5 text-slate-600 dark:text-slate-300">
                              {p.cuenta_nombre}
                            </td>

                            <td className="px-4 py-3.5 whitespace-nowrap text-slate-600 dark:text-slate-400">
                              {formatDate(p.fecha)}
                            </td>

                            <td className="px-4 py-3.5 text-right">
                              <div className="ml-auto w-28">
                                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                                  <span>{formatMoney(abonado)}</span>
                                  <span>{formatMoney(original)}</span>
                                </div>
                                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                                  <div
                                    className={[
                                      'h-full rounded-full transition-all',
                                      p.estado === 'saldado'
                                        ? 'bg-emerald-500'
                                        : 'bg-amber-500',
                                    ].join(' ')}
                                    style={{ width: `${porcentaje}%` }}
                                  />
                                </div>
                              </div>
                            </td>

                            <td
                              className={[
                                'px-4 py-3.5 text-right font-semibold whitespace-nowrap',
                                pendiente > 0
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-emerald-600 dark:text-emerald-400',
                              ].join(' ')}
                            >
                              {formatMoney(pendiente)}
                            </td>

                            <td className="px-4 py-3.5 text-right">
                              <div className="inline-flex items-center justify-end gap-1">
                                {p.estado === 'pendiente' && personaObj && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      abrirCobroPersona(personaObj, p.id)
                                    }
                                    title="Registrar cobro de este préstamo"
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-950"
                                  >
                                    <Banknote className="h-3.5 w-3.5" />
                                    <span>Cobrar</span>
                                  </button>
                                )}

                                {abonado > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => abrirDetalleAbonos(p.id)}
                                    title="Ver historial de abonos"
                                    aria-label={`Ver abonos de ${p.nombre}`}
                                    className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                                  >
                                    <History className="h-4 w-4" />
                                  </button>
                                )}

                                {abonado === 0 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPrestamoRevirtiendo(p)
                                      setErrorRevertir(null)
                                    }}
                                    title="Deshacer préstamo y regresarlo a gasto"
                                    aria-label={`Revertir ${p.nombre} a gasto`}
                                    className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-amber-50 hover:text-amber-700 dark:hover:bg-amber-950/60 dark:hover:text-amber-400"
                                  >
                                    <RotateCcw className="h-4 w-4" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {/* Modal Nuevo Préstamo */}
      <PrestamoFormModal
        open={modalNuevoPrestamo}
        cuentas={cuentas}
        personas={personas}
        personaInicialId={personaIdFiltro ?? undefined}
        onClose={() => setModalNuevoPrestamo(false)}
        onCreated={recargar}
        onPersonaCreada={(nueva) => setPersonas((prev) => [...prev, nueva])}
      />

      {/* Modal Cobrar Préstamos */}
      {cobroContexto && (
        <CobrarPrestamoModal
          key={cobroContexto.key}
          open={true}
          persona={cobroContexto.persona}
          prestamosPendientes={cobroContexto.prestamosPendientes}
          prestamosInicialesIds={cobroContexto.prestamosInicialesIds}
          cuentas={cuentas}
          onClose={() => setCobroContexto(null)}
          onCobrado={recargar}
        />
      )}

      {/* Modal Detalle de Abonos */}
      <Modal
        open={detallePrestamo !== null || cargandoDetalle}
        title={
          detallePrestamo
            ? `Abonos · ${detallePrestamo.nombre}`
            : 'Cargando abonos...'
        }
        onClose={() => {
          if (eliminandoAbonoMovId !== null) return
          setDetallePrestamo(null)
          setErrorDetalle(null)
        }}
      >
        {cargandoDetalle ? (
          <div className="flex items-center justify-center py-8 text-sm text-slate-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            <span>Cargando historial...</span>
          </div>
        ) : detallePrestamo ? (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-center text-xs dark:bg-slate-950/60">
              <div>
                <p className="text-slate-500 dark:text-slate-400">Original</p>
                <p className="mt-0.5 font-bold text-slate-900 dark:text-slate-100">
                  {formatMoney(detallePrestamo.monto_original)}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Abonado</p>
                <p className="mt-0.5 font-bold text-emerald-600 dark:text-emerald-400">
                  {formatMoney(detallePrestamo.monto_abonado)}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Pendiente</p>
                <p className="mt-0.5 font-bold text-amber-600 dark:text-amber-400">
                  {formatMoney(detallePrestamo.monto_pendiente)}
                </p>
              </div>
            </div>

            {errorDetalle && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{errorDetalle}</span>
              </div>
            )}

            {detallePrestamo.abonos.length === 0 ? (
              <p className="py-4 text-center text-sm text-slate-500 dark:text-slate-400">
                Este préstamo no tiene abonos activos.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                {detallePrestamo.abonos.map((abono) => (
                  <li
                    key={abono.id}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-900 dark:text-slate-100">
                        {abono.nombre}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Recibido en {abono.cuenta_destino_nombre} ·{' '}
                        {formatDate(abono.fecha)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                        +{formatMoney(abono.monto)}
                      </span>
                      <button
                        type="button"
                        disabled={eliminandoAbonoMovId !== null}
                        onClick={() =>
                          handleEliminarPagoDesdeDetalle(abono.movimiento_id)
                        }
                        title="Eliminar pago (restaura el saldo pendiente)"
                        aria-label={`Eliminar abono ${abono.nombre}`}
                        className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50 dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
                      >
                        {eliminandoAbonoMovId === abono.movimiento_id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <p className="text-xs text-slate-500 dark:text-slate-400">
              Nota: si eliminas un pago, se deshace el movimiento de cobro en tu cuenta y se restaura el saldo pendiente del préstamo.
            </p>
          </div>
        ) : null}
      </Modal>

      {/* Modal Confirmar Revertir a Gasto */}
      <Modal
        open={prestamoRevirtiendo !== null}
        title="Revertir préstamo a gasto"
        onClose={() => {
          if (revirtiendo) return
          setPrestamoRevirtiendo(null)
          setErrorRevertir(null)
        }}
      >
        {prestamoRevirtiendo && (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
              <div className="text-sm text-slate-600 dark:text-slate-300">
                <p>
                  ¿Deshacer el préstamo{' '}
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {prestamoRevirtiendo.nombre}
                  </span>{' '}
                  de{' '}
                  <span className="font-semibold">
                    {prestamoRevirtiendo.persona_nombre}
                  </span>{' '}
                  ({formatMoney(prestamoRevirtiendo.monto_original)}) y regresarlo
                  como gasto propio?
                </p>
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                  El saldo de tu cuenta ({prestamoRevirtiendo.cuenta_nombre}) seguirá
                  igual, pero volverá a contarse en tus gastos personales.
                </p>
              </div>
            </div>

            {errorRevertir && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{errorRevertir}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={revirtiendo}
                onClick={() => setPrestamoRevirtiendo(null)}
                className="cursor-pointer rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={revirtiendo}
                onClick={handleConfirmarRevertir}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-60 dark:bg-amber-500 dark:text-slate-950"
              >
                {revirtiendo && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{revirtiendo ? 'Revirtiendo...' : 'Revertir a gasto'}</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal Crear / Renombrar Persona */}
      <Modal
        open={modalPersonaAbierto}
        title={personaEditando ? 'Renombrar persona' : 'Nueva persona'}
        onClose={() => {
          if (guardandoPersona) return
          setModalPersonaAbierto(false)
          setPersonaEditando(null)
          setErrorPersona(null)
        }}
      >
        <form onSubmit={handleGuardarPersona} className="space-y-4">
          {errorPersona && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorPersona}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="persona-nombre"
              className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              Nombre
            </label>
            <input
              id="persona-nombre"
              type="text"
              required
              maxLength={100}
              value={nombrePersonaInput}
              onChange={(e) => setNombrePersonaInput(e.target.value)}
              placeholder="Ej. Carlos, Ana, Mamá"
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={guardandoPersona}
              onClick={() => setModalPersonaAbierto(false)}
              className="cursor-pointer rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={guardandoPersona}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 dark:bg-emerald-500 dark:text-slate-950"
            >
              {guardandoPersona && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>
                {guardandoPersona
                  ? 'Guardando...'
                  : personaEditando
                    ? 'Guardar cambios'
                    : 'Agregar persona'}
              </span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Eliminar Persona */}
      <Modal
        open={personaEliminando !== null}
        title="Eliminar persona"
        onClose={() => {
          if (eliminandoPersona) return
          setPersonaEliminando(null)
          setErrorEliminarPersona(null)
        }}
      >
        {personaEliminando && (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
              <div className="text-sm text-slate-600 dark:text-slate-300">
                <p>
                  ¿Eliminar a{' '}
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {personaEliminando.nombre}
                  </span>{' '}
                  de tu catálogo?
                </p>
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                  Solo se puede eliminar si su saldo pendiente es $0.00. Los movimientos históricos de tus cuentas se mantendrán intactos.
                </p>
              </div>
            </div>

            {errorEliminarPersona && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{errorEliminarPersona}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={eliminandoPersona}
                onClick={() => setPersonaEliminando(null)}
                className="cursor-pointer rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={eliminandoPersona}
                onClick={handleConfirmarEliminarPersona}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {eliminandoPersona && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{eliminandoPersona ? 'Eliminando...' : 'Eliminar'}</span>
              </button>
            </div>
          </div>
        )}
      </Modal>
    </section>
  )
}
