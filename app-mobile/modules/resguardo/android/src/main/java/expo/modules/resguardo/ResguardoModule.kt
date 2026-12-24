package expo.modules.resguardo

import android.app.Activity
import android.app.Application
import android.graphics.PixelFormat
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.view.View
import android.view.WindowManager
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Lo que el bloqueo con biometría no puede hacer bien desde JavaScript. */
class ResguardoModule : Module() {
  private var color: Int? = null
  private var tapa: View? = null
  private var duena: Activity? = null

  private val application
    get() = appContext.reactContext?.applicationContext as? Application

  // La tapa evita que al volver se vea la pantalla antes de bloquear; la foto
  // del selector la quita `ocultarEnRecientes`. Se pone al detenerse y no al
  // pausarse: compartir el PDF o pedir un permiso solo pausan, y dejarían un
  // fondo liso detrás de su diálogo.
  private val ciclo = object : Application.ActivityLifecycleCallbacks {
    override fun onActivityStopped(activity: Activity) {
      if (activity === appContext.currentActivity) ponerTapa(activity)
    }

    override fun onActivityDestroyed(activity: Activity) {
      // Una ventana que sobrevive a su actividad es una fuga.
      if (activity === duena) quitarTapa()
    }

    override fun onActivityCreated(activity: Activity, estado: Bundle?) = Unit
    override fun onActivityStarted(activity: Activity) = Unit
    override fun onActivityResumed(activity: Activity) = Unit
    override fun onActivityPaused(activity: Activity) = Unit
    override fun onActivitySaveInstanceState(activity: Activity, estado: Bundle) = Unit
  }

  override fun definition() = ModuleDefinition {
    Name("Resguardo")

    // Cuenta también con el teléfono dormido y no cambia al mover la hora.
    Function("tiempoEncendido") {
      SystemClock.elapsedRealtime().toDouble()
    }

    AsyncFunction("ocultar") { nuevo: Int? ->
      color = nuevo
      if (nuevo == null) quitarTapa() else tapa?.setBackgroundColor(nuevo)
      appContext.currentActivity?.let { ocultarEnRecientes(it) }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction<Unit>("destapar") {
      quitarTapa()
    }.runOnQueue(Queues.MAIN)

    // Solo hace falta en iOS, donde Face ID saca a la app de "activa".
    AsyncFunction("dialogoDelSistema") { _: Boolean -> }

    OnCreate {
      application?.registerActivityLifecycleCallbacks(ciclo)
    }

    // La marca es de la actividad: si Android la recrea, hay que repetirla.
    OnActivityEntersForeground {
      appContext.currentActivity?.let { actividad ->
        actividad.runOnUiThread { ocultarEnRecientes(actividad) }
      }
    }

    OnDestroy {
      application?.unregisterActivityLifecycleCallbacks(ciclo)
      duena?.runOnUiThread { quitarTapa() }
    }
  }

  private fun ocultarEnRecientes(actividad: Activity) {
    val activo = color != null
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      actividad.setRecentsScreenshotEnabled(!activo)
    } else if (activo) {
      // Antes de Android 13 no se puede separar: esto también impide hacer
      // capturas de pantalla mientras el bloqueo esté activado.
      actividad.window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
    } else {
      actividad.window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
    }
  }

  private fun ponerTapa(actividad: Activity) {
    val fondo = color ?: return
    if (tapa != null || actividad.isFinishing) return

    // Una ventana propia, y no una vista: queda sobre los modales abiertos.
    val vista = View(actividad).apply { setBackgroundColor(fondo) }
    val medidas = WindowManager.LayoutParams(
      WindowManager.LayoutParams.MATCH_PARENT,
      WindowManager.LayoutParams.MATCH_PARENT,
      WindowManager.LayoutParams.TYPE_APPLICATION,
      WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
        WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
        WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
      PixelFormat.OPAQUE
    ).apply {
      // Sin esto la tapa respeta las barras y el notch, y por ahí se ve la app.
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        fitInsetsTypes = 0
        layoutInDisplayCutoutMode =
          WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
      } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        layoutInDisplayCutoutMode =
          WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
      }
    }
    try {
      actividad.windowManager.addView(vista, medidas)
      tapa = vista
      duena = actividad
    } catch (_: WindowManager.BadTokenException) {
      // La actividad se está cerrando: no queda nada que tapar.
    }
  }

  private fun quitarTapa() {
    val vista = tapa ?: return
    tapa = null
    duena?.windowManager?.removeViewImmediate(vista)
    duena = null
  }
}
