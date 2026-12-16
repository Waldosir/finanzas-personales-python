import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { eliminarMiUsuario, iniciarSesion, obtenerPerfil } from '../api/auth'
import {
  UNAUTHORIZED_EVENT,
  clearStoredToken,
  getStoredToken,
  setStoredToken,
} from '../api/client'
import type { CredencialesRequest, UsuarioResponse } from '../types/api'
import { AuthContext } from './auth-context'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<UsuarioResponse | null>(null)
  const [isLoading, setIsLoading] = useState<boolean>(() => Boolean(getStoredToken()))

  useEffect(() => {
    const token = getStoredToken()
    if (!token) {
      return
    }

    let cancelado = false
    obtenerPerfil()
      .then((perfil) => {
        if (!cancelado) {
          setUsuario(perfil)
        }
      })
      .catch(() => {
        clearStoredToken()
        if (!cancelado) {
          setUsuario(null)
        }
      })
      .finally(() => {
        if (!cancelado) {
          setIsLoading(false)
        }
      })

    return () => {
      cancelado = true
    }
  }, [])

  useEffect(() => {
    const handleUnauthorized = () => {
      clearStoredToken()
      setUsuario(null)
    }

    window.addEventListener(UNAUTHORIZED_EVENT, handleUnauthorized)
    return () => {
      window.removeEventListener(UNAUTHORIZED_EVENT, handleUnauthorized)
    }
  }, [])

  const login = useCallback(async (credenciales: CredencialesRequest) => {
    const tokenResp = await iniciarSesion(credenciales)
    setStoredToken(tokenResp.access_token)
    try {
      const perfil = await obtenerPerfil()
      setUsuario(perfil)
    } catch (error) {
      clearStoredToken()
      setUsuario(null)
      throw error
    }
  }, [])

  const logout = useCallback(() => {
    clearStoredToken()
    setUsuario(null)
  }, [])

  const deleteAccount = useCallback(async () => {
    await eliminarMiUsuario()
    clearStoredToken()
    setUsuario(null)
  }, [])

  return (
    <AuthContext.Provider
      value={{
        usuario,
        isAuthenticated: usuario !== null,
        isLoading,
        login,
        logout,
        deleteAccount,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
