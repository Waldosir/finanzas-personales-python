from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.security import hash_password, verify_password
from app.models import Usuario
from app.schemas.usuario import UsuarioCreate, UsuarioLogin


def registrar_usuario(db: Session, datos: UsuarioCreate) -> Usuario:
    """Crea un nuevo usuario con su contraseña hasheada, validando unicidad."""
    existente = db.scalar(
        select(Usuario).where(Usuario.nombre_usuario == datos.nombre_usuario)
    )
    if existente is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="El nombre de usuario ya está registrado.",
        )

    nuevo_usuario = Usuario(
        nombre_usuario=datos.nombre_usuario,
        contrasena_hash=hash_password(datos.contrasena),
    )
    db.add(nuevo_usuario)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="El nombre de usuario ya está registrado.",
        ) from exc

    db.refresh(nuevo_usuario)
    return nuevo_usuario


def autenticar_usuario(db: Session, datos: UsuarioLogin) -> Usuario:
    """Valida credenciales contra un usuario activo (esta_eliminado = FALSE)."""
    usuario = db.scalar(
        select(Usuario).where(
            Usuario.nombre_usuario == datos.nombre_usuario,
            Usuario.esta_eliminado.is_(False),
        )
    )
    if usuario is None or not verify_password(datos.contrasena, usuario.contrasena_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Credenciales inválidas.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return usuario


def eliminar_usuario_logico(db: Session, usuario: Usuario) -> None:
    """
    Marca el usuario como eliminado lógicamente (esta_eliminado = TRUE).
    En PostgreSQL dispara trg_soft_delete_usuario para cascada sobre cuentas y movimientos.
    """
    usuario.esta_eliminado = True
    db.commit()
