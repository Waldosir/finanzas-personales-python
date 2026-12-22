# finanzas-personales-python

Programa de finanzas personales realizado en python

Puedes revisar como se hizo el Frontend y el backend en estos links:

- **Frontend:** [frontend/README.md](./frontend/README.md)
- **Backend:** [backend/README.md](./backend/README.md)

## Preguntas y respuestas

### ¿Que es esto?

Es una página web con ingreso por usuario y contraseña para poder crear cuentas, añadir ingresos, gastos y movimientos entre cuentas y que venga por mes los gastos y el ingreso total.

### Motivación para hacerlo

Las cuentas las hago en una hoja de cálculo de Google. Cada que hago una cuenta nueva por sacar una nueva tarjeta, administrar mi dinero en distintas cuentas por préstamo o solamente mover dinero entre cuentas me toma más tiempo del necesario y es molesto duplicar dos movimientos en donde en uno sale dinero y en el otro entra.

Adicional a eso muchas de las cuentas ya están en digital. Se puede usar OCR a futuro con una LLM para que resuelva eso mediante un MCP, sin embargo me urge tenerlo al menos en un estado básico antes de añadirle más cosas que facilitarán la tarea pero no son indispensables.

### ¿Por qué una página web y no una app monolítica?s

La idea es tenerlo en un equipo que consuma muy poca electricidad prendido 24/7 y poder acceder a ello mediante un tunel inverso. Adicional podré acceder mediante un equipo como computadora o telefono en cualquier lugar con internet sin necesidad de descargar algo, siempre y cuando tenga conexión a internet.

### "Estás complicando algo que ya otros hicieron y mucho mejor"

Puede ser. En parte el proyecto está para tenerlo de proyecto que esté en mi CV, y por otra parte me urge ya empezar a utilizarlo en lugar de hacer hojas de cálculo.

También si tengo que editar otros proyectos tengo que entender porqué la otra persona tomó la decisión de llamar una función de esa forma o porqué utilizó cierta arquitectura. Hacerlo permite tomar esas decisiones y después al intentar añadir algo darme cuenta porqué era mejor tomar otra decisión, y aprender a futuro de cómo hacerlo o no hacerlo.

### ¿En qué se usó AI y en qué no se utilizó?

Toda la lógica de la base de datos y los requerimientos del backend fueron realizados mediante lo que necesitaba y preguntando por el mejor camino que viera posible para delegar la lógica de programación a la AI de Antigravity.

Dado que requiero el proyecto antes de fin de año porque quiero empezar a utilizarlo como propósito de año, y adicional mi fuerte es el backend, el frontend se vibe codeó en su totalidad y solo se verificó que el happy path funcione, porque si por mí fuera hago una CLI y listo, pero ocupo acceder de otro lado a la página web.

El Frontend sin embargo se utilizó React porque lo entiendo y si ocupo hacer cambios a futuro podré entender de donde están los errores y corregirlos.
