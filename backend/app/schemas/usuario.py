from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator


class UsuarioCreate(BaseModel):
    """Datos requeridos para registrar un nuevo usuario."""

    nombre_usuario: str = Field(min_length=3, max_length=100)
    contrasena: str = Field(min_length=8, max_length=128)

    @field_validator("nombre_usuario")
    @classmethod
    def limpiar_nombre_usuario(cls, value: str) -> str:
        limpio = value.strip()
        if len(limpio) < 3:
            raise ValueError("El nombre de usuario debe tener al menos 3 caracteres.")
        return limpio


class UsuarioLogin(BaseModel):
    """Credenciales para iniciar sesión y obtener un JWT."""

    nombre_usuario: str = Field(min_length=1, max_length=100)
    contrasena: str = Field(min_length=1, max_length=128)

    @field_validator("nombre_usuario")
    @classmethod
    def limpiar_nombre_usuario(cls, value: str) -> str:
        return value.strip()


class UsuarioResponse(BaseModel):
    """Respuesta pública del usuario (nunca expone contrasena_hash)."""

    id: int
    nombre_usuario: str
    creado_en: datetime

    model_config = ConfigDict(from_attributes=True)


class TokenResponse(BaseModel):
    """Respuesta del login con el token de acceso Bearer."""

    access_token: str
    token_type: str = "bearer"
