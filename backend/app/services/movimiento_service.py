from datetime import date
from decimal import Decimal
from typing import Literal

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from app.models import (
    AbonoPrestamo,
    Cuenta,
    Movimiento,
    Persona,
    Prestamo,
    TipoMovimiento,
    TipoMovimientoNombre,
)
from app.schemas.movimiento import (
    MovimientoCreate,
    MovimientoResponse,
    TraspasoCreate,
    TraspasoResponse,
)
from app.services.cuenta_service import obtener_cuenta_activa_propia

DOS_DECIMALES = Decimal("0.01")


def _formatear_monto(valor: Decimal) -> Decimal:
    """Normaliza el monto a exactamente 2 decimales (NUMERIC(12, 2))."""
    return Decimal(valor).quantize(DOS_DECIMALES)


def _construir_respuesta(
    movimiento: Movimiento,
    tipo_movimiento: TipoMovimiento,
    prestamo_id: int | None = None,
    persona_nombre: str | None = None,
    prestamo_estado: Literal["pendiente", "saldado"] | None = None,
) -> MovimientoResponse:
    """Construye la respuesta pública combinando el movimiento, su tipo y metadatos de préstamo."""
    return MovimientoResponse(
        id=movimiento.id,
        cuenta_id=movimiento.cuenta_id,
        tipo_movimiento_id=movimiento.tipo_movimiento_id,
        tipo=tipo_movimiento.nombre,
        signo=tipo_movimiento.signo,
        nombre=movimiento.nombre,
        monto=_formatear_monto(movimiento.monto),
        fecha=movimiento.fecha,
        creado_en=movimiento.creado_en,
        prestamo_id=prestamo_id,
        persona_nombre=persona_nombre,
        prestamo_estado=prestamo_estado,
    )


def _subconsultas_metadatos_prestamo():
    """Devuelve subconsultas para enriquecer movimientos con metadatos de préstamo y cobro."""
    abonos_por_prestamo_subq = (
        select(
            AbonoPrestamo.prestamo_id.label("prestamo_id"),
            func.coalesce(func.sum(AbonoPrestamo.monto), 0).label("monto_abonado"),
        )
        .where(AbonoPrestamo.esta_eliminado.is_(False))
        .group_by(AbonoPrestamo.prestamo_id)
        .subquery()
    )

    prestamo_meta_subq = (
        select(
            Prestamo.movimiento_id.label("movimiento_id"),
            Prestamo.id.label("prestamo_id"),
            Persona.nombre.label("persona_nombre"),
            func.coalesce(abonos_por_prestamo_subq.c.monto_abonado, 0).label(
                "monto_abonado"
            ),
        )
        .join(Persona, Prestamo.persona_id == Persona.id)
        .outerjoin(
            abonos_por_prestamo_subq,
            Prestamo.id == abonos_por_prestamo_subq.c.prestamo_id,
        )
        .where(
            Prestamo.esta_eliminado.is_(False),
            Persona.esta_eliminado.is_(False),
        )
        .subquery()
    )

    pago_persona_subq = (
        select(
            AbonoPrestamo.movimiento_id.label("movimiento_id"),
            func.min(Persona.nombre).label("persona_nombre"),
        )
        .join(Prestamo, AbonoPrestamo.prestamo_id == Prestamo.id)
        .join(Persona, Prestamo.persona_id == Persona.id)
        .where(
            AbonoPrestamo.esta_eliminado.is_(False),
            Prestamo.esta_eliminado.is_(False),
            Persona.esta_eliminado.is_(False),
        )
        .group_by(AbonoPrestamo.movimiento_id)
        .subquery()
    )

    return prestamo_meta_subq, pago_persona_subq


def _calcular_estado_prestamo_desde_fila(
    movimiento: Movimiento,
    prestamo_id: int | None,
    monto_abonado: Decimal | int | None,
) -> Literal["pendiente", "saldado"] | None:
    if prestamo_id is None:
        return None
    pendiente = _formatear_monto(movimiento.monto) - _formatear_monto(
        Decimal(monto_abonado or 0)
    )
    return "pendiente" if pendiente > Decimal("0.00") else "saldado"


def obtener_tipo_movimiento_por_nombre(
    db: Session,
    nombre: TipoMovimientoNombre | str,
) -> TipoMovimiento:
    """Obtiene un tipo de movimiento activo del catálogo por su nombre."""
    tipo_mov = db.scalar(
        select(TipoMovimiento).where(
            TipoMovimiento.nombre == nombre,
            TipoMovimiento.esta_eliminado.is_(False),
        )
    )
    if tipo_mov is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Tipo de movimiento '{nombre}' no disponible.",
        )
    return tipo_mov


def obtener_movimiento_activo_propio(
    db: Session,
    usuario_id: int,
    movimiento_id: int,
) -> tuple[Movimiento, TipoMovimiento]:
    """Obtiene un movimiento activo perteneciente a una cuenta activa del usuario o lanza 404."""
    fila = db.execute(
        select(Movimiento, TipoMovimiento)
        .join(Cuenta, Movimiento.cuenta_id == Cuenta.id)
        .join(TipoMovimiento, Movimiento.tipo_movimiento_id == TipoMovimiento.id)
        .where(
            Movimiento.id == movimiento_id,
            Movimiento.esta_eliminado.is_(False),
            Cuenta.usuario_id == usuario_id,
            Cuenta.esta_eliminado.is_(False),
        )
    ).first()
    if fila is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Movimiento no encontrado.",
        )
    return fila[0], fila[1]


def crear_movimiento(
    db: Session,
    usuario_id: int,
    datos: MovimientoCreate,
) -> MovimientoResponse:
    """Registra un ingreso o gasto sobre una cuenta activa propia."""
    cuenta = obtener_cuenta_activa_propia(db, usuario_id, datos.cuenta_id)
    tipo_mov = obtener_tipo_movimiento_por_nombre(db, datos.tipo)

    nuevo_movimiento = Movimiento(
        cuenta_id=cuenta.id,
        tipo_movimiento_id=tipo_mov.id,
        nombre=datos.nombre,
        monto=_formatear_monto(datos.monto),
        fecha=datos.fecha,
    )
    db.add(nuevo_movimiento)
    db.commit()
    db.refresh(nuevo_movimiento)

    return _construir_respuesta(nuevo_movimiento, tipo_mov)


def listar_movimientos(
    db: Session,
    usuario_id: int,
    cuenta_id: int | None = None,
    tipo: TipoMovimientoNombre | None = None,
    fecha_desde: date | None = None,
    fecha_hasta: date | None = None,
    limit: int = 50,
    offset: int = 0,
) -> list[MovimientoResponse]:
    """Lista y filtra los movimientos activos pertenecientes a cuentas activas del usuario."""
    prestamo_meta_subq, pago_persona_subq = _subconsultas_metadatos_prestamo()

    consulta = (
        select(
            Movimiento,
            TipoMovimiento,
            prestamo_meta_subq.c.prestamo_id,
            func.coalesce(
                prestamo_meta_subq.c.persona_nombre,
                pago_persona_subq.c.persona_nombre,
            ).label("persona_nombre"),
            prestamo_meta_subq.c.monto_abonado,
        )
        .join(Cuenta, Movimiento.cuenta_id == Cuenta.id)
        .join(TipoMovimiento, Movimiento.tipo_movimiento_id == TipoMovimiento.id)
        .outerjoin(
            prestamo_meta_subq, Movimiento.id == prestamo_meta_subq.c.movimiento_id
        )
        .outerjoin(pago_persona_subq, Movimiento.id == pago_persona_subq.c.movimiento_id)
        .where(
            Cuenta.usuario_id == usuario_id,
            Cuenta.esta_eliminado.is_(False),
            Movimiento.esta_eliminado.is_(False),
        )
    )

    if cuenta_id is not None:
        consulta = consulta.where(Movimiento.cuenta_id == cuenta_id)
    if tipo is not None:
        consulta = consulta.where(TipoMovimiento.nombre == tipo)
    if fecha_desde is not None:
        consulta = consulta.where(Movimiento.fecha >= fecha_desde)
    if fecha_hasta is not None:
        consulta = consulta.where(Movimiento.fecha <= fecha_hasta)

    filas = db.execute(
        consulta.order_by(Movimiento.fecha.desc(), Movimiento.id.desc())
        .limit(limit)
        .offset(offset)
    ).all()

    return [
        _construir_respuesta(
            mov,
            tipo_mov,
            prestamo_id=prestamo_id,
            persona_nombre=persona_nombre,
            prestamo_estado=_calcular_estado_prestamo_desde_fila(
                mov, prestamo_id, monto_abonado
            ),
        )
        for mov, tipo_mov, prestamo_id, persona_nombre, monto_abonado in filas
    ]


def obtener_movimiento(
    db: Session,
    usuario_id: int,
    movimiento_id: int,
) -> MovimientoResponse:
    """Obtiene el detalle de un movimiento activo propio."""
    prestamo_meta_subq, pago_persona_subq = _subconsultas_metadatos_prestamo()
    fila = db.execute(
        select(
            Movimiento,
            TipoMovimiento,
            prestamo_meta_subq.c.prestamo_id,
            func.coalesce(
                prestamo_meta_subq.c.persona_nombre,
                pago_persona_subq.c.persona_nombre,
            ).label("persona_nombre"),
            prestamo_meta_subq.c.monto_abonado,
        )
        .join(Cuenta, Movimiento.cuenta_id == Cuenta.id)
        .join(TipoMovimiento, Movimiento.tipo_movimiento_id == TipoMovimiento.id)
        .outerjoin(
            prestamo_meta_subq, Movimiento.id == prestamo_meta_subq.c.movimiento_id
        )
        .outerjoin(pago_persona_subq, Movimiento.id == pago_persona_subq.c.movimiento_id)
        .where(
            Movimiento.id == movimiento_id,
            Movimiento.esta_eliminado.is_(False),
            Cuenta.usuario_id == usuario_id,
            Cuenta.esta_eliminado.is_(False),
        )
    ).first()
    if fila is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Movimiento no encontrado.",
        )

    movimiento, tipo_mov, prestamo_id, persona_nombre, monto_abonado = fila
    return _construir_respuesta(
        movimiento,
        tipo_mov,
        prestamo_id=prestamo_id,
        persona_nombre=persona_nombre,
        prestamo_estado=_calcular_estado_prestamo_desde_fila(
            movimiento, prestamo_id, monto_abonado
        ),
    )


def eliminar_movimiento_logico(
    db: Session,
    usuario_id: int,
    movimiento_id: int,
) -> None:
    """
    Marca un movimiento propio como eliminado lógicamente (esta_eliminado = TRUE).
    Si el movimiento es un préstamo con abonos activos, el trigger en PostgreSQL
    bloquea la operación y aquí se traduce a 409 Conflict.
    """
    movimiento, _ = obtener_movimiento_activo_propio(db, usuario_id, movimiento_id)
    movimiento.esta_eliminado = True
    try:
        db.commit()
    except DBAPIError as exc:
        db.rollback()
        mensaje = str(exc.orig) if exc.orig is not None else str(exc)
        if "No se puede eliminar el movimiento de préstamo" in mensaje:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="No se puede eliminar el movimiento del préstamo porque tiene abonos activos. Elimina primero los pagos asociados.",
            ) from exc
        raise


def crear_traspaso(
    db: Session,
    usuario_id: int,
    datos: TraspasoCreate,
) -> TraspasoResponse:
    """
    Realiza un traspaso atómico entre dos cuentas activas del mismo usuario,
    creando en la misma transacción una salida_cuenta (-1) en origen y una
    entrada_cuenta (+1) en destino.
    """
    if datos.cuenta_origen_id == datos.cuenta_destino_id:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="La cuenta origen y la cuenta destino deben ser distintas.",
        )

    cuenta_origen = obtener_cuenta_activa_propia(db, usuario_id, datos.cuenta_origen_id)
    cuenta_destino = obtener_cuenta_activa_propia(
        db, usuario_id, datos.cuenta_destino_id
    )

    tipo_salida = obtener_tipo_movimiento_por_nombre(
        db, TipoMovimientoNombre.SALIDA_CUENTA
    )
    tipo_entrada = obtener_tipo_movimiento_por_nombre(
        db, TipoMovimientoNombre.ENTRADA_CUENTA
    )
    monto = _formatear_monto(datos.monto)

    mov_salida = Movimiento(
        cuenta_id=cuenta_origen.id,
        tipo_movimiento_id=tipo_salida.id,
        nombre=datos.nombre,
        monto=monto,
        fecha=datos.fecha,
    )
    mov_entrada = Movimiento(
        cuenta_id=cuenta_destino.id,
        tipo_movimiento_id=tipo_entrada.id,
        nombre=datos.nombre,
        monto=monto,
        fecha=datos.fecha,
    )

    db.add_all([mov_salida, mov_entrada])
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise

    db.refresh(mov_salida)
    db.refresh(mov_entrada)

    return TraspasoResponse(
        movimiento_salida=_construir_respuesta(mov_salida, tipo_salida),
        movimiento_entrada=_construir_respuesta(mov_entrada, tipo_entrada),
    )
