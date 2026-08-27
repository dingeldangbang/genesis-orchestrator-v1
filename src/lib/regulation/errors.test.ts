import { describe, expect, it } from 'vitest';
import {
  AppError,
  DeviceError,
  NetworkError,
  RbacError,
  RegulationError,
  toUserMessage,
} from './errors';

describe('Regelwerk – Fehler-Hierarchie', () => {
  it('erbte von AppError/Error und behält den Klassennamen', () => {
    const rbac = new RbacError('Rolle fehlt');
    expect(rbac).toBeInstanceOf(AppError);
    expect(rbac).toBeInstanceOf(Error);
    expect(rbac.name).toBe('RbacError');
    expect(rbac.code).toBe('RBAC_DENIED');

    const net = new NetworkError('Timeout');
    expect(net).toBeInstanceOf(AppError);
    expect(net.code).toBe('NETWORK_ERROR');

    const dev = new DeviceError('Dongle weg');
    expect(dev.code).toBe('DEVICE_ERROR');

    const reg = new RegulationError('Gelände verlassen');
    expect(reg.code).toBe('REGULATION_DENIED');
    expect(new RegulationError('x', 'GEOFENCE_DENIED').code).toBe('GEOFENCE_DENIED');
  });

  it('toUserMessage übersetzt bekannte Codes in deutsche Präfixe', () => {
    expect(toUserMessage(new RbacError('zu niedrig'))).toBe(
      'Zugriff verweigert (Berechtigung): zu niedrig',
    );
    expect(toUserMessage(new NetworkError('kein DNS'))).toBe('Netzwerkfehler: kein DNS');
    expect(toUserMessage(new DeviceError('kein Fix'))).toBe('Gerätefehler: kein Fix');
    expect(toUserMessage(new RegulationError('draußen', 'GEOFENCE_DENIED'))).toBe(
      'Nutzung nur auf dem Betriebsgelände gestattet: draußen',
    );
    expect(toUserMessage(new RegulationError('nicht gebunden', 'DEVICE_NOT_BOUND'))).toBe(
      'EDM-Gerät nicht gebunden: nicht gebunden',
    );
    expect(toUserMessage(new RegulationError('abgelaufen', 'KNOWLEDGE_MISSING'))).toBe(
      'Kein gültiger Kenntnisnachweis: abgelaufen',
    );
    expect(toUserMessage(new RegulationError('5 Versuche', 'LOCKED_OUT'))).toBe(
      'Zugang vorübergehend gesperrt: 5 Versuche',
    );
  });

  it('toUserMessage behandelt AppError-Standard, Error und Rohwerte ehrlich', () => {
    expect(toUserMessage(new AppError('plain'))).toBe('plain');
    expect(toUserMessage(new Error('JS-Fehler'))).toBe('JS-Fehler');
    expect(toUserMessage('nur ein String')).toBe('nur ein String');
    expect(toUserMessage(42)).toBe('42');
  });
});
