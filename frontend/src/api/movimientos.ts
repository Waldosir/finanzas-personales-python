import type {
  MovimientoCreateRequest,
  MovimientoFiltros,
  MovimientoResponse,
  TraspasoCreateRequest,
  TraspasoResponse,
} from '../types/api'
import { apiRequest } from './client'

export function listarMovimientos(
  filtros: MovimientoFiltros = {},
): Promise<MovimientoResponse[]> {
  const params = new URLSearchParams()
  if (filtros.cuenta_id !== undefined) {
    params.set('cuenta_id', String(filtros.cuenta_id))
  }
  if (filtros.tipo) {
    params.set('tipo', filtros.tipo)
  }
  if (filtros.fecha_desde) {
    params.set('fecha_desde', filtros.fecha_desde)
  }
  if (filtros.fecha_hasta) {
    params.set('fecha_hasta', filtros.fecha_hasta)
  }
  if (filtros.limit !== undefined) {
    params.set('limit', String(filtros.limit))
  }
  if (filtros.offset !== undefined) {
    params.set('offset', String(filtros.offset))
  }

  const query = params.toString()
  return apiRequest<MovimientoResponse[]>(
    query ? `/movimientos?${query}` : '/movimientos',
  )
}

export function crearMovimiento(
  datos: MovimientoCreateRequest,
): Promise<MovimientoResponse> {
  return apiRequest<MovimientoResponse>('/movimientos', {
    method: 'POST',
    body: datos,
  })
}

export function crearTraspaso(
  datos: TraspasoCreateRequest,
): Promise<TraspasoResponse> {
  return apiRequest<TraspasoResponse>('/movimientos/traspaso', {
    method: 'POST',
    body: datos,
  })
}

export function eliminarMovimiento(movimientoId: number): Promise<void> {
  return apiRequest<void>(`/movimientos/${movimientoId}`, {
    method: 'DELETE',
  })
}
