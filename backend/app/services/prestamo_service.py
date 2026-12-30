from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy import func, select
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
from app.schemas.movimiento import MovimientoResponse
from app.schemas.prestamo import (
    AbonoAplicadoResponse,
    AbonoPrestamoResponse,
    CobroPrestamoCreate,
    CobroPrestamoResponse,
    EstadoPrestamo,
    PrestamoCreate,
    PrestamoDesdeMovimientoCreate,
    PrestamoDetalleResponse,
    PrestamoResponse,
)
from app.services.cuenta_service import obtener_cuenta_activa_propia
from app.services.movimiento_service import (
    obtener_movimiento_activo_propio,
    obtener_tipo_movimiento_por_nombre,
)
from app.services.persona_service import obtener_persona_activa_propia

DOS_DECIMALES = Decimal("0.01")


def _formatear_monto(valor: Decimal | int | None) -> Decimal:
    """Normaliza montos a exactamente 2 decimales (NUMERIC(12, 2))."""
    return Decimal(valor or 0).quantize(DOS_DECIMALES)


def _subconsulta_abonos_por_prestamo():
    """Suma los abonos activos por prestamo_id."""
    return (
        select(
            AbonoPrestamo.prestamo_id.label("prestamo_id"),
            func.coalesce(func.sum(AbonoPrestamo.monto), 0).label("monto_abonado"),
        )
        .where(AbonoPrestamo.esta_eliminado.is_(False))
        .group_by(AbonoPrestamo.prestamo_id)
        .subquery()
    )


def _construir_respuesta_prestamo(
    prestamo: Prestamo,
    persona: Persona,
    movimiento: Movimiento,
    cuenta: Cuenta,
    monto_abonado_raw: Decimal | int | None,
) -> PrestamoResponse:
    """Construye la respuesta pública de un préstamo con sus totales calculados."""
    monto_original = _formatear_monto(movimiento.monto)
    monto_abonado = _formatear_monto(monto_abonado_raw)
    monto_pendiente = _formatear_monto(max(monto_original - monto_abonado, Decimal("0")))
    estado: EstadoPrestamo = "pendiente" if monto_pendiente > Decimal("0.00") else "saldado"

    return PrestamoResponse(
        id=prestamo.id,
        persona_id=persona.id,
        persona_nombre=persona.nombre,
        movimiento_id=movimiento.id,
        cuenta_id=cuenta.id,
        cuenta_nombre=cuenta.nombre,
        nombre=movimiento.nombre,
        monto_original=monto_original,
        monto_abonado=monto_abonado,
        monto_pendiente=monto_pendiente,
        estado=estado,
        fecha=movimiento.fecha,
        creado_en=prestamo.creado_en,
    )


def _construir_movimiento_response(
    movimiento: Movimiento,
    tipo_movimiento: TipoMovimiento,
    persona_nombre: str | None = None,
) -> MovimientoResponse:
    """Construye MovimientoResponse tras operaciones de préstamo/cobro."""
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
        persona_nombre=persona_nombre,
    )


def _obtener_fila_prestamo_propio(
    db: Session,
    usuario_id: int,
    prestamo_id: int,
) -> tuple[Prestamo, Persona, Movimiento, Cuenta, Decimal]:
    """Obtiene un préstamo activo perteneciente al usuario (vía JOIN persona) o lanza 404."""
    abonos_subq = _subconsulta_abonos_por_prestamo()
    fila = db.execute(
        select(
            Prestamo,
            Persona,
            Movimiento,
            Cuenta,
            func.coalesce(abonos_subq.c.monto_abonado, 0).label("monto_abonado"),
        )
        .join(Persona, Prestamo.persona_id == Persona.id)
        .join(Movimiento, Prestamo.movimiento_id == Movimiento.id)
        .join(Cuenta, Movimiento.cuenta_id == Cuenta.id)
        .outerjoin(abonos_subq, Prestamo.id == abonos_subq.c.prestamo_id)
        .where(
            Prestamo.id == prestamo_id,
            Prestamo.esta_eliminado.is_(False),
            Persona.usuario_id == usuario_id,
            Persona.esta_eliminado.is_(False),
            Movimiento.esta_eliminado.is_(False),
            Cuenta.esta_eliminado.is_(False),
        )
    ).first()

    if fila is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Préstamo no encontrado.",
        )
    return fila[0], fila[1], fila[2], fila[3], _formatear_monto(fila[4])


def crear_prestamo_directo(
    db: Session,
    usuario_id: int,
    datos: PrestamoCreate,
) -> PrestamoResponse:
    """Crea atómicamente un movimiento 'prestamo_otorgado' (-1) y su registro en 'prestamo'."""
    persona = obtener_persona_activa_propia(db, usuario_id, datos.persona_id)
    cuenta = obtener_cuenta_activa_propia(db, usuario_id, datos.cuenta_id)
    tipo_prestamo = obtener_tipo_movimiento_por_nombre(
        db, TipoMovimientoNombre.PRESTAMO_OTORGADO
    )

    movimiento = Movimiento(
        cuenta_id=cuenta.id,
        tipo_movimiento_id=tipo_prestamo.id,
        nombre=datos.nombre,
        monto=_formatear_monto(datos.monto),
        fecha=datos.fecha,
    )
    db.add(movimiento)
    db.flush()

    prestamo = Prestamo(
        persona_id=persona.id,
        movimiento_id=movimiento.id,
    )
    db.add(prestamo)
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise

    db.refresh(movimiento)
    db.refresh(prestamo)

    return _construir_respuesta_prestamo(prestamo, persona, movimiento, cuenta, 0)


def convertir_movimiento_a_prestamo(
    db: Session,
    usuario_id: int,
    movimiento_id: int,
    datos: PrestamoDesdeMovimientoCreate,
) -> PrestamoResponse:
    """
    Convierte un movimiento activo de tipo 'gasto' a 'prestamo_otorgado' (-1)
    y crea su registro en 'prestamo' sin alterar el saldo real de la cuenta.
    """
    persona = obtener_persona_activa_propia(db, usuario_id, datos.persona_id)
    movimiento, tipo_actual = obtener_movimiento_activo_propio(
        db, usuario_id, movimiento_id
    )

    if tipo_actual.nombre != TipoMovimientoNombre.GASTO:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Solo los movimientos de tipo 'gasto' pueden convertirse en préstamo.",
        )

    prestamo_existente = db.scalar(
        select(Prestamo.id).where(
            Prestamo.movimiento_id == movimiento.id,
            Prestamo.esta_eliminado.is_(False),
        )
    )
    if prestamo_existente is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Este movimiento ya está registrado como préstamo.",
        )

    tipo_prestamo = obtener_tipo_movimiento_por_nombre(
        db, TipoMovimientoNombre.PRESTAMO_OTORGADO
    )
    cuenta = obtener_cuenta_activa_propia(db, usuario_id, movimiento.cuenta_id)

    movimiento.tipo_movimiento_id = tipo_prestamo.id
    prestamo = Prestamo(
        persona_id=persona.id,
        movimiento_id=movimiento.id,
    )
    db.add(prestamo)
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise

    db.refresh(movimiento)
    db.refresh(prestamo)

    return _construir_respuesta_prestamo(prestamo, persona, movimiento, cuenta, 0)


def listar_prestamos(
    db: Session,
    usuario_id: int,
    persona_id: int | None = None,
    estado: EstadoPrestamo | None = None,
    cuenta_id: int | None = None,
) -> list[PrestamoResponse]:
    """Lista los préstamos activos del usuario con filtros opcionales."""
    abonos_subq = _subconsulta_abonos_por_prestamo()
    pendiente_expr = func.greatest(
        Movimiento.monto - func.coalesce(abonos_subq.c.monto_abonado, 0),
        0,
    )

    consulta = (
        select(
            Prestamo,
            Persona,
            Movimiento,
            Cuenta,
            func.coalesce(abonos_subq.c.monto_abonado, 0).label("monto_abonado"),
        )
        .join(Persona, Prestamo.persona_id == Persona.id)
        .join(Movimiento, Prestamo.movimiento_id == Movimiento.id)
        .join(Cuenta, Movimiento.cuenta_id == Cuenta.id)
        .outerjoin(abonos_subq, Prestamo.id == abonos_subq.c.prestamo_id)
        .where(
            Prestamo.esta_eliminado.is_(False),
            Persona.usuario_id == usuario_id,
            Persona.esta_eliminado.is_(False),
            Movimiento.esta_eliminado.is_(False),
            Cuenta.esta_eliminado.is_(False),
        )
    )

    if persona_id is not None:
        consulta = consulta.where(Prestamo.persona_id == persona_id)
    if cuenta_id is not None:
        consulta = consulta.where(Movimiento.cuenta_id == cuenta_id)
    if estado == "pendiente":
        consulta = consulta.where(pendiente_expr > 0)
    elif estado == "saldado":
        consulta = consulta.where(pendiente_expr <= 0)

    filas = db.execute(
        consulta.order_by(Movimiento.fecha.desc(), Prestamo.id.desc())
    ).all()

    return [
        _construir_respuesta_prestamo(prestamo, persona, movimiento, cuenta, abonado)
        for prestamo, persona, movimiento, cuenta, abonado in filas
    ]


def obtener_prestamo_detalle(
    db: Session,
    usuario_id: int,
    prestamo_id: int,
) -> PrestamoDetalleResponse:
    """Obtiene el detalle de un préstamo propio junto con sus abonos activos."""
    prestamo, persona, movimiento, cuenta, monto_abonado = _obtener_fila_prestamo_propio(
        db, usuario_id, prestamo_id
    )
    base = _construir_respuesta_prestamo(
        prestamo, persona, movimiento, cuenta, monto_abonado
    )

    filas_abonos = db.execute(
        select(AbonoPrestamo, Movimiento, Cuenta)
        .join(Movimiento, AbonoPrestamo.movimiento_id == Movimiento.id)
        .join(Cuenta, Movimiento.cuenta_id == Cuenta.id)
        .where(
            AbonoPrestamo.prestamo_id == prestamo.id,
            AbonoPrestamo.esta_eliminado.is_(False),
            Movimiento.esta_eliminado.is_(False),
        )
        .order_by(Movimiento.fecha.asc(), AbonoPrestamo.id.asc())
    ).all()

    abonos = [
        AbonoPrestamoResponse(
            id=abono.id,
            movimiento_id=mov_pago.id,
            cuenta_destino_id=cuenta_dest.id,
            cuenta_destino_nombre=cuenta_dest.nombre,
            nombre=mov_pago.nombre,
            monto=_formatear_monto(abono.monto),
            fecha=mov_pago.fecha,
            creado_en=abono.creado_en,
        )
        for abono, mov_pago, cuenta_dest in filas_abonos
    ]

    return PrestamoDetalleResponse(**base.model_dump(), abonos=abonos)


def revertir_prestamo_a_gasto(
    db: Session,
    usuario_id: int,
    prestamo_id: int,
) -> MovimientoResponse:
    """
    Revierte un préstamo sin abonos activos de vuelta a 'gasto' y marca el préstamo
    como eliminado lógicamente, conservando intacto el saldo de la cuenta.
    """
    prestamo, _, movimiento, _, _ = _obtener_fila_prestamo_propio(
        db, usuario_id, prestamo_id
    )

    abonos_activos = (
        db.scalar(
            select(func.count(AbonoPrestamo.id)).where(
                AbonoPrestamo.prestamo_id == prestamo.id,
                AbonoPrestamo.esta_eliminado.is_(False),
            )
        )
        or 0
    )
    if abonos_activos > 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="No se puede revertir el préstamo porque ya tiene abonos activos. Elimina primero los pagos asociados.",
        )

    tipo_gasto = obtener_tipo_movimiento_por_nombre(db, TipoMovimientoNombre.GASTO)
    prestamo.esta_eliminado = True
    movimiento.tipo_movimiento_id = tipo_gasto.id
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise

    db.refresh(movimiento)
    return _construir_movimiento_response(movimiento, tipo_gasto)


def cobrar_prestamos(
    db: Session,
    usuario_id: int,
    datos: CobroPrestamoCreate,
) -> CobroPrestamoResponse:
    """
    Registra un cobro (parcial, total, multi-préstamo o con excedente) en cualquier
    cuenta destino propia. Distribuye el pago en orden FIFO (préstamos más antiguos
    primero) y registra cualquier excedente automáticamente como 'ingreso' propio.
    """
    persona = obtener_persona_activa_propia(db, usuario_id, datos.persona_id)
    cuenta_destino = obtener_cuenta_activa_propia(
        db, usuario_id, datos.cuenta_destino_id
    )

    abonos_subq = _subconsulta_abonos_por_prestamo()
    filas = db.execute(
        select(
            Prestamo,
            Movimiento,
            func.coalesce(abonos_subq.c.monto_abonado, 0).label("monto_abonado"),
        )
        .join(Persona, Prestamo.persona_id == Persona.id)
        .join(Movimiento, Prestamo.movimiento_id == Movimiento.id)
        .join(Cuenta, Movimiento.cuenta_id == Cuenta.id)
        .outerjoin(abonos_subq, Prestamo.id == abonos_subq.c.prestamo_id)
        .where(
            Prestamo.id.in_(datos.prestamo_ids),
            Prestamo.persona_id == persona.id,
            Prestamo.esta_eliminado.is_(False),
            Persona.usuario_id == usuario_id,
            Persona.esta_eliminado.is_(False),
            Movimiento.esta_eliminado.is_(False),
            Cuenta.esta_eliminado.is_(False),
        )
        .order_by(Movimiento.fecha.asc(), Prestamo.id.asc())
    ).all()

    if len(filas) != len(datos.prestamo_ids):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Uno o más préstamos seleccionados no existen o no pertenecen a esta persona.",
        )

    pendientes_por_prestamo: list[tuple[Prestamo, Decimal]] = []
    total_pendiente = Decimal("0.00")

    for prestamo, movimiento, abonado_raw in filas:
        pendiente = _formatear_monto(
            max(
                _formatear_monto(movimiento.monto) - _formatear_monto(abonado_raw),
                Decimal("0.00"),
            )
        )
        if pendiente <= Decimal("0.00"):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"El préstamo #{prestamo.id} ya está saldado.",
            )
        pendientes_por_prestamo.append((prestamo, pendiente))
        total_pendiente += pendiente

    monto_pagado = _formatear_monto(datos.monto)
    monto_aplicado = _formatear_monto(min(monto_pagado, total_pendiente))
    monto_excedente = _formatear_monto(monto_pagado - monto_aplicado)

    tipo_pago = obtener_tipo_movimiento_por_nombre(
        db, TipoMovimientoNombre.PAGO_PRESTAMO
    )
    nombre_pago = datos.nombre or f"Pago de préstamo - {persona.nombre}"

    mov_pago = Movimiento(
        cuenta_id=cuenta_destino.id,
        tipo_movimiento_id=tipo_pago.id,
        nombre=nombre_pago,
        monto=monto_aplicado,
        fecha=datos.fecha,
    )
    db.add(mov_pago)
    db.flush()

    restante = monto_aplicado
    abonos_resultado: list[AbonoAplicadoResponse] = []

    for prestamo, pendiente in pendientes_por_prestamo:
        if restante <= Decimal("0.00"):
            break
        aplicado = _formatear_monto(min(restante, pendiente))
        nuevo_pendiente = _formatear_monto(pendiente - aplicado)
        estado_nuevo: EstadoPrestamo = (
            "saldado" if nuevo_pendiente == Decimal("0.00") else "pendiente"
        )

        db.add(
            AbonoPrestamo(
                prestamo_id=prestamo.id,
                movimiento_id=mov_pago.id,
                monto=aplicado,
            )
        )
        abonos_resultado.append(
            AbonoAplicadoResponse(
                prestamo_id=prestamo.id,
                monto_aplicado=aplicado,
                monto_pendiente_restante=nuevo_pendiente,
                estado=estado_nuevo,
            )
        )
        restante = _formatear_monto(restante - aplicado)

    mov_excedente: Movimiento | None = None
    tipo_ingreso: TipoMovimiento | None = None
    if monto_excedente > Decimal("0.00"):
        tipo_ingreso = obtener_tipo_movimiento_por_nombre(
            db, TipoMovimientoNombre.INGRESO
        )
        mov_excedente = Movimiento(
            cuenta_id=cuenta_destino.id,
            tipo_movimiento_id=tipo_ingreso.id,
            nombre=f"Excedente de cobro - {persona.nombre}",
            monto=monto_excedente,
            fecha=datos.fecha,
        )
        db.add(mov_excedente)

    try:
        db.commit()
    except Exception:
        db.rollback()
        raise

    db.refresh(mov_pago)
    if mov_excedente is not None:
        db.refresh(mov_excedente)

    return CobroPrestamoResponse(
        movimiento_pago=_construir_movimiento_response(
            mov_pago, tipo_pago, persona_nombre=persona.nombre
        ),
        movimiento_excedente=(
            _construir_movimiento_response(mov_excedente, tipo_ingreso)
            if mov_excedente is not None and tipo_ingreso is not None
            else None
        ),
        monto_aplicado=monto_aplicado,
        monto_excedente=monto_excedente,
        abonos=abonos_resultado,
    )
