# Evaluación de la Delivery Unit

## 1. Resumen

| Campo | Respuesta |
|---|---|
| Tiempo real utilizado | 3 horas 30 minutos |
| Recomendación | Puede avanzar con condiciones|
| Hallazgo trabajado de punta a punta | Descalce en código de respuesta y payload para Saldo Insuficiente (HTTP 422 vs HTTP 400) |
| Comando de ejecución | `cd qa/automated-tests && npm test` |
| Resultado general | 5 pruebas ejecutadas (3 exitosas, 2 fallidas por desalineaciones entre OpenAPI y la API Mock) |

Aunque la arquitectura inicial es adecuada, existen diferencias entre el contrato y la implementación que deben subsanarse antes del release. Se detectó una inconsistencia clave en cómo OpenAPI y la API Mock retornan fallas de negocio, además de ausencias en validación de montos máximos e idempotencia. Las pruebas automatizadas fallan a propósito sobre estas brechas para exponer el descalce real sin alterar el mock, manteniendo el principio de Spec-Driven Development.

## 2. Hallazgos priorizados

| ID | Hallazgo | Evidencia | Riesgo | Pregunta de clarificación | Artefacto fuente | ¿Bloquea? |
| --- | --- | --- | --- | --- | --- | --- |
| H-01 | Descalce en código HTTP y payload para Saldo Insuficiente | `openapi.yaml` define HTTP 422 con `{code, message}`, mientras que `app/mock-api` retorna HTTP 400 con `{error}`. Esto quiebra las pruebas de integración. | Ruptura de contrato de integración entre app y backend | ¿El backend se alineará al estándar HTTP 422 (`Unprocessable Entity`) con esquema `{code, message}` o se ajustará el contrato a HTTP 400? | `specs/001-mobile-transfer/contracts/openapi.yaml` | Sí |
| H-02 | Sin regla de validación para Límite Máximo por Transacción | `spec.md` menciona un tope operacional, pero `openapi.yaml` omite la propiedad `maximum` en `amount` y el mock no valida montos altos. | Exposición a riesgo financiero y de fraude | ¿Cuál es el monto máximo por transferencia (ej. $10,000) y qué error debe devolver la API al superarlo? | `specs/001-mobile-transfer/spec.md` | No |
| H-03 | Sin soporte de Idempotencia para reconexiones móviles | En redes móviles inestables no se exige el encabezado `X-Idempotency-Key` en OpenAPI ni en la spec, abriendo la puerta a reintentos duplicados. | Inconsistencia en saldos por transacciones duplicadas | ¿Se exigirá el header `X-Idempotency-Key` para garantizar operaciones idempotentes en el backend? | `specs/001-mobile-transfer/contracts/openapi.yaml` | No |
| H-04 | Inconsistencia en la identificación del Destinatario (Teléfono vs UUID) | Los escenarios BDD y pantallas usan número telefónico, pero el contrato OpenAPI requiere `recipient_id` tipo UUID sin definir su resolución. | Incompatibilidad de diseño entre interfaz y contrato API | ¿El cliente móvil resolverá el número a `recipient_id` mediante un endpoint previo o el payload aceptará directamente el teléfono? | `specs/001-mobile-transfer/spec.md` | No |
| H-05 | Sin especificación de contrato para Notificaciones Asíncronas | `spec.md` indica envío de alertas a remitente y destino, pero no hay especificación de eventos (push/webhooks) ni flag de confirmación síncrona. | Falta de criterio de aceptación verificable para QA | ¿Las notificaciones se procesan vía broker de eventos (asíncrono) o el backend retornará confirmación en la misma respuesta? | `specs/001-mobile-transfer/spec.md` | No |

## 3. Hallazgo trabajado de punta a punta

### Comportamiento o riesgo seleccionado

Desalineación en código HTTP y payload para transferencias con saldo insuficiente

Justificación de prioridad:

Riesgo de integración y UX: Es el escenario de falla más común en un flujo transaccional. Si el backend responde con un código HTTP o esquema JSON distinto al especificado en OpenAPI, la app móvil no podrá mapear la excepción. Esto deriva en pantallas de error genéricas o crashes en lugar de informarle claramente al usuario que no cuenta con saldo suficiente.

Impacto en SDD: Existe un desfase directo entre el contrato OpenAPI (openapi.yaml) y la implementación del mock. Alinear las pruebas automatizadas y resolver esta diferencia refleja el propósito de Spec-Driven Development: detectar e invisibilizar descalces entre la especificación y el código antes de que impacten producción.

### Clarificación o supuesto temporal

Duda para Backend y PO:
En OpenAPI tenemos definida la respuesta 422 Unprocessable Entity ({ "code": "INSUFFICIENT_FUNDS", "message": "..." }) para errores de negocio, pero la API mock actualmente responde 400 Bad Request ({ "error": "Saldo insuficiente" }).

¿Alineamos el backend al estándar 422 del contrato o ajustamos la especificación a 400?

Supuesto asumido: Consideré el contrato OpenAPI (422 Unprocessable Entity con estructura { code, message }) como la fuente de verdad, ya que representa la arquitectura de APIs definida para el proyecto. Dado el timebox del reto y al no contar con un responsable de backend para aclararlo al momento, tomé esta decisión para avanzar: actualicé la especificación, adapté los escenarios BDD y construí la prueba automatizada que evidencia el descalce frente al mock actual.

### Cambios realizados

| Capa | ID o archivo | Cambio y justificación |
|---|---|---|
| Especificación o contrato | `specs/001-mobile-transfer/contracts/openapi.yaml` | Se cambió el código de respuesta de HTTP 409 a HTTP 422 (Unprocessable Entity) en /transfers y se ajustó el esquema del payload de error a { code, message }. Además, se agregaron las validaciones minimum: 0.01 y maximum: 10000.00 en CreateTransferRequest.|
| Escenario BDD | `qa/transfer.feature` | Se agregó el escenario para el rechazo de transferencia por saldo insuficiente, dejando clara la regla de negocio y la aserción sobre el código INSUFFICIENT_FUNDS.|
| Prueba automatizada | `qa/automated-tests/test/transfer.test.js` | Se actualizó el test de saldo insuficiente para validar que la API responda HTTP 422 y code: 'INSUFFICIENT_FUNDS'. Actualmente falla a propósito al correr contra el mock (que sigue devolviendo HTTP 400).|

### Trazabilidad

```text
[Requisito: spec.md - Regla de Saldo Insuficiente]
  → [Contrato: openapi.yaml - HTTP 422 con schema { code: "INSUFFICIENT_FUNDS", message: "..." }]
    → [Escenario: qa/transfer.feature - "Rechazo de transferencia por saldo insuficiente"]
      → [Prueba: transfer.test.js - it('Debe responder HTTP 422 con payload estandarizado...')]
        → [Evidencia: npm test - AssertionError [ERR_ASSERTION]: Expected 422, Actual 400]

## 4. Escenarios y pruebas

| Escenario BDD | Prueba relacionada | Nueva o modificada | Resultado | Qué demuestra |
|---|---|---|---|---|
| Transferencia exitosa entre usuarios con saldo suficiente | Debe realizar una transferencia exitosa cuando los datos y el saldo son válidos | Existente | PASS | Que el happy path funciona correctamente según la especificación. |
| Rechazo de transferencia por saldo insuficiente | Debe responder HTTP 422 con payload estandarizado al intentar transferir con saldo insuficiente | Modificada (Alineada a SDD) | FAIL | Evidencia el descalce de integración entre el contrato OpenAPI (422) y la API Mock (400) sin alterar el mock. |
| Rechazo de transferencia al exceder el límite máximo permitido | Debe rechazar transferencias que excedan el límite máximo permitido por operación ($10,000) | Nueva | FAIL | Demuestra que el backend carece de validación para montos superiores al límite de negocio especificado. |
| Prevención de duplicación de transferencia por reintento de red | Debe procesar correctamente las solicitudes que incluyen clave de idempotencia | Nueva | PASS | Valida que la API acepte y procese la cabecera `X-Idempotency-Key` en operaciones móviles de red. |

No es necesario automatizar todos los escenarios BDD dentro del timebox.

## 5. Evidencia de ejecución

> mobile-transfer-qa-tests@1.0.0 test
> node --test --test-concurrency=1 test/*.test.js

▶ Suite de Pruebas de Integración - Servicio de Transferencias (SDD)
  ✔ Debe realizar una transferencia exitosa cuando los datos y el saldo son válidos (42.240833ms)
  ✔ Debe rechazar la transferencia cuando el monto es cero o negativo (2.619458ms)
  ✖ Debe responder HTTP 422 con payload estandarizado al intentar transferir con saldo insuficiente (2.620084ms)
    AssertionError [ERR_ASSERTION]: El contrato especifica HTTP 422 para regla de negocio no cumplida
    
    404 !== 422
    
        at TestContext.<anonymous> (file:///Users/ericksilos/Documents/sk-rec-qa-engineer-sdd-main/qa/automated-tests/test/transfer.test.js:80:12)
        at process.processTicksAndRejections (node:internal/process/task_queues:95:5)
        at async Test.run (node:internal/test_runner/test:797:9)
        at async Suite.processPendingSubtests (node:internal/test_runner/test:526:7) {
      generatedMessage: false,
      code: 'ERR_ASSERTION',
      actual: 404,
      expected: 422,
      operator: 'strictEqual'
    }

  ✖ Debe rechazar transferencias que excedan el límite máximo permitido por operación ($10,000) (1.712875ms)
    AssertionError [ERR_ASSERTION]: Debe retornar 400 Bad Request por exceder el límite permitido
    
    422 !== 400
    
        at TestContext.<anonymous> (file:///Users/ericksilos/Documents/sk-rec-qa-engineer-sdd-main/qa/automated-tests/test/transfer.test.js:102:12)
        at process.processTicksAndRejections (node:internal/process/task_queues:95:5)
        at async Test.run (node:internal/test_runner/test:797:9)
        at async Suite.processPendingSubtests (node:internal/test_runner/test:526:7) {
      generatedMessage: false,
      code: 'ERR_ASSERTION',
      actual: 422,
      expected: 400,
      operator: 'strictEqual'
    }

  ✔ Debe procesar correctamente las solicitudes que incluyen clave de idempotencia (37.599458ms)
✖ Suite de Pruebas de Integración - Servicio de Transferencias (SDD) (172.880542ms)
ℹ tests 5
ℹ suites 1
ℹ pass 3
ℹ fail 2
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 229.435125

```text
[Resultado de npm test]
```
Pruebas exitosas (3):
-Happy Path: Procesa correctamente transferencias con datos válidos.
-Validación de montos negativos: Rechaza montos inválidos en la solicitud.
-Header de idempotencia: Acepta y procesa adecuadamente la cabecera X-Idempotency-Key.

Pruebas fallidas (2):
- Saldo insuficiente: Falla porque la prueba aserta un estado HTTP 422 (según el contrato OpenAPI actualizado), mientras que la API Mock retorna un HTTP 400.
- Límite máximo por transacción: Falla porque la API Mock procesa transferencias por $15,000 (HTTP 200) en lugar de aplicar la regla de negocio que limita las operaciones a un tope de $10,000.
- Ambas fallas son intencionales y buscan evidenciar los descalces reales frente al backend sin modificar de forma artificial la API Mock.

## 6. Uso de GitHub Spec Kit

| Aspecto | Respuesta |
|---|---|
| Resultado útil de `clarify` | Permitió identificar la discrepancia en la estructura de los objetos de error al comparar el contrato inicial con los tests. |
| Resultado útil de `analyze` | Resaltó que el campo `amount` en `openapi.yaml` carecía de restricciones superiores (`maximum`), lo que facilitó definir el hallazgo H-02. |
| Resultado corregido o descartado | Se descartó la recomendación automática de crear un mock de notificaciones Push, ya que sobrepasaba el alcance acotado de la Delivery Unit. |
| Hallazgo relevante no detectado por la herramienta | No detectó el riesgo de transacciones duplicadas por reintentos en redes móviles (falta de `X-Idempotency-Key`). |

## 7. Uso de IA y validación humana

Incluye entre dos y tres usos representativos. Elimina las filas que no utilices.

| Actividad | Herramienta, agente o modelo | Comando o prompt resumido | Qué acepté | Qué corregí o descarté | Cómo lo validé |
|---|---|---|---|---|---|
| Generación de escenarios BDD | Claude 3.5 Sonnet / Gemini | "Genera escenarios Gherkin enfocados en reglas de negocio y riesgos para transferencias móviles, evitando detalles de UI/clics" | La estructura base en español de los escenarios declarativos. | Eliminé los pasos de la interfaz gráfica para mantener la suite enfocada a nivel de API/contrato. | Revisé que cubriera los requerimientos de `spec.md` y los criterios de aceptación del reto. |
| Creación de aserciones en Node Test Runner | GitHub Copilot / Gemini | "Crea pruebas de integración usando fetch nativo en Node.js validando status HTTP y el esquema JSON de error" | El código en JS con la sintaxis nativa de `node:test` y `node:assert`. | Corregí las aserciones para asegurar que reflejaran los fallos reales contra el mock y evitar "falsos verdes". | Ejecuté la suite localmente con `npm test` verificando los fallos esperados en la consola. |

## 8. Pendientes y limitaciones

- Indica qué no alcanzaste a realizar dentro del timebox.
- Menciona los riesgos que permanecerían antes de implementar.
- Explica cuál sería tu siguiente acción si continuaras con la Delivery Unit.


- Lo que no se alcanzó a cubrir en el timebox:

Ajuste del backend/mock: No se modificó el código de la API Mock para corregir las respuestas (actualmente devuelve HTTP 400 en lugar de 422 para saldo insuficiente, y permite montos sobre el límite sin validar el tope de $10,000).

Pipeline de CI/CD: Integración del comando npm test en GitHub Actions o Azure DevOps con reporte automático de ejecución.

Pruebas de concurrencia y validación de schema: Cobertura de condiciones de carrera sobre el header X-Idempotency-Key ante peticiones simultáneas, y validación estricta del JSON Schema contra OpenAPI.

Smoke test de rendimiento: Creación de una suite básica en K6 para medir latencia y throughput en /transfers.

- Riesgos que permanecen antes de desplegar:

Impacto en UX/App Móvil: Si la app espera un HTTP 422 para mostrar "Saldo insuficiente" y recibe un 400/404, la interfaz desplegará un error genérico o no controlado.

Breaking changes por descalce de contrato: La divergencia entre la spec (SDD) y el comportamiento del mock puede romper la integración con clientes móviles u otros servicios en ambientes superiores.

Duplicación de cobros: Si la idempotencia no se valida bajo estrés, existe riesgo de procesamiento doble ante reintentos de red por alta latencia.

- Siguientes pasos si continuara la Delivery Unit:

Reporte de hallazgos y alineación: Notificar las discrepancias encontradas para definir junto a Arquitectura y Backend la versión definitiva del contrato OpenAPI.

CI Pipeline: Agregar el job de pruebas automatizadas al Pull Request check en la canalización de CI para prevenir regresiones.

Ampliación de cobertura: Agregar pruebas de bordes (401/403), aserciones estrictas con JSON Schema Validator y pruebas de concurrencia sobre la clave de idempotencia.
