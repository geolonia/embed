import { describe, it, expect } from 'vitest';
import type { Feature, FeatureCollection, Polygon } from 'geojson';
import { townAt } from './area';

type Props = { KEY_CODE: string; S_NAME: string | null; HCODE: string };

const square = (
  x: number,
  y: number,
  size: number,
  props: Props,
  hole?: [number, number, number],
): Feature<Polygon, Props> => {
  const ring = (x0: number, y0: number, s: number) => [
    [x0, y0],
    [x0 + s, y0],
    [x0 + s, y0 + s],
    [x0, y0 + s],
    [x0, y0],
  ];
  return {
    type: 'Feature',
    properties: props,
    geometry: {
      type: 'Polygon',
      coordinates: hole
        ? [ring(x, y, size), ring(...hole)]
        : [ring(x, y, size)],
    },
  };
};

const ueno = { KEY_CODE: '131060230', S_NAME: '上野公園', HCODE: '8101' };
const yanaka = { KEY_CODE: '131060290', S_NAME: '谷中', HCODE: '8101' };
const pond = { KEY_CODE: '131060999', S_NAME: '水面調査区', HCODE: '8154' };

const fc = (
  ...features: Feature<Polygon, Props>[]
): FeatureCollection<Polygon, Props> => ({
  type: 'FeatureCollection',
  features,
});

describe('townAt', () => {
  it('点を含む区域を返す', () => {
    const towns = fc(square(0, 0, 1, ueno), square(1, 0, 1, yanaka));
    const got = townAt(towns, [1.5, 0.5]);
    expect(got?.features.map((f) => f.properties.S_NAME)).toEqual(['谷中']);
  });

  it('飛び地も含めて、同じ KEY_CODE の Polygon をすべて返す', () => {
    const towns = fc(
      square(0, 0, 1, ueno),
      square(1, 0, 1, yanaka),
      square(5, 5, 1, ueno),
    );
    expect(townAt(towns, [0.5, 0.5])?.features).toHaveLength(2);
  });

  it('穴の中の点は、その区域に入らない', () => {
    const towns = fc(square(0, 0, 3, ueno, [1, 1, 1]), square(1, 1, 1, yanaka));
    expect(
      townAt(towns, [1.5, 1.5])?.features.map((f) => f.properties.S_NAME),
    ).toEqual(['谷中']);
  });

  it('水面調査区は町丁・字として返さない', () => {
    expect(townAt(fc(square(0, 0, 1, pond)), [0.5, 0.5])).toBeUndefined();
  });

  it('どの区域にも入らなければ undefined', () => {
    expect(townAt(fc(square(0, 0, 1, ueno)), [3, 3])).toBeUndefined();
  });
});
