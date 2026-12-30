import type {
  PersonaCreateRequest,
  PersonaResponse,
  PersonaUpdateRequest,
} from '../types/api'
import { apiRequest } from './client'

export function listarPersonas(): Promise<PersonaResponse[]> {
  return apiRequest<PersonaResponse[]>('/personas')
}

export function obtenerPersona(personaId: number): Promise<PersonaResponse> {
  return apiRequest<PersonaResponse>(`/personas/${personaId}`)
}

export function crearPersona(
  datos: PersonaCreateRequest,
): Promise<PersonaResponse> {
  return apiRequest<PersonaResponse>('/personas', {
    method: 'POST',
    body: datos,
  })
}

export function actualizarPersona(
  personaId: number,
  datos: PersonaUpdateRequest,
): Promise<PersonaResponse> {
  return apiRequest<PersonaResponse>(`/personas/${personaId}`, {
    method: 'PATCH',
    body: datos,
  })
}

export function eliminarPersona(personaId: number): Promise<void> {
  return apiRequest<void>(`/personas/${personaId}`, {
    method: 'DELETE',
  })
}
