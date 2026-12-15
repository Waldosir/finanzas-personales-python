from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user
from app.models import Usuario
from app.schemas.cuenta import CuentaCreate, CuentaResponse, CuentaUpdate
from app.services import cuenta_service

router = APIRouter(prefix="/cuentas", tags=["Cuentas"])


@router.post(
    "",
    response_model=CuentaResponse,
    status_code=status.HTTP_201_CREATED,
)
def crear_cuenta(
    datos: CuentaCreate,
    usuario_actual: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CuentaResponse:
    """Crea una nueva cuenta financiera para el usuario autenticado."""
    return cuenta_service.crear_cuenta(db, usuario_actual.id, datos)


@router.get(
    "",
    response_model=list[CuentaResponse],
    status_code=status.HTTP_200_OK,
)
def listar_cuentas(
    usuario_actual: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[CuentaResponse]:
    """Lista las cuentas activas del usuario autenticado con su saldo actual."""
    return cuenta_service.listar_cuentas_con_saldo(db, usuario_actual.id)


@router.get(
    "/{cuenta_id}",
    response_model=CuentaResponse,
    status_code=status.HTTP_200_OK,
)
def obtener_cuenta(
    cuenta_id: int,
    usuario_actual: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CuentaResponse:
    """Obtiene el detalle y saldo actual de una cuenta propia."""
    return cuenta_service.obtener_cuenta_con_saldo(db, usuario_actual.id, cuenta_id)


@router.patch(
    "/{cuenta_id}",
    response_model=CuentaResponse,
    status_code=status.HTTP_200_OK,
)
def actualizar_cuenta(
    cuenta_id: int,
    datos: CuentaUpdate,
    usuario_actual: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CuentaResponse:
    """Renombra una cuenta activa propia."""
    return cuenta_service.actualizar_cuenta(db, usuario_actual.id, cuenta_id, datos)


@router.delete(
    "/{cuenta_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def eliminar_cuenta(
    cuenta_id: int,
    usuario_actual: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    """Elimina lógicamente una cuenta propia si su saldo actual es 0."""
    cuenta_service.eliminar_cuenta_logica(db, usuario_actual.id, cuenta_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
