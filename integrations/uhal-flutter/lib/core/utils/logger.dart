import 'dart:developer' as developer;

/// Zentraler Logger für die Flutter-Referenzintegration.
/// In Release-Builds können Debug-Logs über [enabled] deaktiviert werden.
class AppLogger {
  static bool enabled = true;

  static void debug(String message) {
    if (enabled) developer.log(message, name: 'UHAL.debug');
  }

  // Aliases used by existing UHAL/Stitch feature modules.
  static void d(String message) => debug(message);
  static void i(String message) => info(message);
  static void e(String message, [Object? error, StackTrace? stackTrace]) =>
      AppLogger.error(message, error, stackTrace);

  static void info(String message) {
    if (enabled) developer.log(message, name: 'UHAL.info');
  }

  static void warning(String message) {
    if (enabled) developer.log(message, name: 'UHAL.warning', level: 900);
  }

  static void error(String message, [Object? error, StackTrace? stackTrace]) {
    developer.log(message, name: 'UHAL.error', level: 1000, error: error, stackTrace: stackTrace);
  }
}
