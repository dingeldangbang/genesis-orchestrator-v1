/*
 * RollerGuard Pro – ESP32 Paxcounter-/Sighting-Knoten (Referenz-Firmware).
 *
 * Rolle im System (siehe Architekturdiagramm "LoRa-Mesh-Netzwerk"):
 *  - scannt passiv BLE-Advertisings (Whitelist-MACs des Rollers/Tags),
 *  - meldet Sichtungen (node_id, mac, rssi, gps, ts) per MQTT an den
 *    privaten Broker – direkt über WLAN oder via Meshtastic/MQTT-Gateway,
 *  - sendet nichts an öffentliche Broker; keine Simulation: ohne Scan-
 *    Ergebnis wird keine Nachricht publiziert.
 *
 * Hardware: ESP32 (BLE), optional GPS (NEO-6M) + LoRa-Modul (RFM95) für
 * Meshtastic-Anbindung. Bibliotheken: PubSubClient, WiFi.
 *
 * Hinweis: Dies ist Referenz-Firmware für eigene Knoten – sie läuft NICHT
 * im WebView/APK und erzeugt dort keinerlei Daten.
 */

#include <WiFi.h>
#include <PubSubClient.h>
#include <BLEDevice.h>
#include <BLEScan.h>

// ── Konfiguration (eigene Werte einsetzen) ────────────────────────────
const char* WIFI_SSID = "DEIN_NETZ";
const char* WIFI_PASS = "DEIN_PASSWORT";
const char* MQTT_HOST = "192.168.1.10";   // privater Mosquitto-Broker
const int   MQTT_PORT = 1883;
const char* NODE_ID   = "knoten_a";
const int   SCAN_SECONDS = 5;
const long  REPORT_INTERVAL_MS = 30000;

// Whitelist-MACs (Grossbuchstaben) – nur diese werden gemeldet
const char* WHITELIST[] = { "AA:BB:CC:DD:EE:FF" };

WiFiClient wifi;
PubSubClient mqtt(wifi);
unsigned long lastReport = 0;

static bool inWhitelist(const std::string& mac) {
  for (const char* w : WHITELIST) {
    if (mac == w) return true;
  }
  return false;
}

class WhitelistCallback : public BLEAdvertisedDeviceCallbacks {
  void onResult(BLEAdvertisedDevice dev) override {
    std::string mac = dev.getAddress().toString();
    if (!inWhitelist(mac)) return;
    char payload[256];
    snprintf(payload, sizeof(payload),
             "{\"node_id\":\"%s\",\"mac\":\"%s\",\"rssi\":%d,\"ts\":%lu}",
             NODE_ID, mac.c_str(), dev.getRSSI(), (unsigned long)millis());
    if (mqtt.connected()) {
      mqtt.publish("rollerguard/sighting/ble", payload);
    }
  }
};

void setup() {
  Serial.begin(115200);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  while (WiFi.status() != WL_CONNECTED) { delay(500); }
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  BLEDevice::init("");
  Serial.println("RollerGuard-Knoten bereit");
}

void loop() {
  if (!mqtt.connected()) {
    mqtt.connect(NODE_ID);
  }
  mqtt.loop();

  if (millis() - lastReport > REPORT_INTERVAL_MS) {
    lastReport = millis();
    BLEScan* scan = BLEDevice::getScan();
    scan->setAdvertisedDeviceCallbacks(new WhitelistCallback(), true);
    scan->setActiveScan(false);          // passiv: keine Requests senden
    scan->setInterval(100);
    scan->setWindow(99);
    scan->start(SCAN_SECONDS, nullptr, true);
  }
  delay(10);
}
