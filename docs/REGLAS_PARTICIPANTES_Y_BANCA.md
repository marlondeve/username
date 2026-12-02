# Guía Rápida de Operación — Participantes y Banca
## MERITUM MARKET CONQUERORS

---

### A. Instrucciones para los 12 Equipos (`/play`)

1. **Ingreso por QR:** Escanea el código QR proyectado en la pantalla gigante (`/play?join=MERITUM`), escribe tu nombre y selecciona tu corporación (**OpenAI**, **NVIDIA**, **Tesla**, **SpaceX**, **AWS**, **Anduril**, **Moderna**, **BYD**, **CrowdStrike**, **Stripe**, **Siemens** o **IBM**). El primer integrante en unirse es designado **Capitán** (quien ejecuta los botones de tirada e inversión en consenso con sus compañeros).
2. **Rondas Simultáneas:**
   - **Fase `ROLL` (15 s):** Los 12 equipos lanzan dos dados (`2D6`) simultáneamente desde su móvil. Si un equipo no pulsa a tiempo, el servidor lanza automáticamente al cerrar la ventana.
   - **Fase `MOVE_SETTLE` (10 s):** Las 12 fichas avanzan de forma automática en la pantalla gigante 3D y en tu móvil. Todos los cobros y pagos se resuelven simultáneamente sobre la foto (`Snapshot`) de inicio de ronda.
   - **Fase `INVEST` (60 s):** Ventana para comprar el producto propio donde aterrizaste, instalar servidores, negociar bloques del 25% y operar con la Banca. **Toda compra o venta en esta fase entra en vigor en la siguiente ronda.**
3. **Reglas de Propiedad, Servidores y Bloques del 25%:**
   - **Activación Propia:** Todas las casillas empiezan desactivadas. Solo puedes activar los 2 productos de tu propia empresa cuando tu ficha aterriza en esa casilla. Al activarlo, se crean **4 bloques del 25%** a nombre de tu empresa.
   - **Renta de Productos:** Caer en un producto rival activo paga la tarifa vigente a los titulares de sus 4 bloques del 25%. Caer en un producto propio activo o en un producto rival desactivado no paga nada.
   - **Servidores (`+50%` renta base):** La empresa fundadora siempre conserva el control operativo para instalar hasta **3 servidores** (`100 MC` c/u) en cualquiera de sus productos activos:
     $$\text{Renta} = \text{Renta Base} \times (1 + 0.5 \times N_{\text{servidores}})$$
   - **Mercado de Participaciones (25%):** Puedes enviar ofertas de compra en MC a otra empresa por un bloque del 25% de un producto activo. Si el vendedor acepta, el efectivo y la titularidad se transfieren atómicamente para el snapshot de la siguiente ronda.
4. **Esquinas Especiales (Tablero de 28 Casillas):**
   - **START (#0):** `+200 MC` cada vez que cruzas o caes en la casilla.
   - **Innovation & Risk (#7):** Carta del mazo oficial con efecto monetario anunciado (`+100 MC`, `-75 MC`, `+50 MC`, `-100 MC`, etc.).
   - **Capital Market (#14):** Descuento preferente de `-25 MC` en el próximo servidor que compres en esa misma ronda.
   - **Fiscal Audit (#21):** Pago obligatorio de `150 MC` a la Banca al aterrizar.
5. **Patrimonio y Victoria:**
   - Gana la corporación con mayor **Patrimonio Neto** al cierre de la última ronda:
     $$\text{Patrimonio} = \text{Efectivo} + \text{Valor Contable de Bloques 25\% y Servidores} + \text{Cuentas por Cobrar} - \text{Deudas y Préstamos}$$

---

### B. Instrucciones para el Operador de Banca (`/bank`)

1. **Acceso:** Ingresa a `/bank` con el PIN `MERITUM-BANK-2026`.
2. **Pagos Automáticos:** No necesitas introducir manualmente las rentas entre equipos, los bonos de `+200 MC` por `START` ni las multas de `Fiscal Audit`; el motor autoritativo los liquida y registra automáticamente en el Libro Mayor de Doble Entrada.
3. **Préstamos Bancarios:**
   - Los equipos pueden solicitar préstamos de **100 a 500 MC** durante la fase `INVEST` (comisión fija del **10%**, vencimiento a **5 rondas**, amortización anticipada permitida).
   - Revisa la solicitud en **Cola de Solicitudes de Préstamo** y pulsa **✓ Aprobar** o **✕ Rechazar**.
4. **Infraestructura de Servidores:** Por defecto la compra estándar de servidores está en **Auto-aprobación** para agilizar el ritmo de 60 segundos; puedes conmutar a **Aprobación manual** en cualquier momento desde tu panel.
5. **Supervisión de Mora y Cierre:** Si un equipo no tuvo liquidez suficiente para un cargo obligatorio, verás su obligación registrada en **Cartera de Préstamos y Obligaciones en Mora**. Al finalizar el evento, pulsa **⬇ Exportar Libro Mayor (CSV)**.
