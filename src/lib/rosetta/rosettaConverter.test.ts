import { describe, expect, it } from 'vitest';
import { RosettaConverter } from './rosettaConverter';
import type { StreamChunk } from './types';

describe('Rosetta gateway routes honestly without synthetic tokens', () => {
  it('returns routing metadata, not an inference claim', async () => {
    const result=await new RosettaConverter('net-analysis').request({route:'net-analysis',payload:{deviceCount:2}});
    expect(result.backendId).toBe('agnes-2.0-flash'); expect(result.streamChunk).toBe(false);
    expect((result.result as {status:string}).status).toBe('routing_ok');
  });
  it('supports explicit GLM override', () => expect(new RosettaConverter('net-analysis','glm').getBackend().id).toBe('glm-4.6v-flash-free'));
  it('emits lifecycle chunks only, without simulated model tokens', async () => {
    const chunks: StreamChunk[]=[]; const result=await new RosettaConverter('mesh-monitor').stream({route:'mesh-monitor',payload:{ok:true}},c=>chunks.push(c));
    expect(result.streamChunk).toBe(true); expect(chunks).toHaveLength(3); expect(chunks[2].done).toBe(true); expect(chunks[2].data).toContain('keine simulierten Token');
  });
});
