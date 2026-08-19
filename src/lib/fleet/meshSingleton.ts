/**
 * Gemeinsame Mesh-Engine-Instanz der App (Singleton).
 * FleetPanel und MeshControl arbeiten auf demselben realen
 * Nachrichtenspeicher — keine getrennten Demo-Zustände.
 */
import { MeshEngine } from './meshEngine';

export const fleetMesh = new MeshEngine('ct45p-master');
