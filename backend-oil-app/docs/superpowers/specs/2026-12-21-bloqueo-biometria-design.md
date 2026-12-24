# Bloqueo con biometría — diseño

**Estado:** aprobado el 2026-12-21. Solo toca la app; el backend no cambia.

## Por qué

La sesión se guarda y se renueva sola (refresh de 30 días), así que quien toma
el teléfono desbloqueado y abre Ruédalo entra directo. El switch de Seguridad
prometía "Inicio con biometría" y no hacía nada.

## Enfoques

- **A. Bloqueo al abrir la app (elegido).** La sesión sigue guardada y la app
  pide Face ID o huella antes de mostrar nada.
- **B. Botón de biometría en el Login.** Descartado: el Login casi no se ve, y
  obliga a guardar una credencial después de que el usuario pidió salir.

## Comportamiento

- **Activar** pide la biometría una vez. Sin Face ID ni huella configurados el
  switch no se enciende y se explica por qué. **Desactivar** también la pide.
- **Se bloquea** al arrancar, haya conexión o no, y al volver tras más de 1
  minuto en segundo plano. El tiempo se mide desde que se encendió el teléfono:
  cambiar la hora no lo afecta, y si no se puede medir, se bloquea.
- **Selector de apps:** con el bloqueo activado, la app se ve como un fondo
  liso. Lo hace el módulo nativo `app-mobile/modules/resguardo`. En Android 12 o
  anterior eso también impide hacer capturas de pantalla.
- **Pantalla de bloqueo:** marca, "Desbloquear" y "Cerrar sesión". Pide la
  biometría sola al aparecer; el código del teléfono sirve de respaldo.
- **Alcance:** la preferencia es de este teléfono y se borra al cerrar sesión o
  eliminar la cuenta.
- En el arranque el navegador no se monta hasta desbloquear. Si ya estaba
  montado, el bloqueo lo tapa sin desmontarlo, para no perder lo que se estaba
  escribiendo.

## Fuera de alcance

- Cifrar los datos locales: esto es una puerta de interfaz.
- Android, abriendo el selector directo desde la app: el sistema no la pausa y
  la sigue enseñando en vivo hasta que se sale de ella.
- Elegir el tiempo de gracia.
