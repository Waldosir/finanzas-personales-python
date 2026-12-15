from datetime import date

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user
from app.models import Usuario
from app.schemas.movimiento import (
    MovimientoCreate,
    MovimientoResponse,
    TipoMovimientoFiltro,
    TraspasoCreate,
    TraspasoResponse,
)
from app.services import movimiento_service

router = APIRouter(prefix="/movimientos", tags=["Movimientos"])


@router.post(
    "",
    response_model=MovimientoResponse,
    status_code=status.HTTP_201_CREATED,
)
def crear_movimiento(
    datos: MovimientoCreate,
    usuario_actual: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MovimientoResponse:
    """Registra un ingreso o gasto sobre una cuenta propia activa."""
    return movimiento_service.crear_movimiento(db, usuario_actual.id, datos)


@router.post(
    "/traspaso",
    response_model=TraspasoResponse,
    status_code=status.HTTP_201_CREATED,
)
def crear_traspaso(
    datos: TraspasoCreate,
    usuario_actual: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TraspasoResponse:
    """Realiza un traspaso atómico entre dos cuentas activas del usuario autenticado."""
    return movimiento_service.crear_traspaso(db, usuario_actual.id, datos)


@router.get(
    "",
    response_model=list[MovimientoResponse],
    status_code=status.HTTP_200_OK,
)
def listar_movimientos(
    cuenta_id: int | None = None,
    tipo: TipoMovimientoFiltro | None = None,
    fecha_desde: date | None = None,
    fecha_hasta: date | None = None,
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    usuario_actual: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[MovimientoResponse]:
    """Lista y filtra los movimientos activos de las cuentas del usuario autenticado."""
    return movimiento_service.listar_movimientos(
        db=db,
        usuario_id=usuario_actual.id,
        cuenta_id=cuenta_id,
        tipo=tipo,
        fecha_desde=fecha_desde,
        fecha_hasta=fecha_hasta,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/{movimiento_id}",
    response_model=MovimientoResponse,
    status_code=status.HTTP_200_OK,
)
def obtener_movimiento(
    movimiento_id: int,
    usuario_actual: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MovimientoResponse:
    """Obtiene el detalle de un movimiento activo perteneciente al usuario."""
    return movimiento_service.obtener_movimiento(db, usuario_actual.id, movimiento_id)


@router.delete(
    "/{movimiento_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def eliminar_movimiento(
    movimiento_id: int,
    usuario_actual: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    """Elimina lógicamente un movimiento propio."""
    movimiento_service.eliminar_movimiento_logico(db, usuario_actual.id, movimiento_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
