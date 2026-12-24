Pod::Spec.new do |s|
  s.name           = 'Resguardo'
  s.version        = '1.0.0'
  s.summary        = 'Tapa la app en el selector y mide el tiempo fuera'
  s.description    = 'Módulo local de Ruédalo para el bloqueo con biometría'
  s.author         = 'Ruédalo'
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.{h,m,mm,swift}'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
