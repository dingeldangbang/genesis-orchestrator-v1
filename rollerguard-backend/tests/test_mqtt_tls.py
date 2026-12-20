import importlib.util
from pathlib import Path

MODULE_PATH = Path(__file__).parents[1] / 'services' / 'mac_alert_monitor.py'
spec = importlib.util.spec_from_file_location('mac_alert_monitor', MODULE_PATH)
module = importlib.util.module_from_spec(spec)
assert spec.loader is not None
spec.loader.exec_module(module)


def test_tls_requires_ca_and_credentials(monkeypatch, tmp_path):
    monkeypatch.setenv('MQTT_TLS', '1')
    monkeypatch.delenv('MQTT_CA_FILE', raising=False)
    monkeypatch.delenv('MQTT_USERNAME', raising=False)
    monkeypatch.delenv('MQTT_PASSWORD', raising=False)
    monitor = module.MacAlertMonitor(db_path=str(tmp_path / 'db.sqlite'))
    try:
        try:
            monitor.start()
        except RuntimeError as exc:
            assert 'MQTT_CA_FILE' in str(exc) or 'username/password' in str(exc)
        else:
            raise AssertionError('TLS startup must reject missing configuration')
    finally:
        monitor.conn.close()
