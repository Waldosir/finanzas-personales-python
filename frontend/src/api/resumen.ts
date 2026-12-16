import type { ResumenFiltros, ResumenFinancieroResponse } from '../types/api'
import { apiRequest } from './client'

export function obtenerResumen(
  filtros: ResumenFiltros = {},
): Promise<ResumenFinancieroResponse> {
  const params = new URLSearchParams()
  if (filtros.anio !== undefined) {
    params.set('anio', String(filtros.anio))
  }
  if (filtros.mes !== undefined) {
    params.set('mes', String(filtros.mes))
  }
  if (filtros.fecha_desde) {
    params.set('fecha_desde', filtros.fecha_desde)
  }
  if (filtros.fecha_hasta) {
    params.set('fecha_hasta', filtros.fecha_hasta)
  }

  const query = params.toString()
  return apiRequest<ResumenFinancieroResponse>(
    query ? `/resumen?${query}` : '/resumen',
  )
}
