from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, field_validator


def _validar_y_limpiar_nombre_persona(value: str) -> str:
    """Recorta espacios laterales y garantiza que el nombre no quede vacío."""
    limpio = value.strip()
    if not limpio:
        raise ValueError("El nombre de la persona no puede estar vacío.")
    return limpio


class PersonaCreate(BaseModel):
    """Datos requeridos para registrar una nueva persona en el catálogo."""

    nombre: str = Field(min_length=1, max_length=100)

    @field_validator("nombre")
    @classmethod
    def limpiar_nombre(cls, value: str) -> str:
        return _validar_y_limpiar_nombre_persona(value)


class PersonaUpdate(BaseModel):
    """Datos para renombrar una persona existente."""

    nombre: str = Field(min_length=1, max_length=100)

    @field_validator("nombre")
    @classmethod
    def limpiar_nombre(cls, value: str) -> str:
        return _validar_y_limpiar_nombre_persona(value)


class PersonaResponse(BaseModel):
    """Respuesta pública de una persona con su resumen de préstamos pendientes."""

    id: int
    nombre: str
    creado_en: datetime
    saldo_pendiente: Decimal = Decimal("0.00")
    cantidad_prestamos_pendientes: int = 0

    model_config = ConfigDict(from_attributes=True)
