import { beforeEach, describe, expect, it } from 'vitest';
import { MeshEngine, strategyProfile } from './meshEngine';

beforeEach(() => window.localStorage.clear());

describe('Fleet mesh engine', () => {
  it('records a joining node and marks it online', () => {
    const mesh = new MeshEngine('master');
    mesh.receiveJoin({ id: 'node-a', name: 'Knoten A' }, 1_000_000);
    const node = mesh.listNodes(1_001_000)[0];
    expect(node).toMatchObject({ id: 'node-a', online: true, hops: 1 });
  });
  it('deduplicates messages and rejects expired TTL', () => {
    const sender = new MeshEngine('node-a'); const now = 2_000_000;
    const msg = sender.createMessage('Hallo', 'node-b', now);
    // Separate simulated storage context for the receiving node.
    window.localStorage.clear();
    const receiver = new MeshEngine('node-b');
    expect(receiver.receive(msg, now + 100)).toMatchObject({ accepted: true, forMe: true });
    expect(receiver.receive(msg, now + 200)).toMatchObject({ accepted: false, duplicate: true });
    const old = sender.createMessage('Alt', 'node-b', now - 10 * 3600_000);
    expect(receiver.receive(old, now)).toMatchObject({ accepted: false, expired: true });
  });
  it('buffers third-party messages and delivers later', () => {
    const relay = new MeshEngine('relay'); const now = 3_000_000;
    const result = relay.receive({ id:'forward-1',sender:'node-a',recipient:'node-c',payload:'Ping',createdAt:now,ttlMs:60_000,hops:0,delivered:false }, now+10);
    expect(result).toMatchObject({ accepted:true, needsForward:true });
    expect(relay.pendingCount()).toBe(1);
    expect(relay.deliverPending('node-c', now+1000)[0].hops).toBe(1);
    expect(relay.pendingCount()).toBe(0);
  });
  it('prunes expired queued messages', () => {
    const relay = new MeshEngine('relay'); const now = 4_000_000;
    relay.receive({ id:'exp-1',sender:'a',recipient:'c',payload:'x',createdAt:now,ttlMs:1000,hops:0,delivered:false }, now+10);
    expect(relay.pruneExpired(now+5000)).toBe(1);
    expect(relay.pendingCount()).toBe(0);
  });
  it('uses increasing intervals from emergency to low-power modes', () => {
    expect(strategyProfile('emergency').scanIntervalMs).toBeLessThan(strategyProfile('balanced').scanIntervalMs);
    expect(strategyProfile('balanced').scanIntervalMs).toBeLessThan(strategyProfile('low_power').scanIntervalMs);
  });
});
