# MERITUM MARKET CONQUERORS

Videojuego web multijugador de estrategia financiera empresarial en tiempo real con proyección cinematográfica 3D (`/display`), dirección del evento (`/admin`), operación de banca independiente (`/bank`) y terminales móviles táctiles 2D para participantes (`/play`).

> **Nota educativa:** Todos los nombres de empresas y productos, valores en **Meritum Coins (MC)** y **derechos económicos del 25%** forman parte de una simulación educativa de estrategia y no representan cotizaciones reales, acciones bursátiles ni instrumentos financieros reales.

---

## 1. Arquitectura y Estructura del Monorepo

```text
meritum-market-conquerors/
├── packages/
│   ├── protocol/          # Contrato compartido TypeScript + esquemas Zod + utilidades monetarias en centésimas de MC
│   └── game-engine/       # Motor financiero puro y determinista: snapshots, rondas simultáneas, libro mayor de doble entrada
├── apps/
│   ├── server/            # Servidor autoritativo Node.js + Express + Socket.IO + PostgreSQL (pg / PGlite durable)
│   └── web/               # Cliente React + Vite + Three.js / React Three Fiber / Drei + Tailwind CSS
├── migrations/
│   └── 001_init.sql       # Esquema relacional PostgreSQL completo con restricciones únicas e integridad contable
├── tests/
│   └── e2e/               # Suite Playwright multicliente (12 equipos + Banca + Admin + Pantalla 1920×1080)
├── artifacts/
│   └── screenshots/       # Evidencia visual real en 1920×1080 y móvil 390×844
├── docs/
│   └── REGLAS_PARTICIPANTES_Y_BANCA.md
├── docker-compose.yml     # Servicio PostgreSQL 16 para despliegue con Docker
└── .env.example           # Variables de entorno documentadas
```

### Principios de Integridad Financiera Implementados

1. **Precisión Monetaria Entera:** Todo importe se almacena en centésimas enteras de MC (`1 MC = 100 cents`, ej. `40 MC = 4000`), con reparto determinista de residuos en bloques del 25% (`splitIntoFourBlocksCents`).
2. **Snapshots Inmutables por Ronda (`RoundSnapshot`):** Al abrir cada ronda (`ROUND_OPEN`), se congela un snapshot inmutable con posiciones, productos activos, servidores instalados, tarifas vigentes y titulares de los 4 bloques del 25%. Toda compra de producto, servidor o transferencia de participación en `INVEST` surte efecto **únicamente en el snapshot de la siguiente ronda** y jamás altera de forma retroactiva la liquidación de `MOVE_SETTLE`.
3. **Libro Mayor de Doble Entrada (`JournalEntry` / `JournalLine`):** Ningún saldo cambia sin asiento balanceado (`sum(debit) === sum(credit)`). La suma de efectivo entre Banca y las 12 corporaciones se conserva estrictamente salvo asientos explícitos y auditados de apertura (`OPENING_CAPITAL`) o inyección autorizada (`BANK_INJECTION`).
4. **Insolvencia y Mora Determinista (`Receivable`):** Si una empresa carece de liquidez para cubrir un cargo obligatorio (renta, Auditoría Fiscal `-150 MC`, evento negativo o vencimiento de préstamo), paga el efectivo disponible sin caer jamás en saldo negativo y registra el remanente como obligación exigible (`Receivable` / mora), bloqueando compras voluntarias hasta saldar la deuda.

---

## 2. Comandos Reproducibles de Instalación, Pruebas y Operación

> **Nota para Windows PowerShell:** Si la política de ejecución de PowerShell bloquea `npm.ps1`, utiliza `npm.cmd` y `npx.cmd`.

### Instalación y Compilación
```powershell
npm.cmd install --legacy-peer-deps
npm.cmd run build
```

### Base de Datos y Migraciones PostgreSQL
El servidor soporta dos modos con el mismo esquema SQL (`migrations/001_init.sql`):
- **Modo A (PostgreSQL Embebido Durable en Disco vía PGlite):** Funciona inmediatamente sin requerir Docker ni demonios externos, persistiendo la base de datos PostgreSQL en `./data/pgdata`.
- **Modo B (PostgreSQL Externo / Docker Compose):** Si se dispone de Docker o una instancia PostgreSQL, iniciar con `docker compose up -d` y configurar `DATABASE_URL` en `.env`.

```powershell
# Ejecutar migraciones SQL (migrations/001_init.sql)
npm.cmd run db:migrate

# Sembrar o reiniciar la sesión Demo aislada (DEMO26)
npm.cmd run db:demo
```

### Ejecución de Pruebas
```powershell
# 1. Pruebas unitarias, los 23 casos obligatorios del motor, prueba de propiedades (500 rondas) y persistencia tras reinicio:
npm.cmd run test

# 2. Ensayo multicliente E2E en Playwright (12 equipos móviles + Banca + Admin + Proyección 3D 1920x1080):
npm.cmd run test:e2e
```

### Inicio del Servidor en Producción / Evento LAN
```powershell
npm.cmd run start
```
El servidor escucha en `0.0.0.0:4000` (configurable con `PORT`), detecta automáticamente la IP LAN privada de la máquina anfitriona y sirve tanto la API/WebSockets como las cuatro interfaces web compiladas.

### Ejecución a través de XAMPP (`http://localhost/username`)
El proyecto incluye configuración de reverse proxy Apache + WebSocket en [xampp/httpd-meritum.conf](file:///c:/xampp/htdocs/username/xampp/httpd-meritum.conf) (enlazada en `C:\xampp\apache\conf\httpd.conf`) y un lanzador directo [INICIAR_MERITUM_XAMPP.bat](file:///c:/xampp/htdocs/username/INICIAR_MERITUM_XAMPP.bat):
1. Tener **Apache** iniciado en XAMPP (puerto 80).
2. Ejecutar `INICIAR_MERITUM_XAMPP.bat` (o `npm.cmd run start`) para levantar el motor autoritativo Node.js en `127.0.0.1:4000`.
3. Abrir en el navegador:
   - `http://localhost/username/display` (y `http://<IP_LAN>/username/display`)
   - `http://localhost/username/admin`
   - `http://localhost/username/bank`
   - `http://localhost/username/play?join=MERITUM`

---

## 3. URLs por Rol y Credenciales de Operador

| Interfaz | Ruta | Propósito | Acceso / Credencial por defecto |
|---|---|---|---|
| **Pantalla Gigante 3D** | `http://<IP_LAN>:4000/display` | Proyección 16:9 (`1920×1080`), solo lectura, tablero 3D Three.js + fallback 2D, QR, ranking y podio | Pública de solo lectura |
| **Dirección del Evento** | `http://<IP_LAN>:4000/admin` | Control de rondas, reloj, pausa, escenas del display, capitán, reglas, modo demo y asientos compensatorios | PIN: `MERITUM-ADMIN-2026` (`ADMIN_PIN`) |
| **Operación de Banca** | `http://<IP_LAN>:4000/bank` | Reserva bancaria, cola de préstamos y servidores, control de mora y exportación CSV del libro mayor | PIN: `MERITUM-BANK-2026` (`BANK_PIN`) |
| **Participantes Móviles** | `http://<IP_LAN>:4000/play?join=MERITUM` | Tablero táctil 2D, lanzamiento 2D6, activación propia, servidores, ofertas del 25% y préstamos | Código QR / Sala: `MERITUM` (Demo: `DEMO26`) |

---

## 4. Registro de Decisiones, Parámetros Configurables y Licencias

- **Parámetros Configurables (no cerrados):** Capital inicial (`1.000 MC` por empresa), reserva bancaria (`30.000 MC`), beneficio anual por vuelta (`+200 MC`), auditoría fiscal (`-150 MC`), coste de servidor (`100 MC`, `+50%` renta base aditiva, máx. `3` por producto), descuento de `Capital Market` (`-25 MC` en el siguiente servidor durante la misma ronda), préstamo bancario (`100` a `500 MC`, comisión fija `10%`, plazo `5` rondas), prohibición por defecto de reventa secundaria (`allowSecondaryResale: false`), control por capitán de equipo (`captainOnlyControls: true`) y tiempos de fase (`15s` ROLL, `10s` MOVE_SETTLE, `60s` INVEST, `5s` ROUND_CLOSE). Todos son editables desde `/admin`.
- **12 Equipos y Logos Corporativos:** OpenAI, NVIDIA, Tesla, SpaceX, AWS, Anduril, Moderna, BYD, CrowdStrike, Stripe, Siemens e IBM (tablero cuadrado de 28 casillas: 2 productos por empresa + 4 esquinas especiales). Los logos se cargan desde `logos/` (servidos en `/logos/*.png`) y se muestran en el tablero 3D, tablero 2D, lobby, ranking, podio, banca y terminales móviles.
- **Verificación de Entorno Local:** En la máquina de desarrollo (`Windows / Node.js v26.13.0`), Docker Desktop no se encontraba instalado; por ello se integró `@electric-sql/pglite` (PostgreSQL real compilado a WASM con almacenamiento durable en disco) junto al adaptador `pg` (`Pool`) y `docker-compose.yml`, garantizando compatibilidad 100% con SQL PostgreSQL tanto en local sin Docker como en un VPS/Docker con PostgreSQL externo.

---

## 5. Checklist de Operación y Contingencia del Evento

1. **Antes del Evento:**
   - Ejecutar `npm.cmd run build` y `npm.cmd run start`.
   - Abrir `/display` en el proyector a resolución `1920×1080` (pantalla completa `⛶ Fullscreen`).
   - Verificar desde un teléfono en la misma red Wi-Fi/LAN que el código QR de `/display` abre `http://<IP_LAN>:4000/play?join=MERITUM`.
   - Realizar una vuelta de prueba con el botón **Modo Demo Aislado (DEMO26)** en `/admin` (Pasos 1 a 4) y luego volver a **Partida Oficial (MERITUM)**.
2. **Durante el Evento:**
   - Mostrar escena `Lobby & QR` hasta que los 12 equipos (`OpenAI`, `NVIDIA`, `Tesla`, `SpaceX`, `AWS`, `Anduril`, `Moderna`, `BYD`, `CrowdStrike`, `Stripe`, `Siemens`, `IBM`) tengan a sus integrantes y capitanes conectados.
   - Pulsar **Iniciar Partida (Abrir Ronda 1)** en `/admin`.
   - El operador de `/bank` supervisa y aprueba solicitudes de préstamo (y servidores si activa el modo manual).
   - Si ocurre una incidencia en la red Wi-Fi del salón, pulsar **⏸ Pausar Reloj** en `/admin`; al restablecerse, pulsar **▶ Reanudar Reloj**.
3. **Contingencia:**
   - Si el ordenador de proyección presenta limitaciones de GPU/WebGL, pulsar **Vista 2D / 2D Fallback** en `/display` o `/admin` para conmutar instantáneamente al tablero panorámico 2D sin interrumpir la partida.
   - Si el proceso servidor se reinicia en mitad de una fase cuyo tiempo expira durante el corte, el motor pausa automáticamente la sesión al arrancar (`SERVER_RECOVERY_PAUSE`) sin repetir ningún cargo.
4. **Cierre y Podio:**
   - Al concluir la última ronda, el motor pasa a `FINISHED` y proyecta el **Podio Oficial** en `/display`.
   - Descargar el respaldo desde `/admin` o `/bank`: **⬇ Libro Mayor CSV** y **⬇ Resultados JSON**.
