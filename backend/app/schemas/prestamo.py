from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.movimiento import MovimientoResponse

EstadoPrestamo = Literal["pendiente", "saldado"]


def _validar_y_limpiar_texto(value: str, campo: str) -> str:
    """Recorta espacios laterales y garantiza que el texto no quede vacío."""
    limpio = value.strip()
    if not limpio:
        raise ValueError(f"El {campo} no puede estar vacío.")
    return limpio


class PrestamoCreate(BaseModel):
    """Datos para registrar un préstamo directo (crea movimiento prestamo_otorgado + prestamo)."""

    persona_id: int = Field(gt=0)
    cuenta_id: int = Field(gt=0)
    nombre: str = Field(min_length=1, max_length=255)
    monto: Decimal = Field(gt=Decimal("0"), max_digits=12, decimal_places=2)
    fecha: date = Field(default_factory=date.today)

    @field_validator("nombre")
    @classmethod
    def limpiar_nombre(cls, value: str) -> str:
        return _validar_y_limpiar_texto(value, "nombre del préstamo")


class PrestamoDesdeMovimientoCreate(BaseModel):
    """Datos para convertir un movimiento existente de tipo gasto en préstamo."""

    persona_id: int = Field(gt=0)


class PrestamoResponse(BaseModel):
    """Vista resumida de un préstamo activo con montos y estado calculados."""

    id: int
    persona_id: int
    persona_nombre: str
    movimiento_id: int
    cuenta_id: int
    cuenta_nombre: str
    nombre: str
    monto_original: Decimal
    monto_abonado: Decimal
    monto_pendiente: Decimal
    estado: EstadoPrestamo
    fecha: date
    creado_en: datetime

    model_config = ConfigDict(from_attributes=True)


class AbonoPrestamoResponse(BaseModel):
    """Detalle de un abono aplicado a un préstamo."""

    id: int
    movimiento_id: int
    cuenta_destino_id: int
    cuenta_destino_nombre: str
    nombre: str
    monto: Decimal
    fecha: date
    creado_en: datetime


class PrestamoDetalleResponse(PrestamoResponse):
    """Vista detallada de un préstamo incluyendo su historial de abonos activos."""

    abonos: list[AbonoPrestamoResponse] = Field(default_factory=list)


class CobroPrestamoCreate(BaseModel):
    """Datos para cobrar parcial o totalmente uno o varios préstamos de una persona."""

    persona_id: int = Field(gt=0)
    prestamo_ids: list[int] = Field(min_length=1)
    cuenta_destino_id: int = Field(gt=0)
    monto: Decimal = Field(gt=Decimal("0"), max_digits=12, decimal_places=2)
    fecha: date = Field(default_factory=date.today)
    nombre: str | None = Field(default=None, max_length=255)

    @field_validator("prestamo_ids")
    @classmethod
    def validar_prestamo_ids(cls, value: list[int]) -> list[int]:
        if any(pid <= 0 for pid in value):
            raise ValueError("Todos los IDs de préstamo deben ser mayores a 0.")
        if len(set(value)) != len(value):
            raise ValueError("La lista de préstamos no debe contener IDs duplicados.")
        return value

    @field_validator("nombre")
    @classmethod
    def limpiar_nombre_opcional(cls, value: str | None) -> str | None:
        if value is None:
            return None
        limpio = value.strip()
        return limpio or None


class AbonoAplicadoResponse(BaseModel):
    """Resultado de cuánto se aplicó a cada préstamo durante un cobro."""

    prestamo_id: int
    monto_aplicado: Decimal
    monto_pendiente_restante: Decimal
    estado: EstadoPrestamo


class CobroPrestamoResponse(BaseModel):
    """Respuesta de un cobro (incluye pago_prestamo, posible ingreso excedente y desglose)."""

    movimiento_pago: MovimientoResponse
    movimiento_excedente: MovimientoResponse | None = None
    monto_aplicado: Decimal
    monto_excedente: Decimal
    abonos: list[AbonoAplicadoResponse]
