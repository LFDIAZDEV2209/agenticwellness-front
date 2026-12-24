# Mapa de UX: Vita por voz en Monitoreo

Cambio `vita-observabilidad`, tarea 4.1. **Modo C**: la captura de eventos existe; las rutas de lectura (sección 3) todavía no. Origen de cada dato: `[backend]` existe, `[diseño]` aprobado en `design.md` sin construir, `[propuesto]` sale de este mapa.

Alcance: una pestaña nueva, «Vita por voz», en `/agents/monitoring`. La primera pestaña, «Ejecuciones», conserva el contenido actual sin cambios.

## 1. Dominio

### Entidades

| Entidad                 | Qué la identifica para la persona | Datos                                                                 | Origen      |
| ----------------------- | --------------------------------- | --------------------------------------------------------------------- | ----------- |
| Llamada (sesión de voz) | Fecha y hora de inicio            | Idioma, versiones, uso real o prueba, motivo de cierre, turnos        | `[backend]` |
| Turno                   | Su número dentro de la llamada    | Etapas, resultado, tiempo hasta la primera respuesta                  | `[backend]` |
| Etapa                   | Su nombre en español              | Origen (IA, API, app), código, motivo, duración, pantalla, acción     | `[backend]` |
| Problema                | Frase de qué falla y dónde        | Conteo, llamadas afectadas, primera y última vez, versión, estado, PR | `[diseño]`  |
| Versión                 | Servicio, commit corto y fecha    | Éxito, tiempos y problemas nuevos                                     | `[diseño]`  |
| Evaluación              | Versión y fecha de la corrida     | Casos superados y fallidos por grupo                                  | `[diseño]`  |

No hay paciente, usuario, hilo ni texto. La pantalla lo dice en lugar de dejar que se busque.

### Estados

**Resultado de un turno** `[propuesto]`. Se calcula al leer, en el servidor:

| Resultado    | Regla                                                                           | ¿Cuenta como éxito?                      |
| ------------ | ------------------------------------------------------------------------------- | ---------------------------------------- |
| Con fallo    | Alguna etapa suya terminó en un código de fallo, salvo los dos casos siguientes | No, aunque el proxy diga `completed`     |
| Interrumpido | `client_aborted` después de la primera respuesta: la persona siguió hablando    | Fuera del cálculo                        |
| Reemplazado  | `obsolete`: otro turno más reciente lo sustituyó                                | Fuera del cálculo                        |
| Completo     | `answer/completed` sin ningún fallo                                             | Sí                                       |
| Sin cierre   | No hay etapa final, o se perdieron eventos de ese periodo                       | Fuera del cálculo, con su conteo visible |

Un `client_aborted` **antes** de la primera respuesta es un corte y cuenta como fallo.

**Estado de un problema** `[diseño]`:

```mermaid
stateDiagram-v2
  [*] --> Abierto: primer fallo
  Abierto --> EnVerificacion: se despliega el arreglo
  EnVerificacion --> Resuelto: 48 h sin reaparecer
  EnVerificacion --> Abierto: reaparece
  Resuelto --> Regresion: reaparece en una versión posterior
  Regresion --> EnVerificacion: se despliega otro arreglo
```

«Nuevo con esta versión» y «la llamada cruzó un despliegue» son marcas del problema, no estados.

### Permisos

| Permiso         | Puede                                                                             |
| --------------- | --------------------------------------------------------------------------------- |
| `Agents.View`   | Ver las cinco vistas                                                              |
| `Agents.Update` | Además, cambiar el estado de un problema, enlazar un PR y crear un caso de prueba |

### Glosario

Los códigos no se muestran como texto principal. Aparecen en el detalle técnico, porque quien corrige los necesita.

| Código                                                    | En pantalla                                |
| --------------------------------------------------------- | ------------------------------------------ |
| `proxy/client_aborted` antes de responder                 | La llamada se cortó antes de la respuesta  |
| `proxy/timeout`                                           | Vita tardó demasiado                       |
| `proxy/upstream_rejected`, `admission/request_validation` | La orden se rechazó antes de llegar a Vita |
| `admission/obsolete`                                      | Reemplazado por otra orden                 |
| `ui_return/*`                                             | No se aceptó la respuesta de la pantalla   |
| `pilot_context/unavailable`                               | Vita perdió la conexión con la pantalla    |
| `pilot_context` con motivo `decrypt`                      | …porque no pudo leer la sesión             |
| `mounted/timeout`, `*/stale`                              | La pantalla no llegó a cambiar             |
| `consent/*_missing`                                       | Faltaba un permiso del paciente            |
| `gesture/unchanged`                                       | La pantalla no se movió                    |
| `connection/lost`                                         | Se perdió la conexión                      |
| `answer/rejected` con `clinical_guard`                    | Respuesta detenida por seguridad           |
| `capture/lost`                                            | Registros perdidos                         |

## 2. Actores y trabajos

| Prioridad | Quién                   | Trabajo                                                      | Frecuencia        |
| --------- | ----------------------- | ------------------------------------------------------------ | ----------------- |
| 1         | Responsable de producto | «¿Está bien Vita hoy?»                                       | Diaria            |
| 2         | Responsable o QA        | «Alguien dice que su llamada de las 16:02 falló. ¿Qué pasó?» | Varias por semana |
| 3         | Quien corrige           | «¿Qué es lo que más falla y dónde?»                          | Diaria            |
| 4         | Quien despliega         | «¿Esta versión arregló o rompió algo?»                       | Cada despliegue   |
| 5         | QA                      | «¿Qué dice la batería de pruebas de esta versión?»           | Cada versión      |

## 3. Flujos

```mermaid
flowchart TD
  A[Monitoreo · Vita por voz] --> S[Salud<br/>GET health]
  S -->|un número en rojo| P[Problemas filtrados<br/>GET issues]
  S -->|todo bien| F[Fin: 1 paso]
  P --> D[Detalle del problema]
  D -->|abrir una llamada| L[Llamada: cascada<br/>GET sessions/id]
  D -->|Agents.Update| C[Crear caso de prueba]
  D -->|Agents.Update| E[Cambiar estado o enlazar PR<br/>PATCH issues/id]
  A --> B[Llamadas: buscar por hora<br/>GET sessions]
  B --> L
  A --> V[Versiones] -->|problema nuevo| D
  A --> X[Evaluaciones]
  L -->|caducó: 90 días| N[Aviso y volver a Problemas]
  E -->|otra persona lo cambió| R[Recargar y mostrar el estado actual]
```

| Trabajo                    | Pasos desde Monitoreo                                |
| -------------------------- | ---------------------------------------------------- |
| ¿Está bien hoy?            | 1: abrir la pestaña                                  |
| ¿Qué pasó en esa llamada? | 3: pestaña, escribir la hora, elegir la llamada |
| ¿Qué falla más?            | 1: los tres primeros están en Salud; 2 para la lista |
| ¿Rompió algo esta versión? | 2                                                    |

## 4. Diagnóstico de lo actual

- Monitoreo muestra ejecuciones de texto. Una orden de voz rechazada, cortada o sustituida no deja fila, así que no aparece.
- El caso del 15-12-2026 16:02:46Z (despliegue en mitad de una llamada, siete órdenes contestadas solo hablando) figuraba como `completed`.
- Las cinco vistas aprobadas no incluyen cómo **encontrar** una llamada: solo se llega desde un problema. El trabajo 2 quedaba sin camino.

## 5. Decisiones

| # | Asunto | Decisión | Quién |
| --- | --- | --- | --- |
| 1 | Lista de llamadas por hora (`GET sessions`) y versiones (`GET releases`) | Incluidas, con `Agents.View` y paginadas. Buscar por hora es el camino principal | Orquestador, 15-12-2026 |
| 2 | Interrupción del paciente | Si Vita ya respondía, no es fallo y se cuenta aparte. Si se corta antes, es fallo | Orquestador, provisional; informado a Luis |
| 3 | Objetivos | Acción completada, 95 %. Primera respuesta p95, 3 s y límite rojo de 5 s. Llamadas sin corte, 99 % | Orquestador, provisional; informado a Luis |
| 4 | Dónde viven los objetivos | En la configuración de la IA; `health` los devuelve | Orquestador |
| 5 | Mínimo de casos para juzgar un dato | 20. Por debajo, conteo y «Pocos datos» | Este mapa |

### Solo con voz

«Acción completada» mide las órdenes que llegaron a enviar un paso. Por sí sola escondería las que Vita contestó hablando, así que los dos datos van juntos y siempre visibles. Motivos en pantalla:

| Código | En pantalla |
| --- | --- |
| `general` | Respuesta general |
| `capability` | Consulta de datos del paciente |
| `service_fast_path` | Saludo o ayuda sobre Vita |
| `catalog_rule`, `structured_classifier`, `continuity`, `explicit` | Respondió un especialista |
| `clarification` | Vita pidió aclarar |
| `other` | Otro motivo |

Sospechosa: «Pudo ser una orden que Vita no reconoció». Se revisa; no cuenta como fallo.

## 6. Contratos de pantalla

Comunes a las cinco vistas:

- **Buscar una llamada por hora** está siempre visible en la cabecera de la pestaña. Lleva a Llamadas con las más cercanas a esa hora.
- **Navegación interna:** Salud, Problemas, Llamadas, Versiones, Evaluaciones. La vista, los filtros y la llamada abierta viven en la URL, para compartir un enlace y para que funcione «Atrás».
- **Filtros:** periodo (hoy, 7, 30 y 90 días) y uso (real, pruebas, todo). Por defecto, hoy y uso real.
- **Horas** en la zona del navegador, con la zona escrita.
- **Sin permiso:** «No tienes acceso a Monitoreo. Pide el permiso de ver agentes a quien administra el ERP.» No se llama a la API.
- **Registro apagado:** «El registro de voz está apagado en este entorno.» No se confunde con un periodo sin llamadas.
- **Error:** «No pudimos cargar los datos de voz», con «Reintentar». Cada bloque falla por separado.
- **Cargando:** esqueleto con la forma final. Al refrescar, los datos anteriores siguen visibles.

### Salud

- **Propósito:** saber de un vistazo si Vita por voz funciona. **Acción primaria:** abrir el problema que más pesa.

| Dato                                                                                       | Origen        | Jerarquía | Formato                                                                 |
| ------------------------------------------------------------------------------------------ | ------------- | --------- | ----------------------------------------------------------------------- |
| Órdenes con la acción completada | `[diseño]` | Héroe | Porcentaje, «412 de 430 órdenes», objetivo (95 %) y diferencia con el periodo anterior |
| Órdenes resueltas solo con voz | `[diseño]` | Héroe | «9 de 14 turnos», desglose por motivo en lenguaje claro y diferencia con el periodo anterior. Enlace a las sospechosas: «4 por revisar» |
| Recorrido de la orden: recibida, admitida, respondida, pantalla movida, tarjeta confirmada | `[propuesto]` | Héroe     | Embudo con cuántas siguen y dónde se pierden                            |
| Primera respuesta, p50 y p95 | `[diseño]` | Soporte | Segundos con un decimal, objetivo, límite rojo y diferencia con el periodo anterior |
| Llamadas sin corte | `[diseño]` | Soporte | Porcentaje, objetivo (99 %) y diferencia |
| Interrupciones y órdenes reemplazadas | `[diseño]` | Detalle | Conteo aparte, sin juicio |
| Tres problemas con más llamadas afectadas                                                  | `[diseño]`    | Soporte   | Frase, conteo y enlace                                                  |
| Registros perdidos                                                                         | `[diseño]`    | Detalle   | Solo si hay: «Faltan 37 registros. Los totales pueden quedarse cortos.» |

- **Momento visual:** el recorrido de la orden. Enseña en qué tramo se pierden las órdenes y cada tramo abre Problemas con ese filtro. La entrada animada se omite con movimiento reducido.
- **Vacío:** «Sin llamadas en este periodo», con «Ver 7 días».
- **Pocos datos:** menos de 20 turnos muestra conteos, sin p95 ni diferencias.

### Problemas

- **Propósito:** decidir qué arreglar primero. **Acción primaria:** abrir un problema.
- **Orden:** regresiones, después llamadas afectadas.

| Dato                                                  | Jerarquía | Formato                                                                                                        |
| ----------------------------------------------------- | --------- | -------------------------------------------------------------------------------------------------------------- |
| Qué falla y dónde                                     | Héroe     | «La pantalla no llegó a cambiar · Vitales»                                                                     |
| Llamadas afectadas y veces                            | Soporte   | «12 llamadas · 31 veces»                                                                                       |
| Tendencia                                             | Soporte   | Barras por día                                                                                                 |
| Estado y marcas                                       | Soporte   | Etiqueta con texto: Abierto, En verificación, Resuelto, Regresión, Nuevo con esta versión, Cruzó un despliegue |
| Primera y última vez, código, motivo, idioma y acción | Detalle   | Panel del problema                                                                                             |

| Estado del problema | Con `Agents.Update`                                               | Solo `Agents.View` |
| ------------------- | ----------------------------------------------------------------- | ------------------ |
| Abierto, Regresión  | Crear caso de prueba (primaria), enlazar PR, pasar a verificación | Ver llamadas       |
| En verificación     | Enlazar PR, reabrir. Muestra cuánto falta de las 48 h             | Ver llamadas       |
| Resuelto            | Reabrir                                                           | Ver llamadas       |

- **Vacío:** «Ningún fallo en este periodo», con el número de turnos revisados, para distinguirlo de la falta de datos.
- **Sin resultados por filtros:** «Ningún problema con estos filtros», con «Quitar filtros».

### Llamadas

- **Propósito:** entender una llamada concreta. **Acción primaria:** abrir una llamada.
- **Lista:** hora, duración, turnos, resultado, idioma y versión. Filtros de día y de «solo con fallos». `[propuesto]`
- **Aviso fijo:** «Por privacidad no se guarda quién llamó ni qué dijo. Busca por la hora.»

Dentro de una llamada:

| Dato              | Jerarquía | Formato                                                                         |
| ----------------- | --------- | ------------------------------------------------------------------------------- |
| Conclusión        | Héroe     | «Falló el turno 4: Vita perdió la conexión con la pantalla»                     |
| Cascada por turno | Héroe     | Una fila por etapa con su duración; el fallo lleva icono y texto, no solo color |
| Versiones en uso  | Soporte   | Si cambió durante la llamada, línea en la hora del despliegue                   |
| Código y motivo   | Detalle   | Al abrir la etapa                                                               |

- **Turno asignado:** los eventos de API y app sin número de turno se marcan «turno aproximado».
- **Accesibilidad:** la cascada tiene una tabla equivalente y se recorre con teclado.
- **Caducada:** «Esta llamada ya no está. Los registros se borran a los 90 días.», con «Ver llamadas recientes».

### Versiones

- **Propósito:** saber si un despliegue mejoró o empeoró algo. **Acción primaria:** abrir un problema nuevo de esa versión.
- **Datos:** servicio, commit corto, fecha, turnos, éxito y primera respuesta frente a la versión anterior, problemas nuevos, regresiones y llamadas que cruzaron el despliegue.
- **Sin versión:** «Versión sin identificar», cuando el despliegue no fijó su commit (tarea 2.3).

### Evaluaciones

- **Propósito:** ver qué dice la batería de pruebas de cada versión. **Acción primaria:** abrir los casos fallidos.
- **Datos:** versión, fecha, superados del total, por grupo, y diferencia con la corrida anterior. Los casos son sintéticos, así que sí muestran su frase.
- **Vacío:** «Esta versión todavía no tiene una corrida.»

### Errores de negocio

| Respuesta                  | Copy                                            | Acción                   |
| -------------------------- | ----------------------------------------------- | ------------------------ |
| 403                        | No tienes acceso a Monitoreo                    | A quién pedirlo          |
| 404 en una llamada         | Esta llamada ya no está                         | Ver llamadas recientes   |
| `enabled: false` en Salud | El registro de voz está apagado en este entorno | Ninguna |
| 409 al cambiar un problema | Otra persona cambió este problema               | Muestra el estado actual |
| 5xx o sin conexión         | No pudimos cargar los datos de voz              | Reintentar               |

## 7. Contrato de API que necesitan estas pantallas

Base: `api/v1/agents/voice-monitoring`. Todas aceptan `from`, `to` y `usage` (`real`, `qa`, `all`).

| Ruta                | Cambio frente a `design.md`                                                                                                                                |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET health` | Resultado de los turnos, conteo por tramo, periodo anterior, objetivos de la configuración y `enabled` |
| `GET issues`        | Sin cambio. Cada problema lleva hasta cinco llamadas recientes, sus marcas y la versión que lo trajo                                                       |
| `GET sessions` | Añadida al diseño. Paginada; con `around` ordena por cercanía a esa hora; filtro de fallos |
| `GET sessions/{id}` | Añadir la conclusión como código (turno y etapa del primer fallo) y si el turno es asignado                                                                |
| `GET releases` | Añadida al diseño. Paginada, por servicio |
| `GET evaluations`   | Sin cambio                                                                                                                                                 |
| `PATCH issues/{id}` | Añadir la revisión leída, para responder 409 si cambió                                                                                                     |

Con el interruptor apagado, `health` responde 200 con `enabled: false`, para distinguirlo de un periodo sin llamadas.

El resultado del turno y la conclusión se calculan en el servidor. El ERP solo traduce códigos, con la misma copia del catálogo y su prueba de paridad.
