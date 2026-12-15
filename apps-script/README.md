# Automatización CISAM — Paquete 0

Código de Google Apps Script para gestionar altas y propuestas de modificación del repositorio CISAM. No modifica la aplicación web pública ni añade columnas auxiliares a `Respuestas de formulario 1`.

## Archivos

- `CisamSchema.gs`: nombres canónicos, encabezados, mapeo explícito Forms → `INICIATIVAS` y utilidades puras.
- `Config.gs`: acceso a los servicios de Apps Script y utilidades de escritura en Sheets.
- `Setup.gs`: configuración idempotente del formulario, hojas administrativas, selector y activadores.
- `FormSubmit.gs`: altas y registro de solicitudes de cambio.
- `ReviewWorkflow.gs`: menú `CISAM`, resolución de nuevas iniciativas, aprobación o rechazo de solicitudes de cambio e historial.
- `CommitteeDecisionPlans.gs`: reglas de las cuatro decisiones, compartibles con el futuro backend REST.
- `Audit.gs`: comprobaciones no destructivas e idempotencia de la configuración.

`CommitteeOperationJournal.gs`, `CommitteeRestSnapshot.gs`, `CommitteeRestWrite.gs` y `CommitteeRestService.gs` son piezas locales de la fase 1; aún no forman parte del proyecto de producción ni deben copiarse al menú sin completar su integración. El proyecto aislado utilizará además `probes/Phase1CommitteeFixture.gs` para crear una copia ficticia y un registro privado separados.

## Requisitos previos

1. Trabajar primero con copias del formulario y del libro.
2. Abrir la copia del libro y entrar en **Extensiones → Apps Script**.
3. Crear en el proyecto los siete archivos `.gs` del paquete principal anteriores y copiar su contenido, una vez superadas las pruebas en copia.
4. En **Configuración del proyecto**, establecer la zona horaria `Europe/Madrid`.
5. En **Servicios**, añadir **Google Sheets API**. Si Google lo solicita, habilitar también Google Sheets API en el proyecto de Google Cloud asociado. Este servicio se usa para que las escrituras que afectan a varias hojas se apliquen juntas mediante `spreadsheets.batchUpdate`.

No se necesitan credenciales, claves API, npm ni dependencias de terceros.

Si el proyecto existente reúne el código en un solo `Código.gs`, integre los siete bloques principales sin duplicar `CISAM_CFG`, `onOpen` ni las funciones existentes. La separación de `CisamSchema.gs` y `CommitteeDecisionPlans.gs` es parte del refactor local de fase 1; no instale solo `Config.gs` o `ReviewWorkflow.gs` nuevos sobre el código anterior. No hace falta reinstalar los activadores al actualizar únicamente las reglas del menú.

## Instalación en la copia de pruebas

1. Ejecute `inicializarConfiguracionCisam` desde Apps Script.
2. Autorice los permisos solicitados.
3. Cuando aparezca el diálogo, pegue la URL de edición de la copia del formulario.
4. Ejecute `vincularFormularioAlLibroConfigurado` **solo después de comprobar que ambos identificadores corresponden a las copias**. Google Forms puede crear una nueva pestaña de respuestas; el procesador utiliza el evento del formulario y no depende de la posición de esa pestaña.
5. Vuelva a ejecutar `configurarPaquete0` si la vinculación ha creado o renombrado pestañas.
6. Recargue el libro para mostrar el menú `CISAM`.
7. Ejecute `probarIdempotenciaConfiguracion` y después `comprobarConfiguracion`.

Los identificadores se guardan en propiedades del script:

- `CISAM_SPREADSHEET_ID`
- `CISAM_FORM_ID`
- identificadores de los elementos gestionados, con prefijo `CISAM_FORM_ITEM_`

## Activadores instalados

`configurarPaquete0` conserva una sola instancia de cada activador:

- `procesarEnvioFormulario`: al enviar el formulario, instalado sobre Google Forms.
- `alEditarIniciativas`: al editar `INICIATIVAS`, instalado sobre Google Sheets.
- `actualizarSelectorIniciativas`: diario, alrededor de las 04:00 en la zona horaria del proyecto.

Todos se ejecutan con la cuenta que ejecuta la configuración. Esa cuenta debe mantener acceso de edición al formulario y al libro.

## Hojas administrativas

### `REGISTRO_PROCESAMIENTO`

1. ID único de respuesta de Google Forms
2. Fecha de procesamiento
3. Tipo de solicitud
4. ID CISAM o ID de solicitud
5. Resultado
6. Mensaje de error

`ALTA_OK`, `CAMBIO_OK` y `ARCHIVO_OK` bloquean el reprocesamiento. Una fila `ERROR` conserva el diagnóstico y permite reintentar la respuesta.

### `SOLICITUDES_CAMBIO`

Contiene los ocho campos de identificación y contexto solicitados; después, 18 columnas `Propuesta — …`, una por cada campo público modificable de B:S; y termina con:

1. Estado de la solicitud
2. Validación
3. Fecha de revisión
4. Revisor
5. Motivo o comentarios de resolución
6. Tipo de solicitud

El formulario ofrece una tercera ruta, **Solicitar el archivo de una iniciativa**. Muestra un selector propio con las mismas iniciativas aprobadas y publicadas que la ruta de modificación, más un motivo obligatorio. La respuesta entra en `SOLICITUDES_CAMBIO` como `Pendiente`, identificada en `Tipo de solicitud`; no archiva nada al enviarse. Las filas anteriores con esta columna vacía se interpretan como solicitudes de modificación. La configuración solo añade la columna al final cuando reconoce exactamente el esquema anterior.

`Validación` señala como `BLOQUEADA` una solicitud con un campo marcado sin propuesta. El flujo de aprobación vuelve a comprobarlo y no depende únicamente de esta marca.

### `HISTORIAL_CAMBIOS`

1. ID de cambio (`HIST-000001`, etc.)
2. ID de solicitud
3. ID CISAM
4. Fecha de aplicación
5. Revisor
6. Campo
7. Valor anterior
8. Valor nuevo

Se registra una fila por campo cuyo valor cambia realmente.

## Flujo de revisión

### Nuevas iniciativas

Una nueva iniciativa entra en `INICIATIVAS` como `Pendiente` y `Publicar = No`. Seleccione una celda de su fila en esa hoja y use el menú `CISAM`:

- **Aprobar y publicar iniciativa seleccionada** acepta una iniciativa `Pendiente`/`No` o `Archivada`/`No` y establece `Estado = Aprobada` y `Publicar = Sí`. Esto permite reactivar una iniciativa archivada.
- **Archivar iniciativa seleccionada** acepta una iniciativa `Pendiente`/`No` o `Aprobada`/`Sí`, establece `Estado = Archivada` y `Publicar = No`, y exige un motivo. Si ya estaba publicada, deja de aparecer en `Publicación`, en la web tras actualizarse el CSV y en el selector de cambios.

Ambas acciones comprueban que el ID es único, que la fila mantiene un estado permitido y que tiene universidad y nombre. Piden confirmación, identifican al revisor y registran fecha y observaciones en `INICIATIVAS`; las observaciones anteriores se conservan. Las cinco escrituras se envían juntas a Google Sheets. Después se actualiza el selector del formulario; si esto falla, el activador diario vuelve a intentarlo. Una iniciativa aprobada y publicable aparece en `Publicación` según la fórmula existente. Una archivada queda fuera de `Publicación` y del selector de cambios.

La columna `Estado` no es un botón: cambiarla manualmente no ejecuta estas acciones. Si se protege la hoja, las cuentas revisoras deben conservar permiso de escritura en ella para poder utilizar el menú.

### Solicitudes de cambio

En `SOLICITUDES_CAMBIO`, seleccione una celda de la fila y use el menú `CISAM`:

- **Aprobar solicitud seleccionada** confirma la operación, identifica al revisor, comprueba propuestas, interpreta `[ELIMINAR]`, actualiza exclusivamente los campos marcados, conserva ID/Estado/Publicar, actualiza `Fecha_última_revisión` y crea el historial.
- **Rechazar solicitud seleccionada** exige motivo e identidad del revisor y no modifica `INICIATIVAS`.

Las escrituras de una aprobación se envían en una única petición atómica a Google Sheets. La actualización posterior del selector pertenece a Google Forms y no puede formar parte de la misma transacción; si falla, el activador diario actúa como respaldo.

Una **solicitud de archivo** se revisa en la misma hoja. Al aprobarla, el sistema vuelve a comprobar que la iniciativa sigue `Aprobada/Sí`, registra la decisión y deja `Estado = Archivada`, `Publicar = No`; el motivo solicitado queda en las observaciones de revisión. Al rechazarla, solo cambia el estado de la solicitud y la iniciativa permanece igual. Ninguno de estos dos resultados genera filas de cambios de campos en `HISTORIAL_CAMBIOS`; la decisión queda identificada en la solicitud y, para la interfaz, en el registro privado de operaciones.

## Pruebas obligatorias en las copias

No pruebe altas o modificaciones con el formulario original.

1. **Estado inicial**
   - `comprobarConfiguracion` debe indicar 72 ID únicos, máximo 72, 72 filas publicables y 72 filas en `Publicación`.
   - `Publicación` debe terminar en S y su fórmula debe conservar `Aprobada` + `Sí` y las tres transformaciones multirrespuesta.
2. **Idempotencia de configuración**
   - Ejecute `probarIdempotenciaConfiguracion`.
   - El número de preguntas, hojas y activadores debe ser idéntico en ambas ejecuciones.
3. **Alta**
   - Envíe el formulario publicado de la copia con `Registrar una nueva iniciativa`.
   - Compruebe `CISAM-073`, `Pendiente`, `No`, fecha de alta y tres campos valencianos.
   - Compruebe que no aparece en `Publicación`.
   - Para probar un reintento real, vuelva a invocar manualmente `procesarEnvioFormulario` desde una función temporal que recupere la misma `FormResponse`; no use `FormResponse.submit()`, porque Google no dispara activadores instalables con envíos creados por script. El ID no debe duplicarse.
4. **Modificación**
   - Envíe una solicitud sobre `CISAM-012`.
   - Compruebe que `INICIATIVAS` no cambia y que se crea `CAMBIO-0001` pendiente.
   - Apruebe una solicitud con dos campos, uno con `[ELIMINAR]`; verifique solo esos campos, fecha e historial.
   - Intente aprobarla otra vez: debe bloquearse.
   - Rechace otra solicitud y verifique que la iniciativa permanece intacta.
5. **Selector**
   - Compare su número de opciones con las filas `Aprobada` + `Sí`.
   - Cambie nombre o universidad en una solicitud de prueba, apruébela y compruebe el texto del desplegable.
6. **Revisión de nuevas iniciativas**
   - Apruebe y publique una iniciativa `Pendiente`/`No` en la copia; compruebe `Aprobada`/`Sí`, revisor, fecha, `Publicación` y selector.
   - Archive otra iniciativa `Pendiente`/`No` con motivo; compruebe `Archivada`/`No` y que no aparece en `Publicación` ni en el selector.
   - Archive una iniciativa de prueba `Aprobada`/`Sí` con motivo; compruebe que desaparece de `Publicación` y del selector, que se conservan las observaciones previas y que la ficha deja de mostrarse al recargar la web que consume el CSV de pruebas.
   - Vuelva a aprobar y publicar la iniciativa archivada; compruebe `Aprobada`/`Sí`, las observaciones anteriores y su reaparición en `Publicación` y en el selector.
   - Intente aprobar una iniciativa ya `Aprobada`/`Sí` o archivar una `Archivada`/`No`: deben bloquearse.

Registre evidencia de cada prueba antes de configurar el proyecto de producción.

La lógica de resolución de nuevas iniciativas también puede comprobarse localmente con `node apps-script/tests/review-initiatives.test.js` desde la raíz del repositorio. Esta prueba no sustituye las pruebas integrales en las copias de Google Forms y Google Sheets.

## Paso a producción

Después de superar todas las pruebas:

1. Abra Apps Script desde el libro original.
2. Copie los mismos siete archivos del paquete principal, solo después de validar esta versión en una copia.
3. Habilite Google Sheets API.
4. Ejecute `inicializarConfiguracionCisam` y pegue la URL del formulario original.
5. **No ejecute `vincularFormularioAlLibroConfigurado` si el formulario original ya está vinculado al libro correcto.**
6. Ejecute `comprobarConfiguracion` antes de aceptar respuestas.
7. Confirme en Apps Script → Activadores que la cuenta propietaria y los tres activadores son los esperados.

## Limitaciones conocidas

- Los activadores instalables siempre se ejecutan como la cuenta que los creó; otra cuenta no puede ver ni administrar esos activadores.
- Google puede no facilitar el correo del revisor. En ese caso, el menú solicita un nombre obligatorio.
- Los cambios realizados por API o por Apps Script no disparan `onEdit`; por eso la aprobación sincroniza directamente el selector y existe un respaldo diario.
- Google Forms y Google Sheets no comparten una transacción. Las filas de Sheets se actualizan atómicamente; la sincronización del selector se ejecuta inmediatamente después y se reintenta diariamente si falla.
- `FormResponse.submit()` no activa un activador instalable de envío. Las pruebas integrales deben hacerse desde el formulario publicado de la copia.
- Al cambiar el destino de respuestas de una copia del formulario, Google puede crear otra pestaña de respuestas. No añada columnas auxiliares a ninguna pestaña de respuestas.
# Detección automática de propuestas

`activarDeteccionAutomaticaCampos()` es una migración limitada, sin ejecutar
`configurarPaquete0`, modificar filas existentes ni instalar activadores.
Se debe desplegar primero `FormSubmit.gs` y `Setup.gs`. La migración guarda una
fecha de corte idempotente en `CISAM_AUTO_FIELDS_FROM` y retira la pregunta de
selección del recorrido visible, conservándola opcional en una sección histórica
inaccesible tras los puntos de envío. No se elimina físicamente para conservar
sus respuestas históricas en Forms.

Las respuestas posteriores al corte deducen los campos de los `MOD —` no vacíos;
las anteriores mantienen la selección explícita. Las solicitudes ya almacenadas
no se recalculan. La columna administrativa de campos se mantiene para que la
revisión siga usando el mismo contrato. Una respuesta sin propuestas se registra
como error, sin crear una solicitud. `[ELIMINAR]` permite vaciar y no puede
combinarse con opciones adicionales. Las casillas sustituyen el conjunto completo.
