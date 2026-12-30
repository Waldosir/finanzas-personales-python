import type {
  CobroPrestamoRequest,
  CobroPrestamoResponse,
  MovimientoResponse,
  PrestamoCreateRequest,
  PrestamoDesdeMovimientoRequest,
  PrestamoDetalleResponse,
  PrestamoFiltros,
  PrestamoResponse,
} from '../types/api'
import { apiRequest } from './client'

export function listarPrestamos(
  filtros: PrestamoFiltros = {},
): Promise<PrestamoResponse[]> {
  const params = new URLSearchParams()
  if (filtros.persona_id !== undefined) {
    params.set('persona_id', String(filtros.persona_id))
  }
  if (filtros.estado) {
    params.set('estado', filtros.estado)
  }
  if (filtros.cuenta_id !== undefined) {
    params.set('cuenta_id', String(filtros.cuenta_id))
  }

  const query = params.toString()
  return apiRequest<PrestamoResponse[]>(
    query ? `/prestamos?${query}` : '/prestamos',
  )
}

export function obtenerPrestamoDetalle(
  prestamoId: number,
): Promise<PrestamoDetalleResponse> {
  return apiRequest<PrestamoDetalleResponse>(`/prestamos/${prestamoId}`)
}

export function crearPrestamo(
  datos: PrestamoCreateRequest,
): Promise<PrestamoResponse> {
  return apiRequest<PrestamoResponse>('/prestamos', {
    method: 'POST',
    body: datos,
  })
}

export function convertirMovimientoAPrestamo(
  movimientoId: number,
  datos: PrestamoDesdeMovimientoRequest,
): Promise<PrestamoResponse> {
  return apiRequest<PrestamoResponse>(
    `/prestamos/desde-movimiento/${movimientoId}`,
    {
      method: 'POST',
      body: datos,
    },
  )
}

export function revertirPrestamoAGasto(
  prestamoId: number,
): Promise<MovimientoResponse> {
  return apiRequest<MovimientoResponse>(
    `/prestamos/${prestamoId}/revertir-a-gasto`,
    {
      method: 'POST',
    },
  )
}

export function cobrarPrestamos(
  datos: CobroPrestamoRequest,
): Promise<CobroPrestamoResponse> {
  return apiRequest<CobroPrestamoResponse>('/prestamos/cobrar', {
    method: 'POST',
    body: datos,
  })
}
