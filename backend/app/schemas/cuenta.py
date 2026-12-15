from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, field_validator


def _validar_y_limpiar_nombre_cuenta(value: str) -> str:
    """Recorta espacios laterales y garantiza que el nombre no quede vacío."""
    limpio = value.strip()
    if not limpio:
        raise ValueError("El nombre de la cuenta no puede estar vacío.")
    return limpio


class CuentaCreate(BaseModel):
    """Datos requeridos para crear una nueva cuenta."""

    nombre: str = Field(min_length=1, max_length=100)

    @field_validator("nombre")
    @classmethod
    def limpiar_nombre(cls, value: str) -> str:
        return _validar_y_limpiar_nombre_cuenta(value)


class CuentaUpdate(BaseModel):
    """Datos para renombrar una cuenta existente."""

    nombre: str = Field(min_length=1, max_length=100)

    @field_validator("nombre")
    @classmethod
    def limpiar_nombre(cls, value: str) -> str:
        return _validar_y_limpiar_nombre_cuenta(value)


class CuentaResponse(BaseModel):
    """Respuesta pública de una cuenta con su saldo actual calculado."""

    id: int
    nombre: str
    creado_en: datetime
    saldo_actual: Decimal = Decimal("0.00")

    model_config = ConfigDict(from_attributes=True)
