from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user
from app.models import Usuario
from app.schemas.movimiento import MovimientoResponse
from app.schemas.prestamo import (
    CobroPrestamoCreate,
    CobroPrestamoResponse,
    EstadoPrestamo,
    PrestamoCreate,
    PrestamoDesdeMovimientoCreate,
    PrestamoDetalleResponse,
    PrestamoResponse,
)
from app.services import prestamo_service

router = APIRouter(prefix="/prestamos", tags=["Préstamos"])


@router.post(
    "",
    response_model=PrestamoResponse,
    status_code=status.HTTP_201_CREATED,
)
def crear_prestamo(
    datos: PrestamoCreate,
    usuario_actual: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PrestamoResponse:
    """Registra un préstamo directo (prestamo_otorgado) desde una cuenta propia."""
    return prestamo_service.crear_prestamo_directo(db, usuario_actual.id, datos)


@router.post(
    "/desde-movimiento/{movimiento_id}",
    response_model=PrestamoResponse,
    status_code=status.HTTP_201_CREATED,
)
def convertir_gasto_a_prestamo(
    movimiento_id: int,
    datos: PrestamoDesdeMovimientoCreate,
    usuario_actual: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PrestamoResponse:
    """Convierte un movimiento existente de tipo 'gasto' en préstamo."""
    return prestamo_service.convertir_movimiento_a_prestamo(
        db, usuario_actual.id, movimiento_id, datos
    )


@router.post(
    "/cobrar",
    response_model=CobroPrestamoResponse,
    status_code=status.HTTP_201_CREATED,
)
def cobrar_prestamos(
    datos: CobroPrestamoCreate,
    usuario_actual: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CobroPrestamoResponse:
    """Registra un cobro parcial, total o múltiple en orden FIFO (excedente -> ingreso)."""
    return prestamo_service.cobrar_prestamos(db, usuario_actual.id, datos)


@router.get(
    "",
    response_model=list[PrestamoResponse],
    status_code=status.HTTP_200_OK,
)
def listar_prestamos(
    persona_id: int | None = None,
    estado: EstadoPrestamo | None = None,
    cuenta_id: int | None = None,
    usuario_actual: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[PrestamoResponse]:
    """Lista los préstamos activos del usuario filtrables por persona, estado y cuenta."""
    return prestamo_service.listar_prestamos(
        db=db,
        usuario_id=usuario_actual.id,
        persona_id=persona_id,
        estado=estado,
        cuenta_id=cuenta_id,
    )


@router.get(
    "/{prestamo_id}",
    response_model=PrestamoDetalleResponse,
    status_code=status.HTTP_200_OK,
)
def obtener_prestamo(
    prestamo_id: int,
    usuario_actual: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PrestamoDetalleResponse:
    """Obtiene el detalle de un préstamo propio incluyendo sus abonos activos."""
    return prestamo_service.obtener_prestamo_detalle(
        db, usuario_actual.id, prestamo_id
    )


@router.post(
    "/{prestamo_id}/revertir-a-gasto",
    response_model=MovimientoResponse,
    status_code=status.HTTP_200_OK,
)
def revertir_prestamo_a_gasto(
    prestamo_id: int,
    usuario_actual: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MovimientoResponse:
    """Revierte un préstamo sin abonos de vuelta a movimiento 'gasto'."""
    return prestamo_service.revertir_prestamo_a_gasto(
        db, usuario_actual.id, prestamo_id
    )
