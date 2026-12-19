import { createContext } from 'react'
import type { CredencialesRequest, UsuarioResponse } from '../types/api'

export interface AuthContextValue {
  usuario: UsuarioResponse | null
  isAuthenticated: boolean
  isLoading: boolean
  login: (credenciales: CredencialesRequest) => Promise<void>
  logout: () => void
  deleteAccount: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined)
