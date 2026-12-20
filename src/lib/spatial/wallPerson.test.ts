import { describe, expect, it } from 'vitest';
import { classifyWallsAndHumans, cylinderFilter, eigenvaluesSymmetric3, planarityScore, sphericity } from './wallPerson';
import type { Point3 } from './dedupe';

describe('wall/person geometry pipeline', () => {
  it('sorts symmetric eigenvalues descending', () => expect(eigenvaluesSymmetric3([[2,0,0],[0,5,0],[0,0,1]])).toEqual([5,2,1]));
  it('scores a plane highly', () => {
    const wall: Point3[]=[]; for(let x=0;x<6;x++) for(let z=0;z<5;z++) wall.push({x:x*.15,y:0,z:.8+z*.15});
    expect(planarityScore(wall)).toBeGreaterThan(.6);
  });
  it('filters a cylinder and treats two diagonal points as spherical', () => {
    const points: Point3[]=[{x:0,y:0,z:1},{x:.1,y:.1,z:1.5},{x:2,y:0,z:1}];
    expect(cylinderFilter(points,{x:0,y:0,z:1.2},.35,2)).toHaveLength(2);
    expect(sphericity([{x:0,y:0,z:0},{x:1,y:1,z:1}])).toBeCloseTo(1,6);
  });
  it('returns no objects for too few points', () => {
    const res=classifyWallsAndHumans([{x:0,y:0,z:1}]); expect(res.walls).toHaveLength(0); expect(res.humans).toHaveLength(0); expect(res.pointsInput).toBe(1);
  });
  it('recognizes a plane point cloud as a wall, not a human', () => {
    const wall: Point3[]=[]; for(let x=0;x<12;x++) for(let z=0;z<12;z++) wall.push({x:x*.08,y:0,z:.7+z*.08});
    const res=classifyWallsAndHumans(wall,{distanceCategory:'near'}); expect(res.walls.length).toBeGreaterThanOrEqual(1); expect(res.humans).toHaveLength(0);
  });
});
