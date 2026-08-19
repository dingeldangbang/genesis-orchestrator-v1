/**
 * 88P3dKart – Szenarien & Avatare (taktische Visualisierung, real).
 *
 * Farbkodierung der Spezifikation (Abschnitt D):
 *   Rot (#FF3333)   = Feind / gegnerische Kräfte
 *   Grün (#44FF88)  = Freund / eigene Kräfte
 *   Grau (#888888)  = Zivilisten / Unbeteiligte
 *
 * DSGVO-Regel: Avatare, die reale Personen abbilden, sind ausschließlich
 * Live-View-Objekte und werden NIEMALS persistiert. Nur die Szenario-
 * Konfiguration (Typ, Wegpunkte) ist speicherbar.
 */

export type ScenarioType = 'tactical' | 'evacuation' | 'architecture';
export type AvatarFaction = 'friend' | 'adversary' | 'civilian';

export const FACTION_COLORS: Record<AvatarFaction, string> = {
  friend: '#44FF88',
  adversary: '#FF3333',
  civilian: '#888888',
};

export const SCENARIO_LABELS: Record<ScenarioType, string> = {
  tactical: 'Taktik',
  evacuation: 'Evakuierung',
  architecture: 'Architektur',
};

export interface ScenarioAvatar {
  id: string;
  label: string;
  faction: AvatarFaction;
  /** Taktisches Symbol (z. B. 🔫, 🛡️, 👁️) */
  symbol?: string;
  x: number;
  y: number;
  z: number;
  orientationDeg?: number;
  /** 0..1 – steuert pulsierende Ringe im Overlay */
  stressLevel?: number;
  /** Avatare sind immer Live-only (DSGVO). */
  liveOnly: true;
}

export interface TrajectoryPoint {
  t: number; // Zeitstempel (ms)
  x: number;
  y: number;
  z: number;
}

export class ScenarioEngine {
  readonly type: ScenarioType;
  private avatars = new Map<string, ScenarioAvatar>();

  constructor(type: ScenarioType) {
    this.type = type;
  }

  addAvatar(input: Omit<ScenarioAvatar, 'liveOnly'>): ScenarioAvatar {
    const avatar: ScenarioAvatar = { ...input, liveOnly: true };
    this.avatars.set(avatar.id, avatar);
    return avatar;
  }

  removeAvatar(id: string): boolean {
    return this.avatars.delete(id);
  }

  /** Position aus einer realen Trajektorie übernehmen (Pose-basiert). */
  updateFromTrajectory(id: string, trajectory: TrajectoryPoint[], now: number = Date.now()): boolean {
    const avatar = this.avatars.get(id);
    if (!avatar || trajectory.length === 0) return false;
    let latest = trajectory[0];
    for (const p of trajectory) {
      if (p.t <= now && p.t >= latest.t) latest = p;
    }
    avatar.x = latest.x;
    avatar.y = latest.y;
    avatar.z = latest.z;
    // Orientierung aus Bewegungsrichtung (falls zwei Punkte vorhanden)
    if (trajectory.length >= 2) {
      const a = trajectory[trajectory.length - 2];
      const b = trajectory[trajectory.length - 1];
      if (b.t > a.t) {
        avatar.orientationDeg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
      }
    }
    return true;
  }

  listAvatars(): ScenarioAvatar[] {
    return Array.from(this.avatars.values()).map((a) => ({ ...a }));
  }

  byFaction(faction: AvatarFaction): ScenarioAvatar[] {
    return this.listAvatars().filter((a) => a.faction === faction);
  }

  /**
   * Export der Szenario-KONFIGURATION ohne Avatar-Positionen
   * (personenbezogene Live-Daten werden nicht exportiert).
   */
  exportConfiguration(): Record<string, any> {
    return {
      type: this.type,
      label: SCENARIO_LABELS[this.type],
      avatarCount: this.avatars.size,
      factions: {
        friend: this.byFaction('friend').length,
        adversary: this.byFaction('adversary').length,
        civilian: this.byFaction('civilian').length,
      },
      note: 'Avatar-Positionen sind Live-only und werden nicht exportiert (DSGVO).',
    };
  }

  clear(): void {
    this.avatars.clear();
  }
}
