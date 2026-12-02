# Reporte de Equilibrio Económico, Simulaciones y Evidencia de Pruebas
## MERITUM MARKET CONQUERORS (Fase 5)

---

### 1. Simulación Multi-Estrategia del Motor Financiero (`scripts/simulate-economy.mjs`)

Para verificar empíricamente los parámetros iniciales propuestos en la Sección 1.3 (`1.000 MC` capital inicial, `10.000 MC` reserva de banca, `+200 MC` por vuelta en `START`, `-150 MC` en `Fiscal Audit`, `100 MC` por servidor con incremento aditivo de `+50%` sobre renta base, préstamos al `10%` de comisión fija a `5` rondas), se ejecutaron **240 partidas completas** (`80` de `8` rondas, `80` de `12` rondas y `80` de `16` rondas) rotando la asignación de estrategias entre las 4 corporaciones (`Amazon`, `OpenAI`, `NVIDIA`, `Mercado Libre`) para aislar cualquier sesgo de posición en el tablero.

#### Estrategias Evaluadas
1. **`SAVER` (Conservadora):** Prioriza liquidez; solo activa productos propios si su efectivo supera `600 MC` y no instala servidores.
2. **`PRODUCT_AND_SERVERS` (Infraestructura Propia):** Activa todo producto propio donde aterriza e instala servidores (`+50%` renta base) agresivamente cuando dispone de `>= 200 MC`.
3. **`SHARE_TRADER` (Inversor de Participaciones del 25%):** Activa productos propios y adquiere bloques del 25% de productos rivales activos para capturar flujos de renta cruzados.
4. **`LEVERAGED_EXPANSION` (Expansión Apalancada con Banca):** Solicita préstamo bancario (`200 MC` al `10%`) en Ronda 1 para acelerar la activación de productos y despliegue de servidores.

#### Resultados Medidos (240 Partidas = 2.880 Rondas Simultáneas)

| Duración | Estrategia | Tasa de Victoria | Patrimonio Medio Final | Efectivo Medio Final | Casos de Mora (`inDefault`) |
|---:|---|---:|---:|---:|---:|
| **8 Rondas** | `SAVER` | 11.3% | 1.356 MC | 1.159 MC | 0 |
| **8 Rondas** | `PRODUCT_AND_SERVERS` | 17.5% | 1.359 MC | 864 MC | 0 |
| **8 Rondas** | `SHARE_TRADER` (a valor contable 1.0x) | 52.5% | 1.563 MC | 557 MC | 0 |
| **8 Rondas** | `LEVERAGED_EXPANSION` | 18.8% | 1.370 MC | 931 MC | 0 |
| **12 Rondas** | `SAVER` | 6.3% | 1.496 MC | 1.241 MC | 0 |
| **12 Rondas** | `PRODUCT_AND_SERVERS` | 16.3% | 1.608 MC | 1.092 MC | 0 |
| **12 Rondas** | `SHARE_TRADER` (a valor contable 1.0x) | 58.8% | 1.888 MC | 495 MC | 1 |
| **12 Rondas** | `LEVERAGED_EXPANSION` | 18.8% | 1.671 MC | 1.052 MC | 0 |
| **16 Rondas** | `SAVER` | 6.3% | 1.764 MC | 1.476 MC | 0 |
| **16 Rondas** | `PRODUCT_AND_SERVERS` | 16.3% | 1.841 MC | 1.250 MC | 0 |
| **16 Rondas** | `SHARE_TRADER` (a valor contable 1.0x) | 61.3% | 2.206 MC | 531 MC | 1 |
| **16 Rondas** | `LEVERAGED_EXPANSION` | 16.3% | 1.836 MC | 1.137 MC | 0 |

#### Hallazgos y Recomendaciones de Equilibrio para el Evento
1. **La pasividad (`SAVER`) pierde frente a la inversión productiva:** Quedarse en efectivo sin activar productos ni servidores reduce la probabilidad de victoria a `6.3%` en partidas de `12–16` rondas, lo cual incentiva la participación activa.
2. **Valoración en el Mercado de Participaciones (25%):** Como el ranking valora cada bloque del 25% a su **valor contable** ($\frac{1}{4}$ del costo del producto + servidores instalados), si una empresa fundadora vende un bloque del 25% exactamente a valor contable (`1.0x`, ej. `50 MC` por un bloque de `AWS`), el comprador no pierde patrimonio contable en el acto y además captura el `25%` de las rentas futuras. Por tanto, en el evento real los equipos vendedores deben negociar una **prima sobre valor contable** (ej. `1.20x–1.40x`, vendiendo un bloque de `50 MC` contables en `65–75 MC`) o vender solo cuando necesiten liquidez para instalar servidores de alto retorno o salir de mora.
3. **Solvencia Bancaria y Liquidez:** Con `10.000 MC` de reserva bancaria inicial y `+200 MC` por vuelta, la economía no se estanca ni agota la reserva del banco en partidas de `8` a `16` rondas.

---

### 2. Resumen de Pruebas Ejecutadas y Rendimiento Medido

| Suite / Prueba | Comando | Resultado | Métrica / Detalle |
|---|---|---|---|
| **23 Casos Obligatorios + Fuzzing 500 Rondas + Alocación Proporcional en Mora** | `npm.cmd run test:unit` | **13 / 13 PASSED** | `276 ms` — Conservación exacta de MC, 4 bloques por producto, límite de 3 servidores, libro mayor balanceado |
| **Persistencia PostgreSQL tras Reinicio de Servidor** | `npm.cmd run test` | **PASSED** | Verifica recuperación completa desde PostgreSQL en disco sin duplicar cargos |
| **Prueba de Carga de 36 Conexiones WebSocket Simultáneas** | `npm.cmd run test` | **PASSED** | `16` participantes (`4×4`) + `18` pantallas `/display` + `/admin` + `/bank` (`36` sockets activos) con liquidación simultánea |
| **Ensayo E2E Multicliente en Playwright (7 Contextos)** | `npm.cmd run test:e2e` | **PASSED** | `4` móviles (`390×844`) + `/bank` + `/admin` + `/display` (`1920×1080`), rendimiento medido en Chrome: **62 FPS** |

---

### 3. Lista de Limitaciones Conocidas y Pendientes de Validación Humana

1. **Revisión en el Proyector y Red Wi-Fi Físicos del Evento:** Aunque la resolución `1920×1080`, el QR con IP LAN (`http://192.168.101.7:4000/play?join=MERITUM`) y los **62 FPS** en Chrome han sido verificados en la máquina anfitriona, es indispensable realizar el ensayo presencial con el proyector real y comprobar que el router Wi-Fi del salón no tenga activado *AP Client Isolation*.
2. **Parámetros Configurables por el Organizador:** Todos los valores económicos iniciales y tiempos de fase (`15s / 10s / 60s / 5s`) están parametrizados y pueden ajustarse en `/admin` antes de abrir la Ronda 1.
