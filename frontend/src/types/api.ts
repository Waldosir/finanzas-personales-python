export type TipoMovimientoNombre =
  | 'ingreso'
  | 'gasto'
  | 'entrada_cuenta'
  | 'salida_cuenta'

export type TipoMovimientoManual = 'ingreso' | 'gasto'

export interface UsuarioResponse {
  id: number
  nombre_usuario: string
  creado_en: string
}

export interface CredencialesRequest {
  nombre_usuario: string
  contrasena: string
}

export interface TokenResponse {
  access_token: string
  token_type: string
}

export interface CuentaResponse {
  id: number
  nombre: string
  creado_en: string
  saldo_actual: string
}

export interface CuentaCreateRequest {
  nombre: string
}

export interface CuentaUpdateRequest {
  nombre: string
}

export interface MovimientoResponse {
  id: number
  cuenta_id: number
  tipo_movimiento_id: number
  tipo: TipoMovimientoNombre
  signo: 1 | -1
  nombre: string
  monto: string
  fecha: string
  creado_en: string
}

export interface MovimientoCreateRequest {
  cuenta_id: number
  tipo: TipoMovimientoManual
  nombre: string
  monto: string
  fecha?: string
}

export interface MovimientoFiltros {
  cuenta_id?: number
  tipo?: TipoMovimientoNombre
  fecha_desde?: string
  fecha_hasta?: string
  limit?: number
  offset?: number
}

export interface TraspasoCreateRequest {
  cuenta_origen_id: number
  cuenta_destino_id: number
  monto: string
  nombre?: string
  fecha?: string
}

export interface TraspasoResponse {
  movimiento_salida: MovimientoResponse
  movimiento_entrada: MovimientoResponse
}

export interface ResumenFinancieroResponse {
  patrimonio_neto: string
  total_ingresos: string
  total_gastos: string
  flujo_neto: string
  cantidad_cuentas: number
  fecha_desde: string | null
  fecha_hasta: string | null
}

export interface ResumenFiltros {
  anio?: number
  mes?: number
  fecha_desde?: string
  fecha_hasta?: string
}
