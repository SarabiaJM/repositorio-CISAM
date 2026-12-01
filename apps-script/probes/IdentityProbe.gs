/**
 * Prueba aislada de identidad para la fase 0.
 * Crear un proyecto Apps Script independiente; desplegar como aplicación web
 * «Ejecutar como usuario que accede» y acceso «Cualquier usuario con cuenta Google».
 * No vincular este proyecto a la hoja ni añadir permisos de Drive/Sheets.
 */
function doGet() {
  const email = Session.getActiveUser().getEmail();
  const result = {
    emailAvailable: Boolean(email),
    email: email || null
  };
  return ContentService.createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}
