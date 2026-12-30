export type TipoMovimientoNombre =
  | 'ingreso'
  | 'gasto'
  | 'entrada_cuenta'
  | 'salida_cuenta'
  | 'prestamo_otorgado'
  | 'pago_prestamo'

export type TipoMovimientoManual = 'ingreso' | 'gasto'

export type EstadoPrestamo = 'pendiente' | 'saldado'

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
  prestamo_id?: number | null
  persona_nombre?: string | null
  prestamo_estado?: EstadoPrestamo | null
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
  total_prestamos_periodo: string
  total_prestamos_pendiente: string
  cantidad_prestamos_pendientes: number
  fecha_desde: string | null
  fecha_hasta: string | null
}

export interface ResumenFiltros {
  anio?: number
  mes?: number
  fecha_desde?: string
  fecha_hasta?: string
}

export interface PersonaResponse {
  id: number
  nombre: string
  creado_en: string
  saldo_pendiente: string
  cantidad_prestamos_pendientes: number
}

export interface PersonaCreateRequest {
  nombre: string
}

export interface PersonaUpdateRequest {
  nombre: string
}

export interface PrestamoResponse {
  id: number
  persona_id: number
  persona_nombre: string
  movimiento_id: number
  cuenta_id: number
  cuenta_nombre: string
  nombre: string
  monto_original: string
  monto_abonado: string
  monto_pendiente: string
  estado: EstadoPrestamo
  fecha: string
  creado_en: string
}

export interface AbonoPrestamoResponse {
  id: number
  movimiento_id: number
  cuenta_destino_id: number
  cuenta_destino_nombre: string
  nombre: string
  monto: string
  fecha: string
  creado_en: string
}

export interface PrestamoDetalleResponse extends PrestamoResponse {
  abonos: AbonoPrestamoResponse[]
}

export interface PrestamoCreateRequest {
  persona_id: number
  cuenta_id: number
  nombre: string
  monto: string
  fecha?: string
}

export interface PrestamoDesdeMovimientoRequest {
  persona_id: number
}

export interface PrestamoFiltros {
  persona_id?: number
  estado?: EstadoPrestamo
  cuenta_id?: number
}

export interface CobroPrestamoRequest {
  persona_id: number
  prestamo_ids: number[]
  cuenta_destino_id: number
  monto: string
  fecha?: string
  nombre?: string
}

export interface AbonoAplicadoResponse {
  prestamo_id: number
  monto_aplicado: string
  monto_pendiente_restante: string
  estado: EstadoPrestamo
}

export interface CobroPrestamoResponse {
  movimiento_pago: MovimientoResponse
  movimiento_excedente: MovimientoResponse | null
  monto_aplicado: string
  monto_excedente: string
  abonos: AbonoAplicadoResponse[]
}
