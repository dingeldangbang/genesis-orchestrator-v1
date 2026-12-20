package com.uhal.automotive

import io.flutter.plugin.common.EventChannel
import io.flutter.plugin.common.MethodChannel
import io.flutter.plugin.common.BinaryMessenger

/**
 * Registriert die beiden UHAL-Kanäle zentral im Flutter-Android-Host.
 *
 * Verwendung in MainActivity.configureFlutterEngine:
 * UhalChannelRegistrar.register(flutterEngine.dartExecutor.binaryMessenger)
 *
 * Die Registrierung ist absichtlich fail-closed: ein nicht angeschlossener
 * Treiber wird als NATIVE_REQUIRED gemeldet und niemals als Erfolg.
 * Die konkreten BLE/CAN/USB-Treiber werden in den Handlern der Zielanwendung
 * injiziert (siehe HardwareDriver-Schnittstellen im UHAL-Projekt).
 */
object UhalChannelRegistrar {
    private const val AGENTDOCK = "com.uhal.agentdock"
    private const val HARDWARE = "com.uhal.hardware"
    private const val HARDWARE_EVENTS = "com.uhal.hardware/events"

    private val agentDockMethods = setOf(
        "executeNode", "executeWorkflow", "executeTool", "createSession",
        "getSession", "closeSession", "runEvaluation"
    )

    private val hardwareMethods = setOf(
        "bleScan", "bleConnect", "bleDisconnect", "bleReadCharacteristic",
        "bleWriteCharacteristic", "bleSubscribeNotifications", "usbList",
        "usbConnect", "usbDisconnect", "usbRead", "usbWrite",
        "canListInterfaces", "canConnect", "canReadPid", "canSendMessage",
        "wifiScan", "wifiConnect", "wifiDisconnect", "wifiStatus",
        "nfcReadTag", "nfcWriteTag", "adbConnect", "adbDisconnect",
        "adbShell", "adbLogcat", "mdnsDiscover"
    )

    fun register(messenger: BinaryMessenger) {
        MethodChannel(messenger, AGENTDOCK).setMethodCallHandler { call, result ->
            if (call.method !in agentDockMethods) {
                result.notImplemented()
                return@setMethodCallHandler
            }
            result.error(
                "NATIVE_REQUIRED",
                "AgentDock-Methode '${call.method}' benötigt den registrierten UHAL-Agent-Treiber.",
                mapOf("channel" to AGENTDOCK, "method" to call.method)
            )
        }

        EventChannel(messenger, HARDWARE_EVENTS).setStreamHandler(object : EventChannel.StreamHandler {
            override fun onListen(arguments: Any?, events: EventChannel.EventSink?) {
                events?.error(
                    "NATIVE_REQUIRED",
                    "Hardware-Ereignisse benötigen einen angeschlossenen UHAL-Treiber.",
                    mapOf("channel" to HARDWARE_EVENTS)
                )
            }

            override fun onCancel(arguments: Any?) = Unit
        })

        MethodChannel(messenger, HARDWARE).setMethodCallHandler { call, result ->
            if (call.method !in hardwareMethods) {
                result.notImplemented()
                return@setMethodCallHandler
            }
            result.error(
                "NATIVE_REQUIRED",
                "Hardware-Methode '${call.method}' benötigt einen angeschlossenen UHAL-Treiber.",
                mapOf("channel" to HARDWARE, "method" to call.method)
            )
        }
    }
}
