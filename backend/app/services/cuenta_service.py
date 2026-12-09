from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from app.models import Cuenta, Movimiento, TipoMovimiento
from app.schemas.cuenta import CuentaCreate, CuentaResponse, CuentaUpdate

DOS_DECIMALES = Decimal("0.01")


def _formatear_saldo(valor: Decimal | int | None) -> Decimal:
    """Normaliza el saldo calculado a exactamente 2 decimales (NUMERIC(12, 2))."""
    return Decimal(valor or 0).quantize(DOS_DECIMALES)


def _validar_nombre_unico_activo(
    db: Session,
    usuario_id: int,
    nombre: str,
    excluir_cuenta_id: int | None = None,
) -> None:
    """Impide que un mismo usuario tenga dos cuentas activas con el mismo nombre."""
    consulta = select(Cuenta.id).where(
        Cuenta.usuario_id == usuario_id,
        Cuenta.esta_eliminado.is_(False),
        func.lower(func.trim(Cuenta.nombre)) == nombre.lower(),
    )
    if excluir_cuenta_id is not None:
        consulta = consulta.where(Cuenta.id != excluir_cuenta_id)

    if db.scalar(consulta) is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Ya existe una cuenta activa con ese nombre.",
        )


def calcular_saldo_cuenta(db: Session, cuenta_id: int) -> Decimal:
    """Calcula SUM(movimiento.monto * tipo_movimiento.signo) de los movimientos activos."""
    saldo = db.scalar(
        select(
            func.coalesce(func.sum(Movimiento.monto * TipoMovimiento.signo), 0)
        )
        .select_from(Movimiento)
        .join(TipoMovimiento, Movimiento.tipo_movimiento_id == TipoMovimiento.id)
        .where(
            Movimiento.cuenta_id == cuenta_id,
            Movimiento.esta_eliminado.is_(False),
        )
    )
    return _formatear_saldo(saldo)


def obtener_cuenta_activa_propia(
    db: Session,
    usuario_id: int,
    cuenta_id: int,
) -> Cuenta:
    """Obtiene una cuenta activa perteneciente al usuario o lanza 404 Not Found."""
    cuenta = db.scalar(
        select(Cuenta).where(
            Cuenta.id == cuenta_id,
            Cuenta.usuario_id == usuario_id,
            Cuenta.esta_eliminado.is_(False),
        )
    )
    if cuenta is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Cuenta no encontrada.",
        )
    return cuenta


def crear_cuenta(
    db: Session,
    usuario_id: int,
    datos: CuentaCreate,
) -> CuentaResponse:
    """Crea una cuenta nueva asociada al usuario validando nombre único activo."""
    _validar_nombre_unico_activo(db, usuario_id, datos.nombre)

    nueva_cuenta = Cuenta(
        usuario_id=usuario_id,
        nombre=datos.nombre,
    )
    db.add(nueva_cuenta)
    db.commit()
    db.refresh(nueva_cuenta)

    return CuentaResponse(
        id=nueva_cuenta.id,
        nombre=nueva_cuenta.nombre,
        creado_en=nueva_cuenta.creado_en,
        saldo_actual=_formatear_saldo(0),
    )


def listar_cuentas_con_saldo(
    db: Session,
    usuario_id: int,
) -> list[CuentaResponse]:
    """Lista las cuentas activas del usuario con su saldo calculado en una sola consulta."""
    saldos_subq = (
        select(
            Movimiento.cuenta_id.label("cuenta_id"),
            func.coalesce(func.sum(Movimiento.monto * TipoMovimiento.signo), 0).label(
                "saldo"
            ),
        )
        .join(TipoMovimiento, Movimiento.tipo_movimiento_id == TipoMovimiento.id)
        .where(Movimiento.esta_eliminado.is_(False))
        .group_by(Movimiento.cuenta_id)
        .subquery()
    )

    filas = db.execute(
        select(
            Cuenta,
            func.coalesce(saldos_subq.c.saldo, 0).label("saldo_actual"),
        )
        .outerjoin(saldos_subq, Cuenta.id == saldos_subq.c.cuenta_id)
        .where(
            Cuenta.usuario_id == usuario_id,
            Cuenta.esta_eliminado.is_(False),
        )
        .order_by(Cuenta.id.asc())
    ).all()

    return [
        CuentaResponse(
            id=cuenta.id,
            nombre=cuenta.nombre,
            creado_en=cuenta.creado_en,
            saldo_actual=_formatear_saldo(saldo),
        )
        for cuenta, saldo in filas
    ]


def obtener_cuenta_con_saldo(
    db: Session,
    usuario_id: int,
    cuenta_id: int,
) -> CuentaResponse:
    """Obtiene el detalle de una cuenta activa del usuario junto con su saldo actual."""
    cuenta = obtener_cuenta_activa_propia(db, usuario_id, cuenta_id)
    saldo = calcular_saldo_cuenta(db, cuenta.id)
    return CuentaResponse(
        id=cuenta.id,
        nombre=cuenta.nombre,
        creado_en=cuenta.creado_en,
        saldo_actual=saldo,
    )


def actualizar_cuenta(
    db: Session,
    usuario_id: int,
    cuenta_id: int,
    datos: CuentaUpdate,
) -> CuentaResponse:
    """Renombra una cuenta activa propia validando que no choque con otra activa."""
    cuenta = obtener_cuenta_activa_propia(db, usuario_id, cuenta_id)
    _validar_nombre_unico_activo(
        db,
        usuario_id,
        datos.nombre,
        excluir_cuenta_id=cuenta.id,
    )

    cuenta.nombre = datos.nombre
    db.commit()
    db.refresh(cuenta)

    saldo = calcular_saldo_cuenta(db, cuenta.id)
    return CuentaResponse(
        id=cuenta.id,
        nombre=cuenta.nombre,
        creado_en=cuenta.creado_en,
        saldo_actual=saldo,
    )


def eliminar_cuenta_logica(
    db: Session,
    usuario_id: int,
    cuenta_id: int,
) -> None:
    """
    Marca la cuenta como eliminada lógicamente (esta_eliminado = TRUE).
    En PostgreSQL, el trigger trg_soft_delete_cuenta exige saldo actual == 0
    y marca en cascada los movimientos asociados.
    """
    cuenta = obtener_cuenta_activa_propia(db, usuario_id, cuenta_id)
    cuenta.esta_eliminado = True
    try:
        db.commit()
    except DBAPIError as exc:
        db.rollback()
        mensaje = str(exc.orig) if exc.orig is not None else str(exc)
        if "No se puede eliminar la cuenta" in mensaje:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="No se puede eliminar la cuenta porque su saldo actual no es 0.",
            ) from exc
        raise
