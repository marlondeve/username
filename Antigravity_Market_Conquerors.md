# MERITUM MARKET CONQUERORS
## Especificación de desarrollo para Antigravity

**Objetivo:** implementar un videojuego web multijugador de estrategia financiera empresarial para un evento presencial, con cuatro equipos de cuatro integrantes, una banca independiente, una administración y una pantalla gigante cinematográfica. Moneda ficticia: Meritum Coins (MC). Este documento reconstruye las especificaciones acordadas en conversación; no es una copia literal del archivo previo. Los parámetros económicos y las decisiones técnicas no confirmadas se identifican como propuestas configurables.

## 0. Mandato de implementación

Antigravity: lee este documento entero antes de escribir código. Implementa un producto funcional, no una maqueta estática ni un dashboard disfrazado de juego. Trabaja por fases, conserva el estado del proyecto y verifica cada fase con pruebas reproducibles. Si existe un repositorio, inspecciónalo antes de modificarlo; si no existe, inicialízalo. Documenta decisiones, comandos, configuración, limitaciones, resultados de pruebas y pendientes. No declares listo el evento sin ensayar una partida completa en cuatro clientes de equipo, banca, administración y proyección simultáneos.

La referencia conceptual es un Monopoly empresarial, pero la mecánica es diferente: cuatro empresas compiten simultáneamente, solo pueden activar sus propios productos y pueden negociar los derechos económicos de los productos de otras compañías. Todas las operaciones posteriores a una tirada afectan la siguiente ronda, nunca la liquidación de la ronda actual.

### Alcance obligatorio

- Cuatro empresas: NVIDIA, OpenAI (ChatGPT), Amazon y Mercado Libre. Cuatro jugadores económicos colectivos, cuatro integrantes por equipo. No hay 16 fichas individuales.
- Tablero digital, no tablero físico obligatorio. Cada equipo tira dados desde su teléfono y observa cómo su ficha avanza automáticamente; no puede moverla manualmente.
- Tablero 3D espectacular para proyectar y tablero 2D minimalista para participantes, ambos derivados del mismo estado autoritativo.
- URLs separadas: `/display`, `/admin`, `/bank`, `/play`. Un QR en la pantalla permite ingresar a la sesión de juego.
- Rondas simultáneas, fases cronometradas, banco con capital propio, mercado de participaciones, registro financiero y ranking de patrimonio en tiempo real.
- Modo demo, recuperación de conexión, persistencia y podio final. Sin transacciones monetarias reales, sin necesidad de servicios de IA durante la partida.

## Fase 1 — Motor de juego y economía

### 1.1 Tablero y productos

Tablero cuadrado de 20 posiciones: 16 productos y cuatro esquinas. Recorrido propuesto antihorario desde la esquina inferior izquierda hacia la derecha; colocar cuatro productos de una empresa por cada lado. Esta distribución concreta sigue el prototipo conceptual de la conversación y es configurable, no una regla confirmada por el organizador.

| Índice | Casilla | Empresa | Precio MC | Ingreso base MC |
|---:|---|---|---:|---:|
| 0 | START / Annual Results | — | — | +200 por vuelta |
| 1 | Amazon Marketplace | Amazon | 150 | 40 |
| 2 | AWS | Amazon | 200 | 50 |
| 3 | Prime | Amazon | 250 | 60 |
| 4 | Amazon Ads | Amazon | 300 | 80 |
| 5 | Innovation & Risk | — | — | Evento |
| 6 | ChatGPT | OpenAI | 150 | 40 |
| 7 | API | OpenAI | 200 | 50 |
| 8 | Sora | OpenAI | 250 | 60 |
| 9 | Enterprise | OpenAI | 300 | 80 |
| 10 | Capital Market | — | — | Oportunidad |
| 11 | GeForce | NVIDIA | 150 | 40 |
| 12 | CUDA | NVIDIA | 200 | 50 |
| 13 | DGX | NVIDIA | 250 | 60 |
| 14 | Omniverse | NVIDIA | 300 | 80 |
| 15 | Fiscal Audit | — | — | −150 |
| 16 | Mercado Ads | Mercado Libre | 150 | 40 |
| 17 | Mercado Envíos | Mercado Libre | 200 | 50 |
| 18 | Mercado Pago | Mercado Libre | 250 | 60 |
| 19 | Marketplace | Mercado Libre | 300 | 80 |

Los nombres son elementos de una simulación educativa, no una representación de precios, ingresos o valoración reales. La lista de productos se puede editar antes de comenzar. Cada empresa dispone de un color y un identificador visual distinguible: verde NVIDIA, blanco/teal OpenAI, naranja Amazon, amarillo Mercado Libre. No depender solo del color para comunicar identidad.

### 1.2 Reglas de propiedad

Todas las casillas empiezan desactivadas. Si una empresa cae en una casilla propia sin activar, puede adquirirla durante la fase de inversión de esa ronda pagando su precio a la banca. Si no compra, permanece desactivada. No se habilita compra remota de productos no activados. Si cae en un producto rival desactivado, no paga nada y no puede adquirirlo. Si cae en un producto rival activo, paga la tarifa calculada en el snapshot de inicio de ronda. Caer en un producto propio activo no produce renta ni pago. La operación de adquirir un producto crea cuatro unidades de derechos económicos del 25%, inicialmente de la empresa fundadora. La casilla conserva siempre la identidad y control operativo de su empresa original, incluso con el 100% de sus derechos vendidos.

### 1.3 Parámetros iniciales propuestos

| Parámetro | Valor inicial |
|---|---:|
| Capital de cada empresa | 1.000 MC |
| Reserva inicial de banca después de capitalizar equipos | 10.000 MC |
| Ingreso por vuelta | 200 MC |
| Auditoría fiscal | 150 MC |
| Precio de servidor | 100 MC |
| Incremento de renta por servidor | 50% de la renta base (aditivo) |
| Máximo de servidores por producto | 3 |
| Derechos por producto | 4 bloques del 25% |
| Dados | 2 dados de 6 caras |

Los parámetros son hipótesis de equilibrio y no valores cerrados. El organizador puede modificarlos en el lobby. Congelar una versión de reglas al comenzar; cualquier cambio excepcional posterior debe quedar registrado y aplicarse solo a una ronda futura. No permitir cambios retroactivos.

### 1.4 Infraestructura

La empresa fundadora puede solicitar a la banca servidores para productos propios activos en la fase de inversión. La compra resta efectivo, aumenta el número de servidores y activa la mejora en la siguiente ronda. Mostrar representación física de cada servidor en el tablero 3D. No exigir que el equipo aterrice de nuevo en un producto activo para ampliarlo (propuesta). Si vendió todos sus derechos, conserva control operativo, pero la UI advertirá que no recibirá directamente renta por esa ampliación. No hay construcción gratuita ni servidores por encima del límite.

`renta = renta_base × (1 + 0,5 × número_servidores)`.

Ejemplo: renta base de 80 MC con dos servidores = 160 MC. Si la fundadora conserva tres bloques y otra empresa tiene uno, se distribuyen 120 y 40 MC respectivamente. El incremento beneficia proporcionalmente a todos los titulares de derechos en el snapshot. Nunca multiplicar por el número de accionistas ni cobrar la misma renta más de una vez.

### 1.5 Mercado de participaciones

Un producto activo se divide en cuatro bloques indivisibles del 25%. Cada bloque tiene un titular único. Los equipos pueden hacer una oferta de compra por un bloque, identificando producto, vendedor, comprador, precio y ronda de expiración. El precio es negociado, no fijado unilateralmente por la banca. El vendedor puede aceptar, rechazar o contraofertar. Al aceptar, el motor valida fase, fondos, titularidad, inexistencia de conflicto y versión de la oferta; transfiere efectivo y titularidad atómicamente. La titularidad económica efectiva para rentas cambia solo en el snapshot de la siguiente ronda. Cada producto admite como máximo cuatro bloques de derechos simultáneos y la fundadora puede venderlos todos en cuatro tramos. La reventa de bloques entre inversores se propone desactivada por defecto para respetar el límite de cuatro ventas originales; habilitarla solo si el organizador lo decide. No crear derechos adicionales al revender. Si se activa la reventa, distinguir explícitamente ventas originales de transferencias secundarias.

La venta de derechos no transfiere control operativo, ficha o color de la casilla. No exigir comprar acciones de la empresa completa. Cada bloque pertenece a un producto específico. Los participantes ven la distribución de titulares, precio propuesto y rendimiento histórico, no las ofertas privadas de terceros. Una empresa que caiga en una propiedad ajena de la que tiene acciones paga la tarifa completa y recibe su proporción de la distribución (puede liquidarse neto internamente, pero registrar importes brutos). No paga renta en su propia propiedad, aunque existan accionistas externos: esta es una decisión provisional de diseño.

Ejemplo: OpenAI aterriza en AWS con renta de 100 MC y Amazon tiene 75%, Mercado Libre 25%. OpenAI paga 100; Amazon recibe 75 y Mercado Libre 25. Si Mercado Libre compró ese 25% después de la tirada, no participa de ese cobro y su derecho comienza en la siguiente ronda. Si dos equipos caen simultáneamente en AWS, ambos pagan independientemente conforme al mismo snapshot.

### 1.6 Esquinas especiales

- START: al pasar o caer en la casilla se paga el beneficio anual una vez por cruce. Con posición inicial 18 y avance 5, terminar en 3 y acreditar 200 MC una sola vez. La posición inicial 0 no concede bono adicional.
- Fiscal Audit: penalización de 150 MC a la banca al aterrizar, no al pasar. Sin perder turnos por defecto para conservar el ritmo simultáneo.
- Capital Market: propuesta: al aterrizar, la empresa recibe una oportunidad de financiación preferente (por ejemplo, descuento de 25 MC sobre el siguiente servidor comprado en esa fase, financiado por banca); no obtiene derechos automáticos ni rompe las reglas de compra. La regla puede sustituirse por otra antes del evento.
- Innovation & Risk: propuesta de mazo de eventos preconfigurados, positivos o negativos, con efecto monetario fijo y anunciado (ej. subvención +100, fallo de infraestructura −75, alianza +50, ciberincidente −100). El servidor selecciona evento y registra resultado. Cualquier cambio de tarifa/infraestructura se aplica desde la ronda siguiente. Administrador puede desactivar efectos o configurar mazo; no seleccionar resultados secretamente después de ver los dados. Mostrar claramente quién es afectado.

### 1.7 Banca y obligaciones

La banca es una entidad económica con saldo, préstamos por cobrar, ingresos por venta de productos y servidores, multas y gastos por beneficios anuales y eventos. Su operador usa `/bank`. La banca puede revisar solicitudes, emitir préstamos, cobrar amortizaciones, consultar historial, realizar pagos permitidos y vender infraestructura. No necesita autorizar cada renta ni cada paso por START; estos son automáticos. Los préstamos manuales son decisiones visibles y auditadas. Propuesta inicial: principal de 100 a 500 MC, comisión fija de 10% del principal, plazo de cinco rondas, amortización anticipada permitida; límites, coste y plazo editables antes de la partida. Mostrar coste total y vencimiento antes de aceptar. No usar capital ficticio infinito sin registrar una inyección autorizada. Para evitar que el banco pierda solvencia por pagos obligatorios, presupuestar reserva inicial y permitir solo inyecciones explícitas y auditadas por admin, nunca ocultas.

Si un equipo no puede pagar un cargo obligatorio, no bloquear el motor ni permitir saldo negativo silencioso. Registrar obligación impaga como deuda por cobrar al beneficiario, permitir cubrirla en la fase financiera mediante préstamo, venta de derechos o efectivo disponible y mantenerla en el cálculo de patrimonio. Propuesta: liquidar pagos simultáneos con neteo multilateral y asignar proporcionalmente efectivo a obligaciones vencidas si faltan fondos; utilizar un criterio determinista, no orden de llegada de mensajes. Incluir regla de prioridad de obligaciones configurada y divulgada antes de jugar. No eliminar equipos automáticamente: pueden participar, pero quedan impedidos de hacer compras voluntarias mientras tengan mora. Los préstamos no crean patrimonio neto por sí mismos. Reembolsos y ajustes deben ser asientos compensatorios, nunca edición directa del historial.

### 1.8 Patrimonio y victoria

El ranking representa una valoración simplificada educativa, no capitalización bursátil real. Fórmula propuesta: `efectivo + valor de derechos económicos sobre productos e infraestructura + cuentas por cobrar recuperables − deudas y obligaciones pendientes`. Cada producto activo se valora inicialmente por su coste de adquisición más coste de servidores instalados; el valor se reparte proporcionalmente entre sus cuatro bloques. No contar la infraestructura una segunda vez como activo de la fundadora. No sumar el precio histórico de compra de participaciones encima del valor del activo subyacente. Si el precio de mercado negociado difiere del valor contable, mostrarlo como referencia sin cambiar el ranking arbitrariamente. Los cuatro valores de bloque suman exactamente el valor del producto. Establecer política explícita de cuentas incobrables; por defecto incluir obligaciones exigibles a valor nominal y mostrar su riesgo.

Gana la empresa con mayor patrimonio al finalizar la última ronda cerrada. Desempate propuesto: mayor efectivo, luego mayor ingreso neto acumulado por rentas; si persiste, empate compartido. La banca no compite. Mostrar además efectivo, ingresos por rentas, derechos adquiridos, servidores propios, deudas y resultado neto. Congelar y guardar el resultado final, incluyendo todos los equipos. El evento puede finalizar al alcanzar límite de rondas o tiempo global, pero nunca en medio de una liquidación.

### 1.9 Motor de rondas simultáneas

Máquina de estados: `LOBBY → ROUND_OPEN → ROLL → MOVE_SETTLE → INVEST → ROUND_CLOSE → ROUND_OPEN ... → FINISHED`. `PAUSED` es un estado administrativo superpuesto que conserva fase y tiempo restante. Cada transición se valida en el servidor. Tiempos iniciales: 15 s para lanzamiento, 10 s para movimiento y liquidación, 60 s para inversión/negociación/banca, 5 s para cierre. Configurar antes del evento y permitir al admin extender fases activas sin alterar resultados ya registrados. El reloj se basa en deadline autoritativo, no en contadores independientes. Todos los equipos tienen exactamente la misma ventana. Duración orientativa 90 s por ronda, ajustable tras ensayo.

1. Al abrir ronda, crear snapshot inmutable de posiciones, propiedad activa, bloques, servidores, rentas, reglas y efectos vigentes. Asignar `roundId` y versión.
2. En ROLL, cada equipo pulsa lanzar una sola vez. El servidor genera dos resultados uniformes con generador criptográfico o equivalente seguro; guarda antes de emitir. No usar resultados enviados por el cliente. Al vencer plazo, auto-lanzar para quien no lo haya hecho. No hay tiradas extras por dobles (propuesta).
3. Al cerrar ROLL, publicar las cuatro tiradas y trayectorias. Las fichas avanzan automáticamente. Resolver los cuatro destinos de manera simultánea sobre el snapshot, incluyendo cruces de START, cargos y reparto de derechos. No cobrar por casillas intermedias. El servidor calcula y registra una liquidación atómica e idempotente; los clientes solo animan.
4. En INVEST, habilitar compra del producto propio no activado donde aterrizó, servidores, préstamos y ofertas. La compra de producto y servidor en la misma fase se puede permitir si se financian ambos; quedan efectivamente vigentes en la siguiente ronda. Reservar efectivo en solicitudes aceptadas o ejecutar atómicamente para impedir gasto doble. Los participantes ven su efectivo posterior a liquidación y nuevas operaciones pendientes de efecto.
5. En ROUND_CLOSE, expirar ofertas no aceptadas, liberar reservas, resolver préstamos vencidos según reglas, verificar invariantes, actualizar ranking y fijar estado inicial de próxima ronda. Si un equipo está desconectado, el motor sigue con auto-lanzamiento y sin compras voluntarias.

Invariante crítico: ni un servidor ni un derecho ni una activación adquirida en INVEST puede modificar la liquidación registrada de MOVE_SETTLE. Reproducir ronda desde snapshot y dados guardados debe producir exactamente el mismo resultado. No reejecutar un evento financiero al reconectar o repetir una solicitud.

## Fase 2 — Arquitectura, multijugador y persistencia

### 2.1 Tecnologías propuestas

- TypeScript estricto, React (Vite o solución equivalente), Node.js, Socket.IO para comunicación bidireccional. Usar versiones estables compatibles y lockfile; comprobar documentación oficial cuando se instalen dependencias.
- PostgreSQL para persistencia durable, transacciones y libro mayor. Puede ejecutarse localmente con Docker Compose; no sustituir por estado exclusivamente en memoria. Un proceso servidor autoritativo para el evento inicial; no introducir microservicios innecesarios.
- Three.js + React Three Fiber + Drei para el tablero 3D; GSAP o sistema equivalente para dirección de cámara y secuencias; Blender opcional para modelos GLB/glTF. Ver fase visual.
- Vitest para motor y unidades; Playwright para flujos multicliente. Validación de esquemas de mensajes en runtime, migraciones, lint y tipos.

Estructura sugerida de monorepo: `apps/web`, `apps/server`, `packages/game-engine`, `packages/protocol`, `packages/ui`, `assets`, `tests`. Motor puro y determinista independiente de React y de sockets. Backend aplica motor y persiste resultado. Los clientes nunca son fuente de verdad de saldos, posiciones, reloj, dado ni titularidad.

### 2.2 Entidades mínimas

`GameSession`, `Team`, `Participant`, `RoleSession`, `RuleConfig`, `Round`, `RoundSnapshot`, `Roll`, `BoardTile`, `Product`, `ShareBlock`, `ServerUpgrade`, `Offer`, `Loan`, `Receivable`, `LedgerAccount`, `JournalEntry`, `JournalLine`, `GameEvent`, `DisplayState`, `AuditLog`. Cada registro crítico pertenece a la sesión. Mantener identificadores, estados, fechas de servidor, versión, ronda efectiva, actor y referencia de causalidad. Restricciones únicas: tirada por equipo y ronda, idempotency key por actor, bloque por producto e índice, evento por clave de liquidación. El almacenamiento monetario usa enteros en centésimas de MC para que repartos del 25% no pierdan precisión; representar 40 MC como 4000. Establecer redondeo determinista para cualquier reparto residual.

Libro mayor de doble entrada: cada operación tiene líneas balanceadas; una compra mueve caja empresa→banca; una renta mueve caja pagadora→titulares; una venta de derechos mueve caja comprador→vendedor y titularidad del bloque en la misma transacción; préstamo mueve caja banca→empresa y crea pasivo/activo. Registrar capitalización inicial como asiento de apertura. Ningún endpoint cambia el saldo sin asiento. Mantener vistas de saldo derivadas y reconciliables. No exponer datos privados de ofertas en la proyección.

### 2.3 Contrato de comunicación

Eventos/acciones orientativos: `session.join`, `state.sync`, `round.started`, `roll.request`, `roll.confirmed`, `round.reveal`, `movement.resolved`, `product.purchase`, `server.purchase.request`, `offer.create`, `offer.respond`, `loan.request`, `loan.decide`, `ledger.posted`, `round.phaseChanged`, `ranking.updated`, `display.modeChanged`, `admin.pause`, `admin.resume`, `game.finished`. Cada acción usa sesión autorizada, `roundId`, versión y `requestId`; devolver ACK explícito y error legible con código. Los eventos públicos tienen secuencia monótona, timestamp, tipo y carga validada. El servidor confirma la operación antes de emitirla. Usar WebSocket con reconexión automática y snapshot completo si faltan secuencias. Nunca reproducir una animación antigua como si fuera un nuevo cargo.

En conexión, recibir estado por rol: tablero público, posición, ronda, fase, deadline y ranking; para equipos añadir cartera y ofertas propias; para banca, cuentas y solicitudes; para admin, estado completo y auditoría. Usar heartbeats y reloj de servidor estimado; sincronizar al volver a foreground. El cliente deshabilita botones en desconexión y muestra estado de reconexión. El backend reanuda la sesión persistida tras reinicio; si el vencimiento ocurrió durante caída, pausar para revisión o aplicar política de recuperación documentada, sin repetir cargos. Probar reinicios en cada fase.

### 2.4 Acceso y equipos

QR apunta a `/play?join=CODIGO` con dominio accesible por móviles. Lobby permite identificar nombre y escoger empresa según cupos; propuesta: un capitán por equipo con control de tirada y decisiones, otros tres miembros con tablero y cartera de equipo en modo consulta, y opción admin de reasignar capitán. Esta elección evita acciones duplicadas y no fue exigida explícitamente; permitir configurar permisos compartidos si se desea. Si varios miembros tienen permisos de operación, el servidor conserva límites por equipo y atomicidad. No crear cuentas de correo obligatorias para asistentes; usar código de sala y sesión segura. Admin y banca tienen autenticación separada y rol no seleccionable por QR. Display es solo lectura y usa un token de vista que no autoriza acciones. Protección de endpoints por rol, sesión, validación, rate limiting y aislamiento entre sesiones. No registrar credenciales ni tokens en logs. Mostrar quién está conectado por empresa y permitir expulsar/reasignar de forma auditada.

## Fase 3 — Videojuego tridimensional y dirección artística

### 3.1 Objetivo visual obligatorio

La pantalla gigante debe parecer un videojuego comercial de estrategia empresarial, no un tablero plano dentro de un panel administrativo. Estética tecnológica, competitiva y cinematográfica: azul profundo, grafito, luz de acento por empresa, materiales con volumen, bordes limpios, iluminación cuidada y tipografía visible a distancia. Respetar identidad Meritum Market Conquerors. No saturar de neón ni sacrificar lectura. Referencia de cámara: isométrica de tres cuartos con perspectiva moderada o cámara ortográfica para vista general. Composición panorámica 16:9, tablero protagonista, ranking horizontal o barras laterales a la derecha, temporizador visible, feed compacto de acontecimientos. Probar legibilidad en proyector real. Los nombres, precios, logos y símbolos no deben quedar ocultos por fichas o servidores.

Usar Three.js como motor de renderizado y React Three Fiber como integración declarativa; Drei para cámaras/controles y helpers cuando aporte valor. Modelado procedural con geometrías de calidad y materiales PBR o activos GLB/glTF optimizados. Si se usa Blender, exportar modelos y guardar fuente o instrucciones reproducibles. Evitar depender de assets remotos no controlados, imágenes generadas como sustituto de modelos interactivos o capturas de un tablero. Usar logos solamente como identificadores educativos, no insinuar patrocinio y documentar procedencia/licencias de recursos. Tener alternativas tipográficas originales si no hay derechos de uso de logos.

### 3.2 Escena y modelos

Crear tablero con plataforma, 20 casillas claramente delimitadas, relieve ligero, esquinas amplias, marcas de producto y posición 0 destacada. Distinguir casillas activas/desactivadas por material y etiqueta. Fichas 3D de empresa sobre base propia, silueta reconocible, sombra de contacto y marcadores; cada ficha permanece legible si varias coinciden en una casilla, distribuirlas en anclajes separados. Servidores físicos en miniatura: racks con indicadores, apilados o alineados sin invadir etiquetas. Un marcador visual de cuatro segmentos indica titulares de participaciones; texto/tooltip accesible en modo detalle. Los dados son sólidos 3D redondeados con puntos claramente visibles. Iluminación ambiental y direccional, sombras suaves, reflejos moderados y postprocesado discreto. No usar animaciones de cámara permanentes que impidan seguir la partida.

### 3.3 Secuencias y animación

- Intro: logo del juego, presentación de empresas, transición a lobby; QR estático de alto contraste con URL alternativa y estado de cupos.
- Inicio ronda: banner con número y temporizador sincronizado; mostrar qué equipos ya lanzaron sin revelar dados hasta el cierre según la política elegida.
- Dados: animación simultánea o cuadrícula de cuatro pares; caras finales siempre corresponden al resultado registrado por servidor. Una simulación física opcional solo sirve para estética, jamás decide números. Preferir trayectoria controlada y orientación final determinista.
- Movimiento: cada ficha avanza casilla por casilla, incluyendo giro de esquina y cruce de START; interpolar sobre rutas precalculadas. Las cuatro trayectorias pueden ejecutarse simultáneamente. Cámara general para no perder ningún equipo; acercamientos cortos opcionales sin ocultar el resultado de otros.
- Liquidación: mostrar destino, renta y beneficiarios; partículas o líneas de transferencia de MC, efecto de beneficio anual, penalización y eventos. Las cantidades deben ser exactas. Si hay varias transacciones, agrupar visualmente sin perder detalle en historial. La animación consume un evento persistido, no provoca el pago.
- Inversión: construir visualmente el rack, activar color de casilla, actualizar segmentos de derechos y mostrar operaciones confirmadas. Etiquetar cambios como efectivos próxima ronda.
- Ranking: transición suave de barras y posiciones al recibir cifras confirmadas. No reordenar aleatoriamente ni mostrar estimaciones como cifras definitivas.
- Podio: animación de aparición, tres primeros puestos, cuarto resultado visible, patrimonio final, resumen de KPIs y ganador. Sonido opcional con control de volumen, mute y sin reproducción automática prohibida por el navegador.

### 3.4 Rendimiento y calidad

Mantener geometrías y materiales reutilizados, instancing para racks repetidos, texturas comprimidas, carga previa de modelos, límites de resolución de render, sombras configurables y limpieza de recursos GPU. Objetivo propuesto 60 FPS en el ordenador del evento, modo degradado estable a 30 FPS si hardware no lo permite. Medir, no afirmar sin prueba. Evitar cargar la escena 3D en móviles por defecto: usar tablero 2D responsivo. Incluir fallback 2D para `/display` si WebGL falla; mantener QR, ranking y operaciones disponibles. Ajustes de calidad alta/media/baja y reducción de movimiento; no afectar reloj ni lógica. En reconexión, renderizar posiciones autoritativas sin esperar animaciones pendientes.

### 3.5 Criterios de aceptación visual

Entregar capturas reales de lobby, tablero general, tirada, movimiento, renta, compra de servidor, cambio de derechos y podio. Entregar breve grabación de una ronda completa si el entorno lo permite. Verificar resolución 1920×1080 y tamaños móviles habituales; que el proyector no recorte bordes ni reduzca texto crítico. No considerar terminado un escenario con cajas genéricas sin materiales, dados falsos, fichas inmóviles o layout de dashboard administrativo. La calidad final requiere revisión humana en el ordenador de proyección.

## Fase 4 — Cuatro interfaces separadas

### 4.1 `/display` — Pantalla de evento

Ruta pública de solo lectura para monitor/proyector, modo pantalla completa. Mantener una URL fija durante todo el evento. Estados seleccionados desde `/admin`: intro, lobby/QR, tablero 3D, ranking completo, pausa, anuncio/evento especial, podio. El cambio de escena no modifica la fase del motor; mostrar QR durante pausa o cualquier otro modo no debe reiniciar la partida. El servidor persiste `display.mode` y lo sincroniza a cualquier display que se reconecte. En el tablero mostrar número de ronda, fase, cuenta regresiva, estado de los cuatro lanzamientos, fichas, productos activos, servidores, ranking de patrimonio, movimientos recientes y transacciones públicas. No mostrar credenciales, ofertas privadas ni notas internas. Si el operador activa QR en mitad de partida, preservar exactamente la sesión. No obligar a recargar o cambiar pestañas para pasar al podio.

### 4.2 `/admin` — Dirección del evento

Control total con protección de rol. Crear sesión, editar configuración previa, generar QR, asignar empresas y capitanes, visualizar conexiones, iniciar partida, pausar/reanudar, extender temporizador, visualizar estado actual, controlar modos del display y efectos de sonido. Botones claros de QR, tablero, ranking, anuncio y podio con confirmación para acciones destructivas. No confundir 'mostrar podio' con 'finalizar partida': para podio definitivo cerrar ronda y congelar resultado. Puede finalizar tras cierre, activar modo demo separado y exportar historial/resultado. Correcciones excepcionales mediante asientos compensatorios y motivo obligatorio; no editar directamente un dado ni una renta ya liquidada. Mostrar salud del servidor, latencia aproximada, estado de sockets, versión de snapshot, eventos y alertas de incoherencia. Confirmación para reset de sesión; nunca resetear una partida real al iniciar demo. Panel funcional, no necesariamente 3D.

### 4.3 `/bank` — Operación financiera

Panel independiente para el colega que representa la banca. Mostrar capital disponible, reserva comprometida, préstamos pendientes, cuentas por cobrar, vencimientos, historial de ingresos y salidas. Colas de solicitudes de préstamo y servidor con detalle de equipo/producto/coste, fondos, fase y elegibilidad; botones aprobar/rechazar con motivo opcional y confirmación. Propuesta: compras estándar de servidores pueden ser autoaprobadas si cumplen reglas para evitar cuello de botella; el operador mantiene control de ventas y puede usar modo aprobación manual. Registrar reembolsos, pagos autorizados, auditorías y cobros; no editar dinero sin asiento. Los pagos automáticos se muestran como movimientos confirmados y no deben requerir que el banquero los vuelva a introducir. Banca no cambia display ni tiradas. Evitar operaciones fuera de la ventana de inversión salvo ajustes administrativos explícitos. Exportar libro mayor en CSV.

### 4.4 `/play` — Participantes móviles

Diseño mobile-first, tablero 2D ligero de las mismas 20 posiciones, fichas que avanzan automáticamente, identificación de equipo, estado de ronda, temporizador, botón lanzar dados, resultados, saldo disponible, patrimonio, deuda, activos, servidores y distribución de bloques. Las acciones válidas se habilitan según fase y rol. En fase INVEST, mostrar acción de compra si aterrizó en casilla propia no activada, servidores disponibles, ofertas recibidas/enviadas, creación de oferta por bloque y solicitudes de préstamo. Confirmar precio y saldo antes de la operación. Mostrar estado pendiente, aceptado, rechazado, expirado o efectivo próxima ronda. No permitir arrastrar fichas, repetir dados ni alterar saldo local. Accesibilidad: botones táctiles, tamaño de texto legible, foco y estados no dependientes solo del color. Al desconectar, mostrar banner y bloquear envío hasta reconectar; la sesión se recupera sin perder pertenencia al equipo. Mantener la vista útil en móviles de gama media y pantallas pequeñas.

### 4.5 Idioma y microcopy

Propuesta: interfaz inicial en español con marca y títulos de esquinas en inglés si el evento lo prefiere; almacenar cadenas para traducción EN/ES. Usar vocabulario consistente: Meritum Coins, efectivo, patrimonio, derechos del 25%, servidores, ronda, banco. Evitar 'acciones de NVIDIA' cuando se trata de derechos de un producto simulado. Explicar que no son inversiones reales. El organizador puede seleccionar idioma antes de empezar.

## Fase 5 — Pruebas, despliegue y operación del evento

### 5.1 Pruebas de motor obligatorias

| Caso | Resultado esperado |
|---|---|
| Dos dados simultáneos de equipos distintos | Cada equipo obtiene una tirada válida independiente en la misma ronda |
| Repetir solicitud de dado | Mismo resultado registrado o rechazo; nunca segunda tirada |
| Equipo no pulsa | Auto-lanzamiento al vencer deadline |
| Pasar START 18→3 con dado 5 | +200 MC una sola vez |
| Caer en propiedad rival desactivada | Sin renta y sin permiso de compra |
| Caer en propiedad propia no activada | Compra disponible solo en INVEST |
| Dos rivales en la misma casilla | Dos cargos independientes sobre el mismo snapshot |
| Servidor adquirido después de tirada | No altera renta actual; aumenta próxima ronda |
| Participación vendida después de tirada | No recibe renta ya liquidada; sí próxima ronda |
| Renta 160, derechos 75/25 | Reparto 120/40, suma 160 |
| Renta base 80, tres servidores | 200 MC de renta |
| Intentar quinto bloque o cuarto servidor | Rechazo sin cambiar saldo ni estado |
| Dos compradores del mismo bloque | Solo una aceptación válida; sin cobro doble |
| Dos compras concurrentes con fondos insuficientes | No saldo negativo ni gasto doble |
| Préstamo otorgado | Caja y pasivo/activo coherentes; coste informado |
| Falta de liquidez | Obligación registrada sin bloquear juego; no desaparece deuda |
| Venta del 100% de derechos | Fundadora mantiene control; cero renta económica |
| Reinicio tras liquidación | No vuelve a cobrar |
| Ranking con servidor y derechos repartidos | No doble conteo |
| Cambio de pantalla QR a tablero | Motor conserva ronda, fichas y reloj |
| Pausar y reanudar | Deadline se recalcula sin perder tiempo ni repetir operaciones |
| Rol equipo intenta operar banca/admin | Rechazo de servidor |
| Final de partida | Resultado congelado y podio reproducible |

Además, usar pruebas de propiedades/invariantes para miles de tiradas y secuencias aleatorias: conservación de MC excepto asientos explícitos de apertura/inyección, suma de bloques = 4 por producto activo, servidor dentro de límites, ninguna titularidad duplicada, libro mayor balanceado, todas las fases válidas y ninguna acción fuera de su ventana. Validar reproducibilidad con un generador determinista inyectable solo en pruebas, no en partida real. Simular varias duraciones y estrategias (ahorrar, comprar productos, servidores, vender derechos, financiarse) para detectar ventaja sistemática o economía estancada. No afirmar que los valores iniciales son equilibrados hasta probarlos.

### 5.2 Pruebas de integración y experiencia

Playwright debe abrir cuatro contextos de equipo, banca, administración y display; iniciar sesión por QR/código, lanzar simultáneamente, ejecutar compra, inversión, oferta y préstamo, desconectar y reconectar cliente, pausar, retomar y finalizar. Verificar que todas las pantallas coinciden en posición y ranking, con fechas de servidor. Probar varios miembros del mismo equipo, cambio de capitán, duplicados, reconexión de proyección y sockets de otra sesión. Probar latencia y pérdida de conexión, reinicio servidor y base de datos, refresh móvil y pestaña en background. Prueba de carga al menos con 16 participantes más pantallas/operadores; margen adicional propuesto 30–40 conexiones. Medir tiempos y FPS en hardware real. Revisar contraste, accesibilidad, mobile layout, texto largo, fullscreen, QR legible y fallback WebGL.

### 5.3 Modo demo y ensayo

Crear sesión demo aislada, con datos ficticios y eventos guiados; nunca mezclar saldos con la partida real. Permitir simular cuatro equipos, dados predeterminados únicamente en demo, acelerar fases, reproducir compra, mejora, venta de 25%, penalización, préstamo y podio. Identificar visualmente modo demo. Permitir reset de demo y restaurar lobby real sin pérdida de información. Ensayar el flujo de presentación del organizador: intro → QR → tablero → una ronda → pausa → ranking → tablero → podio. Preparar instrucciones para banquero y participantes (una página de reglas simples).

### 5.4 Despliegue

Dos opciones: ordenador local en red LAN o VPS con Node.js y PostgreSQL. El alojamiento elegido debe permitir conexiones WebSocket entrantes, TLS si aplica, conexiones persistentes y procesos de servidor; no asumir compatibilidad de un plan de hosting compartido. Verificar requisitos reales del proveedor antes de contratar. No se confirma proveedor ni infraestructura en esta especificación. Para LAN, probar que todos los teléfonos acceden por IP privada o nombre resoluble y que la red no tiene aislamiento de clientes. QR debe contener la URL real de acceso, nunca `localhost` para asistentes. Preferir red dedicada estable o VPS probado, con alternativa de contingencia. No exponer servicios de base de datos a Internet. Configurar firewall, reverse proxy con upgrade WebSocket, backups, variables de entorno y secretos seguros. Usar `.env.example`, migraciones versionadas y healthcheck. No depender de una API externa durante el juego.

Entregar comandos reproducibles para instalar, migrar, cargar demo, ejecutar desarrollo, pruebas y producción. Ejemplo conceptual (adaptar a scripts reales): `pnpm install`, `docker compose up -d`, `pnpm db:migrate`, `pnpm test`, `pnpm build`, `pnpm start`. Documentar versiones, puertos, URLs por rol, generación del QR, acceso de admin y banca, reinicio seguro y exportación de resultados. No inventar comandos que no existan en el repositorio final.

### 5.5 Checklist de operación y contingencia

Antes del evento: confirmar duración, número de rondas y reglas; ensayar con todos los roles; comprobar proyector, resolución, sonido, red y móviles; congelar configuración; crear sesión real y verificar capital de cada equipo y banca; disponer de cargadores, red alternativa y copia de seguridad. Durante el evento: mostrar QR, comprobar equipos completos, explicar compra propia y derechos, iniciar ronda, supervisar banco, pausar si falla red, no volver a cobrar operaciones confirmadas, anunciar tiempo global y cerrar última ronda. Después: congelar ranking, mostrar podio, exportar transacciones, resultados y métricas, guardar respaldo. Si falla 3D, activar tablero 2D de proyección; si falla red, pausar y recuperar estado durable. Si no es recuperable, no fabricar resultados; usar último cierre de ronda verificable con regla de contingencia divulgada.

### 5.6 Entregables y puerta de salida

1. Repositorio completo, instrucciones de instalación y operación, dependencias fijadas y licencias de recursos.
2. Motor financiero con snapshots, libro mayor y pruebas; esquema de base de datos y migraciones.
3. Cuatro interfaces funcionales y sincronizadas; tablero 3D real y 2D móvil; QR, temporizadores, ranking y podio.
4. Modo demo, recuperación, exportación, documentación de reglas y controles de operador.
5. Evidencia de pruebas ejecutadas, capturas, rendimiento medido y lista de defectos pendientes. No confundir pruebas unitarias con ensayo real del evento.

**NO-GO** si existe pago duplicado, saldo incoherente, cambio retroactivo, tirada manipulable, pérdida de partida al reconectar, permisos incorrectos, QR inaccesible desde móviles o proyección ilegible. Cualquier deficiencia visual sustancial debe resolverse antes de dar por completada la fase 3. El evento requiere validación final del organizador y ensayo en su hardware y red.

## Decisiones pendientes de validación

Los equipos y la mecánica simultánea, snapshots, derechos del 25%, servidores, banca independiente, QR y control de proyección se consideran requisitos acordados. Se han propuesto sin confirmación final: importes exactos, límite de tres servidores, coste y condiciones de préstamo, reserva bancaria, desempate, tratamiento de insolvencia, prohibición inicial de reventa secundaria, capitán con controles, orden específico de casillas, efectos de esquinas, idiomas y stack definitivo. Mantener estos parámetros editables cuando corresponda y no presentarlos como decisiones expresas del organizador. El plan no es código implementado ni evidencia de pruebas. Ajustar el alcance al tiempo disponible y priorizar integridad financiera, estabilidad multijugador y una proyección 3D funcional antes de añadir adornos secundarios.

## Mensaje inicial para Antigravity

> Lee íntegramente esta especificación y desarrolla MERITUM MARKET CONQUERORS. Implementa las cinco fases con un motor financiero autoritativo, rondas simultáneas, snapshots inmutables, participaciones por producto, banca independiente, tablero móvil 2D y proyección cinematográfica 3D. No te limites a generar un plan ni un prototipo estático. Prioriza calidad visual real, sincronización, seguridad y consistencia de operaciones. Verifica cada fase con pruebas, mantén un registro de decisiones y entrega instrucciones reproducibles para un ensayo completo. Identifica claramente cualquier impedimento, dependencia, parámetro provisional o prueba que no hayas podido ejecutar. No declares finalizado el videojuego hasta demostrar que los cuatro equipos, banca, administración y pantalla funcionan juntos.
