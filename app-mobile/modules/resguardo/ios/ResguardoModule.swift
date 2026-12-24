import ExpoModulesCore

/// Lo que el bloqueo con biometría no puede hacer bien desde JavaScript.
public final class ResguardoModule: Module {
  private var color: UIColor?
  private var tapa: UIWindow?
  private var dialogoAbierto = false
  /// Si llegó a segundo plano, la tapa la quita JavaScript cuando ya decidió
  /// si bloquear. Quitarla antes enseñaría la pantalla por un instante.
  private var estuvoEnSegundoPlano = false

  public func definition() -> ModuleDefinition {
    Name("Resguardo")

    // mach_continuous_time en milisegundos: cuenta también con el teléfono
    // dormido y no cambia al mover la hora.
    Function("tiempoEncendido") { () -> Double in
      Double(clock_gettime_nsec_np(CLOCK_MONOTONIC_RAW)) / 1_000_000
    }

    AsyncFunction("ocultar") { (color: UIColor?) in
      self.color = color
      self.tapa?.rootViewController?.view.backgroundColor = color
      if color == nil {
        self.quitarTapa()
      }
    }.runOnQueue(.main)

    AsyncFunction("destapar") {
      self.quitarTapa()
    }.runOnQueue(.main)

    AsyncFunction("dialogoDelSistema") { (abierto: Bool) in
      self.dialogoAbierto = abierto
    }.runOnQueue(.main)

    OnCreate {
      let centro = NotificationCenter.default
      centro.addObserver(
        self, selector: #selector(self.dejaDeEstarActiva),
        name: UIApplication.willResignActiveNotification, object: nil)
      centro.addObserver(
        self, selector: #selector(self.pasaASegundoPlano),
        name: UIApplication.didEnterBackgroundNotification, object: nil)
      centro.addObserver(
        self, selector: #selector(self.vuelveAEstarActiva),
        name: UIApplication.didBecomeActiveNotification, object: nil)
    }

    OnDestroy {
      NotificationCenter.default.removeObserver(self)
      let tapa = self.tapa
      DispatchQueue.main.async {
        tapa?.isHidden = true
      }
    }
  }

  @objc private func dejaDeEstarActiva() {
    // El propio Face ID pasa por aquí: tapar detrás de su diálogo parpadearía.
    if !dialogoAbierto {
      ponerTapa()
    }
  }

  @objc private func pasaASegundoPlano() {
    // iOS toma la foto del selector justo después de este aviso.
    estuvoEnSegundoPlano = true
    ponerTapa()
  }

  @objc private func vuelveAEstarActiva() {
    if !estuvoEnSegundoPlano {
      quitarTapa()
    }
  }

  private func ponerTapa() {
    guard let color, tapa == nil else { return }
    let escenas = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    guard let escena = escenas.first(where: { $0.activationState != .unattached }) else { return }

    // Una ventana propia, y no una vista: queda sobre los modales y el teclado.
    let ventana = UIWindow(windowScene: escena)
    let controlador = UIViewController()
    controlador.view.backgroundColor = color
    ventana.rootViewController = controlador
    ventana.windowLevel = .alert + 1
    ventana.isHidden = false
    tapa = ventana
  }

  private func quitarTapa() {
    estuvoEnSegundoPlano = false
    tapa?.isHidden = true
    tapa = nil
  }
}
