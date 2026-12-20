import { describe, expect, it } from 'vitest';
import { discriminate, formatDiscrimination } from './discrimination';

describe('spatial discrimination and persistence policy', () => {
  it('returns unknown with no measurements', () => expect(discriminate({})).toMatchObject({ classification:'unknown', confidence:0, persistable:false }));
  it('classifies electronic signatures as persistable devices', () => expect(discriminate({hasElectronicSignature:true})).toMatchObject({classification:'device',persistable:true}));
  it('classifies a large static flat surface as a persistable wall', () => expect(discriminate({heightM:0.2,areaM2:4.5,isMoving:false})).toMatchObject({classification:'wall',persistable:true}));
  it('keeps person classifications ephemeral', () => {
    const result=discriminate({heightM:1.75,aspectRatio:0.45,isMoving:true,speedMs:1.2,breathingHz:0.25,temperatureC:36.5});
    expect(result.classification).toBe('person'); expect(result.persistable).toBe(false); expect(result.confidence).toBeGreaterThanOrEqual(0.8); expect(formatDiscrimination(result)).toContain('person');
  });
  it('keeps animal classifications ephemeral', () => {
    const result=discriminate({heightM:0.55,aspectRatio:0.85,isMoving:true,speedMs:2,breathingHz:0.8,temperatureC:38.5});
    expect(result.classification).toBe('animal'); expect(result.persistable).toBe(false);
  });
});
