import type {
  CuentaCreateRequest,
  CuentaResponse,
  CuentaUpdateRequest,
} from '../types/api'
import { apiRequest } from './client'

export function listarCuentas(): Promise<CuentaResponse[]> {
  return apiRequest<CuentaResponse[]>('/cuentas')
}

export function obtenerCuenta(cuentaId: number): Promise<CuentaResponse> {
  return apiRequest<CuentaResponse>(`/cuentas/${cuentaId}`)
}

export function crearCuenta(datos: CuentaCreateRequest): Promise<CuentaResponse> {
  return apiRequest<CuentaResponse>('/cuentas', {
    method: 'POST',
    body: datos,
  })
}

export function actualizarCuenta(
  cuentaId: number,
  datos: CuentaUpdateRequest,
): Promise<CuentaResponse> {
  return apiRequest<CuentaResponse>(`/cuentas/${cuentaId}`, {
    method: 'PATCH',
    body: datos,
  })
}

export function eliminarCuenta(cuentaId: number): Promise<void> {
  return apiRequest<void>(`/cuentas/${cuentaId}`, {
    method: 'DELETE',
  })
}
