# Suite E2E del ERP (Playwright)

Suite Playwright del módulo de Citas/Telemedicina (F5). Corre contra el stack
real (Next.js + gateway + Auth + Telemedicina + Postgres) y stubbea **solo** el
SDK de Twilio por intercepción del CDN, para validar estados de llamada sin
credenciales ni media real.

## Journeys cubiertos

| Spec | Qué valida |
| --- | --- |
| `login.spec.ts` | Credenciales demo (Enter), credenciales del profesional y error con credenciales inválidas. |
| `booking-lead-time.spec.ts` | El alta manual prellena el primer hueco (≥ 2 h 30 min, bloques de 30) y el guard local de reprogramación. |
| `room-gating.spec.ts` | Fuera de ventana: el personal ve el join disponible (sin aviso «La sala todavía no está abierta»). Fuera de gracia: sin reabrir. Corre también en proyecto móvil 390 px. |
| `room-call.spec.ts` | Prejoin → «Conectando…» → conectado (SDK stub), toggles de mic/cámara y finalización real (`session/end`). |
| `reopen-grace.spec.ts` | Dentro de la gracia: botón visible con el copy «hasta {minutes} minutos» con el default del backend (60, el seed no configura la gracia); fuera: sin botón. La reapertura exitosa requiere Twilio real (ver límites). |
| `dashboard-metrics.spec.ts` | `calls` en `/me/analytics` y `expect.poll` (≤ 10 s) del incremento de `sessionsStarted` vía API. |
| `citas-flujo.spec.ts` | Flujo repetible Misión 3.4: bandeja → «Confirmar y agendar» (`AvailabilitySlotPicker` real de `/availability`) → cita en la agenda del día → detalle «Confirmada»/«Sala virtual» → verificación API (request `Converted`, cita `Confirmed`, 201 Created). |

## Requisitos y comandos

```bash
# 1. Stack backend (Postgres docker + Auth/Community/Gateway/Telemedicine/Api)
../coppAddresdBack/scripts/dev-up.sh

# 2. Suite completa (migra Telemedicina, siembra fixtures y corre Playwright)
./scripts/e2e-local.sh

# 3. O manualmente
yarn e2e:seed          # fixtures deterministas (e2e/.fixtures.json)
yarn e2e               # playwright test (levanta `next dev` si no está arriba)
yarn e2e:ui            # modo UI
yarn test:e2e          # alias de `yarn e2e`
```

Variables de entorno útiles:

| Variable | Default | Uso |
| --- | --- | --- |
| `E2E_BASE_URL` | `http://localhost:3000` | URL del ERP. |
| `E2E_GATEWAY_URL` | `http://localhost:5080` | Gateway para los checks API-level. |
| `E2E_DB_DSN` | DSN de `seed_telemedicine.py` | Seed de fixtures. |
| `E2E_AUTH_URL` | `http://localhost:5123` | Reset de password demo (requiere Auth en Development). |
| `AUTH_INTERNAL_KEY` | `Auth:InternalApiKey` del backend | Header `X-Internal-Key` del seed. |
| `E2E_FIXTURES_PATH` | `e2e/.fixtures.json` | Contrato seed ↔ specs. |
| `E2E_TWILIO_REAL` | `0` | `1` habilita el test de reapertura exitosa (QA con Twilio real). |

`yarn e2e:seed` requiere `psycopg` (`pip install "psycopg[binary]"`) y es
idempotente: borra solo las citas marcadas con `E2E_SEED_USER_ID` y las recrea.

## Stub de Twilio

`e2e/stubs/twilio-video.stub.js` se sirve en lugar de
`https://sdk.twilio.com/js/video/releases/2.36.0/twilio-video.min.js`. El
loader de producción (`lib/twilio/twilio-loader.ts`) no se modifica. El stub
simula `connect`, tracks locales de audio/video (toggles), `disconnect` y
expone `window.__fakeTwilio` para emitir eventos/espiar la conexión. Las salas
de las citas del seed están pre-creadas, así que el backend no llama a
`CreateRoom` (solo firma el join-token localmente).

## CI

`.github/workflows/e2e-frontend.yml` (nightly + `workflow_dispatch`):

- Runner `ubuntu-latest` con Docker (para `docker compose up postgres` de
  `dev-up.sh`), Node 22 (corepack Yarn 4) y .NET 10.
- Checkout del ERP + `LFDIAZDEV2209/coppAddresdBack` (usa
  `secrets.CROSS_REPO_TOKEN`; con repo público alcanza `github.token`).
- Genera `appsettings.json` mínimos (están gitignoreados) y usa credenciales
  Twilio **falsas** para firmar el join-token sin llamadas reales.
- Corre `dev-up.sh`, migra Telemedicina (`--migrate`), siembra y ejecuta
  `yarn e2e`; publica `test-results/`, `playwright-report/` y los logs del
  backend con `if: always()`.

## Lo que NO se prueba en CI (fallback)

| Fuera de CI | Motivo | Fallback |
| --- | --- | --- |
| Media real de Twilio (tracks/calidad) | Sin credenciales ni egress estable al CDN | QA manual con Twilio real; el stub solo valida estados/transiciones. |
| Webhooks entrantes (`room-ended`, `participant-connected`) | Twilio necesita URL pública y firma válida | Tests de integración del backend con `IVideoProvider` fake. |
| Reapertura exitosa (`ReopenSession`) | El comando crea una sala nueva en el proveedor | `E2E_TWILIO_REAL=1 yarn e2e reopen-grace` (QA manual con Twilio real). |
| Cámara/micrófono en WKWebView (iOS) y permisos Android | Requiere dispositivo físico | QA manual en dispositivo. |
| Screen share real (picker del navegador) | Headless depende de flags frágiles | QA manual; el botón oculto sin `getDisplayMedia` es teóricamente testeable. |
| Webhooks/push/SMS (F2) | Requiere tokens/dispositivos reales | Tests unitarios del backend. |

## Notas

- `workers: 1`: el seed es único y comparte estado en el backend (las specs
  mutan citas). Para re-correr una spec mutante, volvé a sembrar.
- Los timestamps del seed son relativos a `now` (p. ej. completada hace 5 min,
  gracia por defecto 60): corré el seed inmediatamente antes de la suite.
- **Sala/detalle/reapertura corren como admin** (`admin@coppaddresd.com`): el
  fetch inicial de un deep-link no lleva `X-Clinic-Id` (el ContextProvider lo
  setea en un efecto posterior), así que un usuario con permisos solo scoped
  recibe 403 al abrir la sala directo. Queda como hallazgo de producto; la
  suite usa permisos globales para no acoplarse a esa carrera.
- El formulario de login **no tiene botón submit**: Enter dentro de los inputs
  no envía el formulario. La suite confirma con la alternativa de teclado del
  slider (focus + `End`), documentada en `slide-to-confirm.tsx`. Hallazgo:
  el comentario del componente afirma que Enter funciona, pero no hay default
  button que lo dispare.

### Contrato de disponibilidad (QA)

`citas-availability-contract.spec.ts` queda preparado para validar 1.1/1.1a
contra el Gateway real cuando exec-backend publique `/availability`. La spec
es opt-in y se omite explícitamente mientras el contrato o los fixtures no
estén publicados:

```powershell
$env:E2E_AVAILABILITY_READY = "1"
$env:E2E_ACCESS_TOKEN = "<token de prueba>"
$env:E2E_AVAILABILITY_DATE = "2026-10-05"
$env:E2E_AVAILABILITY_PROFESSIONAL_ID = "<uuid>"
$env:E2E_AVAILABILITY_SPECIALTY_ID = "<uuid>"
$env:E2E_AVAILABILITY_ORGANIZATION_ID = "<uuid>"
$env:E2E_AVAILABILITY_NO_SCHEDULE_PROFESSIONAL_ID = "<uuid>"
corepack yarn e2e --grep "contrato de disponibilidad"
```

La prueba de especialidad verifica el veredicto D1: consulta agregada sin
asignar profesional ni reservar un slot. El contrato requiere `organizationId`
en este modo. Los UUID y el token se inyectan por entorno y no se almacenan en
el repositorio.

### Nutrición ERP: HTTP simulado y E1 real

El producto usa exclusivamente `lib/api/http.ts`. Las fixtures sintéticas viven
en `e2e/fixtures/`; Playwright intercepta HTTP explícitamente, sin activar mocks
en la aplicación. La suite de cierre ejecutó 14/14 casos sobre build de producción
local. Cubre E1, permisos, ausencia de N+1, errores 404/contrato/409, revisiones,
edición, publicación, devolución y agua nullable. No certifica persistencia real
ni cálculo clínico del motor.

Con el frontend servido en background y disponible en el puerto elegido:

```powershell
$env:E2E_BASE_URL = "http://localhost:3107"
$env:NUTRITION_E2E_MODE = "mock"
corepack yarn playwright test e2e/nutrition-queue.spec.ts e2e/nutrition-editor.spec.ts --project chromium-desktop
```

Para E1 real, configurar `NUTRITION_E2E_MODE=live` y ejecutar la spec de bandeja
con `--grep "E1 sin plan provisional"`. Ese caso no intercepta peticiones.
Acepta `NUTRITION_E2E_STORAGE_STATE` (archivo de sesión fuera del repositorio),
`NUTRITION_E2E_PATIENT_ID`, `NUTRITION_E2E_SEARCH`, `NUTRITION_E2E_WEIGHT`,
`NUTRITION_E2E_HEIGHT`, `NUTRITION_E2E_BIRTH_DATE` (YYYY-MM-DD) y
`NUTRITION_E2E_SEX` (female/male). Usar un paciente QA sin plan ni tests, con
alertas críticas previstas; el caso genera y aprueba una prescripción.

Al cierre de Ola3 no había backend local en5080/5122. En Ola4B las propuestas
anteriores se sustituyen por `GET /api/v1/nutrition/inbox` y `GET /api/v1/nutrition/foods`.
La ficha usa la colección de prescripciones del paciente y el detalle por id;
no existe un alias Nutrition de perfil por paciente. Errores, contrato y evidencia en
`../openspec/changes/plan-nutricional-erp/NOTES-frontend.md` del workspace.

#### Ola 4: ejecución real local (2026-11-05)

El stack está iniciado mediante `scripts/dev-up.ps1`, con ERP `corepack yarn dev`
en3000 y gateway5080/API5122. PostgreSQL Docker ya estaba healthy. Se aplicó
`dotnet run --no-build --project src/CoppAddresd.Api -- --migrate` en Development:
tablas nuevas y35 alimentos disponibles, sin prescripciones creadas por esta QA.

`CONTRACT.md` faltó en ambos intentos, separados por cinco minutos. El Swagger
real solo expone prescripciones/acciones; faltan las tres lecturas anteriores.
La UI autenticada registra404 en bandeja y ficha. No se inventa una ruta alternativa.
E1 real queda bloqueado antes de generar. `PRUEBA NOMBRE` tiene11 evaluaciones
completadas; el paciente sintético existente `Test E2E` (documento88888888,
id `2ab93970-b240-4122-b1ba-74aa9769ac38`) tiene0 evaluaciones completadas y0
prescripciones. No se ejecuta el seed legacy masivo ni el seed de asignación:
no proporcionan el escenario nuevo y afectarían datos fuera de esta QA.

E1 acepta una sesión externa mediante `NUTRITION_E2E_STORAGE_STATE`; si falta,
usa el login real del admin QA ya existente (`loginAsAdmin`, variables
`E2E_ADMIN_EMAIL`/`E2E_ADMIN_PASSWORD`). No se intercepta HTTP en ese caso.
`NUTRITION_E2E_SCREENSHOTS` habilita las ocho capturas por etapa en el directorio
elegido, en1440×900 y390×844. Se generan únicamente al alcanzar cada etapa.
Los otros cinco casos de la spec siguen siendo regresiones HTTP simuladas y
se informan por separado del único journey real. La expansión del sidebar usa
teclado para evitar el indicador de Next dev que se superpone al botón inferior.
Resultado final del comando `corepack yarn e2e e2e/nutrition-queue.spec.ts
--project=chromium-desktop` con `NUTRITION_E2E_MODE=live`: **5 passed,1 failed**
(13,7s). Las cinco regresiones simuladas pasan; E1 falla explícitamente al
esperar200 y recibir404 del GET global. No se omite ni se convierte el fallo en éxito.

#### Ola4B: contrato exacto y routing real

Se leyó `CONTRACT.md`. Acciones POST bajo
`/api/v1/nutrition/patients/{patientId}/prescriptions/{id}/{verb}`:
`save`, `apply-day`, `create-version`, `submit`, `approve`, `return`, `regenerate`.
Generar es POST a la colección, no `/generate`. Cada respuesta sustituye id y
revision; nueva versión también actualiza el query `prescriptionId` de la URL.
Al abrir desde bandeja se conserva el id seleccionado; un deep-link con solo
paciente usa la primera cabecera en el orden que devuelve la API. Las comidas
se leen del detalle, nunca de las cabeceras vacías del listado. El GET móvil
`/api/v1/me/nutrition-plan` queda solo como referencia al contrato congelado.

La bandeja apunta a `/inbox`; el DTO confirmado en el backend local es
`{items:[{patientId,patientName,state,prescription}],total,page,pageSize}`.
`prescription` incluye `k` y `revision`; no hay documento, contadores globales
ni `totalPages`. Solo se calcula paginación y total del filtro consultado;
los otros contadores no se muestran ni se solicitan por separado. Se omite
`state` para Todos y `search` busca por nombre. Usar `NUTRITION_E2E_SEARCH="Test E2E"`,
no el documento del fixture. `/foods` ya responde200 y usa el DTO público
`{code,name,group,role,kcal100,carbs100,protein100,fat100,fiber100,householdEquivalent}`;
la equivalencia es null u objeto `{unitSingular,unitPlural,gramsPerUnit,unitStep}`.
No se confunde con la entidad (`id`, `foodGroup`, `calories100`).

Demografía opcional: DTO existente `/api/v1/patients/{id}`. Su403/404 no bloquea
una prescripción ya autorizada por Nutrition: se muestra error y UUID, sin
inventar datos clínicos. El DTO de prescripción no incluye perfil completo,
timezone ni número de tests. Una página llena de100 cabeceras no se asume como
historial entero: ese caso requiere ampliar navegación y da error explícito.

Regresiones: ProblemDetails.detail visible, recarga409 antes de nuevo envío,
id nuevo/revision1 al versionar, y apply-day con
`edit:{sourceDay,confirmManualEdits:true}`. La recarga también está dentro del
diálogo para que el modal no impida resolver el conflicto. Suite simulada final:
**15 aprobadas y1 sonda real omitida**,38,0s; incluye identidad403/404 opcional.

Spec con modo live final: **7 aprobadas**,45,5s: **5 regresiones simuladas**,
**1 sonda real** y **E1 real completo**. Al entregar backend inbox/catalogo se
compiló y recargó solamente API5122. E1 duró29,8s: paciente sin plan → generación201
→ editor con ítems/metas → submit → críticas confirmadas → approve → reload
con publicado v1. DB verifica120 comidas, revision3, provisional=true,
una crítica confirmada, autoApproved=true y `narrativeSource=llm`.
La sonda verifica prescripciones200 tanto en API5122 como gateway5080. Artefactos
reales en `qa-reports/nutrition/wave4b-live/`; simulados en `wave4b-simulated/`.
La generación real espera su respuesta hasta125s, dentro del timeout del journey;
no se aplica la aserción genérica10s al tiempo del proveedor.

Health: Api/Auth/Telemedicine Unhealthy, Community Healthy. Los logs registran
`HttpClient.Timeout` de2s en las sondas; HTTP directo responde200 en aproximadamente
2,5–3s. No se determinó la causa final de esa latencia ni se modificó el gateway.
Las ocho capturas reales del recorrido están en el directorio screenshots de
OpenSpec: bandeja/ficha/editor/aprobacion y sus variantes-mobile. Las imágenes
anteriores de404 fueron sustituidas al desbloquearse backend.

El paciente QA Test E2E ya quedó aprobado con prescripción
`132e81a7-c290-49df-a482-3724716f4311`. Para repetir E1 completo se necesita otro
fixture sin plan/tests o un reset coordinado del seed; el test no borra planes,
no devuelve un aprobado a borrador ni realiza limpieza destructiva automática.

#### Ola5: correcciones visuales y capturas reales

Vigencia incompleta muestra dos «Sin definir» sin flecha, en resumen y metas.
Review conserva cabecera y acciones fuera del cuerpo con scroll; las acciones
son visibles sin desplazamiento en1440×900 y390×844. Consentimiento inicia false
y se remonta al reabrir; las capturas se toman ANTES de marcar el checkbox.
Autor: «Nutricionista actual» si coincide con el usuario, «Nutricionista externo»
en otro caso, sin mostrar UUID ni consultar un directorio adicional.

El círculo N era el indicador de Next dev, no un badge de nuestra aplicación.
`devIndicators:false` lo oculta de forma oficial sin ocultar errores de runtime.
Se regeneraron las ocho imágenes reales sin el artefacto. El chip IA conserva
dorado con AA comprobado en ambos temas; excesos colorean valor/barra ámbar.
Documento, peso y talla numéricos usan Plex Mono; singular crítico corregido.

Contadores reales de los siete chips: como inbox no publica counts, se consulta
la página y seis agregados restantes con pageSize1, en paralelo, misma búsqueda
y señal de cancelación. Lote fijo independiente del número de pacientes; nunca
se lee un detalle por tarjeta. El badge del sidebar mantiene una única consulta.
Un fallo del lote se muestra por el manejo de errores del recurso, sin ceros falsos.

Para regenerar E1/capturas sin alterar un plan aprobado, el test admite
`NUTRITION_E2E_CREATE_PATIENT=1` junto a modo live. Crea por la API existente de
Patients un fixture QA único, sin plan/tests, solo si el host es localhost o
127.0.0.1. No ejecuta SQL ni borra datos; el fixture termina aprobado. Mantener
las variables de mínimos clínicos y el directorio de capturas documentados arriba.

```powershell
$env:NUTRITION_E2E_MODE = "live"
$env:NUTRITION_E2E_CREATE_PATIENT = "1"
corepack yarn e2e --project=chromium-desktop e2e/nutrition-queue.spec.ts
```

Ola5: spec pedida7/7 en50,6s (5 simuladas+E1 real33,9s+sonda real).
Editor11/11 en26,3s: fechas vacías, consentimiento/reapertura, autor externo,
footer en viewport, contraste≥4,5 claro/oscuro y exceso perceptible. Lint/build
verdes; i18n0 faltantes. Artefactos en `qa-reports/nutrition/wave5-live/` y
`wave5-regression/`. Fixture real05900dde-45ce-40f1-b1b6-e3b6a5a0830a;
las capturas actuales son de este recorrido, con consentimiento desmarcado.

## Bienestar · fase 1 (1.25)

`corepack yarn e2e e2e/bienestar-fase1.spec.ts --project=chromium-desktop`
ejecuta cinco recorridos independientes: huecos al publicar, impacto antes de confirmar,
asignación masiva con resultado por alcance, sustitución de podcast en uso y carga
múltiple con error parcial y reintento. `fixtures/bienestar-fase1-http.ts` intercepta
todas las APIs, incluida autenticación y almacenamiento; usa pacientes ficticios y
audio PCM generado en memoria. No necesita seeds ni escribe en un backend real.
Los conteos de previews toleran StrictMode; las escrituras de confirmación se exigen
únicas. Se puede apuntar a un servidor aislado mediante `E2E_BASE_URL`.

## Bienestar · ERP y app Fase 2 (2.26)

```powershell
corepack yarn build
corepack yarn e2e:program-erp-app
```

La configuración dedicada arranca el ERP en `127.0.0.1:3053` y Vite de la app
en `127.0.0.1:5184`. Requiere dependencias instaladas en ambos repos y el checkout
de app Fase 2 en `../.worktrees/app-f2`; para otra ubicación define `E2E_APP_DIR`.
Referencia usada: app `5d232b1` (incluye 2.23/2.24). No modifica su código.
`E2E_BASE_URL` y `E2E_APP_BASE_URL` admiten otros puertos HTTP locales.
Se reutilizan servidores existentes fuera de CI; la app debe usar
`VITE_WEB_SAME_ORIGIN=true` para interceptar las APIs en el mismo origen.

`program-erp-app.spec.ts` contiene cuatro recorridos con navegadores separados
(ERP 1440×900, app 390×844) y un almacén HTTP sintético compartido por test:

- Dos rutinas elegidas desde ERP y un descanso ya existente coinciden con
  «Lo que viene» de la app; «Hoy» de descanso conserva podcast y no ofrece ejercicio.
- Una semana pasada no permite elegir rutina, descanso ni restablecer y no emite PUT.
- Completar ejercicio desde app y editar después el catálogo desde ERP conserva
  nombre, series y repeticiones históricos; solo se emite una finalización.
- Una personalización futura sigue visible al activar la semana y cambiar la
  rutina del programa; el día siguiente muestra el nuevo programa como control.

La captura histórica usa el shape JSON de `CompletedExerciseDetail` de backend
2.11 (`cbaed6e`); no guarda URLs firmadas. La activación y persistencia están
simuladas: esta suite acredita consumo y presentación de contratos en ambas
interfaces, no el motor, la base de datos ni la autorización del backend real.
Las pruebas de backend de 2.11 siguen siendo la evidencia de `detail_snapshot`.
No se abre el interruptor de creación de descanso 2.7 ni se necesitan seeds,
credenciales o datos reales. Métricas, scores y notificaciones auxiliares se
declaran sin datos mediante 404; las demás APIs de programa desconocidas hacen fallar
la suite. Las capturas se guardan en `qa-reports/program-erp-app/`.
La suite general excluye este spec porque necesita los dos servidores.
No agrega claves i18n ES/EN.


## Revisión profesional del Motor 365

```bash
yarn playwright test -c playwright.motor-review.config.ts
```

Corre en el ERP de desarrollo con respuestas HTTP sintéticas y comprueba la entrada
desde Configuración, los cuatro tipos de contenido, la firma del borrador exacto y
la vista móvil. La aceptación real de firmas y la publicación a Antares se prueban
por separado con `test:kan149` en la suite Wellness365 E2E del backend.
