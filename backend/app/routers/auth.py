from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import create_access_token
from app.schemas.usuario import (
    TokenResponse,
    UsuarioCreate,
    UsuarioLogin,
    UsuarioResponse,
)
from app.services import auth_service

router = APIRouter(prefix="/auth", tags=["Autenticación"])


@router.post(
    "/register",
    response_model=UsuarioResponse,
    status_code=status.HTTP_201_CREATED,
)
def register(
    datos: UsuarioCreate,
    db: Session = Depends(get_db),
) -> UsuarioResponse:
    """Registra una cuenta de usuario nueva en el sistema."""
    usuario = auth_service.registrar_usuario(db, datos)
    return UsuarioResponse.model_validate(usuario)


@router.post(
    "/login",
    response_model=TokenResponse,
    status_code=status.HTTP_200_OK,
)
def login(
    datos: UsuarioLogin,
    db: Session = Depends(get_db),
) -> TokenResponse:
    """Valida credenciales y entrega un token JWT Bearer."""
    usuario = auth_service.autenticar_usuario(db, datos)
    token = create_access_token(subject=usuario.id)
    return TokenResponse(access_token=token)
