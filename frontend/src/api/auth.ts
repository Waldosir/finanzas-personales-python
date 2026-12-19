import type {
  CredencialesRequest,
  TokenResponse,
  UsuarioResponse,
} from '../types/api'
import { apiRequest } from './client'

export function registrarUsuario(
  datos: CredencialesRequest,
): Promise<UsuarioResponse> {
  return apiRequest<UsuarioResponse>('/auth/register', {
    method: 'POST',
    body: datos,
    auth: false,
  })
}

export function iniciarSesion(
  datos: CredencialesRequest,
): Promise<TokenResponse> {
  return apiRequest<TokenResponse>('/auth/login', {
    method: 'POST',
    body: datos,
    auth: false,
  })
}

export function obtenerPerfil(): Promise<UsuarioResponse> {
  return apiRequest<UsuarioResponse>('/usuarios/me')
}

export function eliminarMiUsuario(): Promise<void> {
  return apiRequest<void>('/usuarios/me', {
    method: 'DELETE',
  })
}
