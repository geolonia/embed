import { describe, it, expect, vi } from 'vitest';
import type { Feature, FeatureCollection, Polygon } from 'geojson';
import type { GeoloniaMap } from '@geolonia/maps-core';
import {
  ADMINS_ATTRIBUTION,
  E_STAT_ATTRIBUTION,
  drawArea,
  getJson,
  inArea,
  labelPoint,
  townFor,
} from './area';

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

const fc = (
  ...features: Feature<Polygon, Props>[]
): FeatureCollection<Polygon, Props> => ({
  type: 'FeatureCollection',
  features,
});

describe('townFor', () => {
  // 浮間一丁目の代表点が浮間二丁目の区域に落ちている状態
  const ukima1 = {
    KEY_CODE: '13117020001',
    S_NAME: '浮間一丁目',
    HCODE: '8101',
  };
  const ukima2 = {
    KEY_CODE: '13117020002',
    S_NAME: '浮間二丁目',
    HCODE: '8101',
  };
  const ukima = fc(square(0, 0, 1, ukima1), square(1, 0, 1, ukima2));
  const keyOf = (got: ReturnType<typeof townFor>) =>
    got && [...new Set(got.features.map((f) => f.properties.KEY_CODE))];

  it('同じ名前の区域があれば、代表点がほかの区域にあってもその区域を返す', () => {
    expect(
      keyOf(townFor(ukima, { oaza_cho: '浮間', chome: '一丁目' }, [1.5, 0.5])),
    ).toEqual(['13117020001']);
  });

  it('同じ名前の区域があれば、位置が無くてもその区域を返す', () => {
    expect(
      keyOf(townFor(ukima, { oaza_cho: '浮間', chome: '二丁目' })),
    ).toEqual(['13117020002']);
  });

  it('同じ名前の区域が無ければ、位置を含む区域を返し、位置も無ければ undefined', () => {
    expect(
      keyOf(townFor(ukima, { oaza_cho: '浮間', chome: '九丁目' }, [1.5, 0.5])),
    ).toEqual(['13117020002']);
    expect(
      townFor(ukima, { oaza_cho: '浮間', chome: '九丁目' }),
    ).toBeUndefined();
  });

  it('小字があれば小字まで続けた名前で比べ、無ければ小字を除いた名前で比べる', () => {
    const oaza = {
      KEY_CODE: '13305002001',
      S_NAME: '大字大久野',
      HCODE: '8101',
    };
    const hanyu = {
      KEY_CODE: '13305002005',
      S_NAME: '大字大久野羽生',
      HCODE: '8101',
    };
    const towns = fc(square(0, 0, 1, oaza), square(1, 0, 1, hanyu));
    expect(
      keyOf(
        townFor(towns, { oaza_cho: '大字大久野', koaza: '羽生' }, [0.5, 0.5]),
      ),
    ).toEqual(['13305002005']);
    expect(
      keyOf(townFor(towns, { oaza_cho: '大字大久野', koaza: '沢' }, [5, 5])),
    ).toEqual(['13305002001']);
  });

  it('小字の名前の区域が無く、位置が同じ大字・町の中の細かい区域にあれば、そちらを返す', () => {
    const oaza = {
      KEY_CODE: '01661001000',
      S_NAME: '大字昆布森村',
      HCODE: '8101',
    };
    const fine = {
      KEY_CODE: '01661001005',
      S_NAME: '大字昆布森村字伏古',
      HCODE: '8101',
    };
    const other = {
      KEY_CODE: '01661002000',
      S_NAME: '大字別保',
      HCODE: '8101',
    };
    const towns = fc(
      square(0, 0, 1, oaza),
      square(1, 0, 1, fine),
      square(2, 0, 1, other),
    );
    const town = { oaza_cho: '大字昆布森村', koaza: '字フシコ昆布森' };
    expect(keyOf(townFor(towns, town, [1.5, 0.5]))).toEqual(['01661001005']);
    expect(keyOf(townFor(towns, town, [2.5, 0.5]))).toEqual(['01661001000']);
  });

  it('全角・半角と、ヶ・ケ、ヵ・カの違いは同じ名前とみなす', () => {
    const towns = fc(
      square(0, 0, 1, {
        KEY_CODE: '134020010',
        S_NAME: '青ケ島村',
        HCODE: '8101',
      }),
      square(1, 0, 1, {
        KEY_CODE: '13101001003',
        S_NAME: '本町３丁目',
        HCODE: '8101',
      }),
    );
    expect(keyOf(townFor(towns, { oaza_cho: '青ヶ島村' }, [5, 5]))).toEqual([
      '134020010',
    ]);
    expect(keyOf(townFor(towns, { oaza_cho: '本町', chome: '3丁目' }))).toEqual(
      ['13101001003'],
    );
  });

  it('同じ名前の区域が複数あれば位置を含むものを返し、どれも含まなければ位置で選ぶ', () => {
    const a = { KEY_CODE: '13101001001', S_NAME: '本町', HCODE: '8101' };
    const b = { KEY_CODE: '13101002001', S_NAME: '本町', HCODE: '8101' };
    const c = { KEY_CODE: '13101003001', S_NAME: '新町', HCODE: '8101' };
    const towns = fc(
      square(0, 0, 1, a),
      square(1, 0, 1, b),
      square(2, 0, 1, c),
    );
    expect(keyOf(townFor(towns, { oaza_cho: '本町' }, [1.5, 0.5]))).toEqual([
      '13101002001',
    ]);
    expect(keyOf(townFor(towns, { oaza_cho: '本町' }, [2.5, 0.5]))).toEqual([
      '13101003001',
    ]);
    expect(townFor(towns, { oaza_cho: '本町' })).toBeUndefined();
  });

  it('穴の中の位置は、その区域に入らない', () => {
    const outer = { KEY_CODE: '131060001', S_NAME: '外側', HCODE: '8101' };
    const inner = { KEY_CODE: '131060002', S_NAME: '内側', HCODE: '8101' };
    const towns = fc(square(0, 0, 3, outer, [1, 1, 1]), square(1, 1, 1, inner));
    expect(keyOf(townFor(towns, {}, [1.5, 1.5]))).toEqual(['131060002']);
  });

  it('飛び地も含めて、同じ KEY_CODE の Polygon をすべて返す', () => {
    const towns = fc(square(0, 0, 1, ueno), square(5, 5, 1, ueno));
    expect(townFor(towns, { oaza_cho: '上野公園' })?.features).toHaveLength(2);
  });

  it('水面調査区と、小地域のコードが無い区域は、名前が同じでも返さない', () => {
    const towns = fc(
      square(0, 0, 1, { KEY_CODE: '131060999', S_NAME: '浮間', HCODE: '8154' }),
      square(1, 0, 1, { KEY_CODE: '13117', S_NAME: '浮間', HCODE: '8101' }),
    );
    expect(townFor(towns, { oaza_cho: '浮間' })).toBeUndefined();
  });

  it('名前の無い町字は、名前の空の区域と一致させない', () => {
    const towns = fc(
      square(0, 0, 1, { KEY_CODE: '13364001001', S_NAME: '', HCODE: '8101' }),
    );
    expect(townFor(towns, {})).toBeUndefined();
  });
});

describe('labelPoint', () => {
  it('区域の内側の点を返す（凹んだ形でも外に出ない）', () => {
    // L 字形: 右上が欠けている
    const l = {
      type: 'Feature' as const,
      properties: ueno,
      geometry: {
        type: 'Polygon' as const,
        coordinates: [
          [
            [0, 0],
            [2, 0],
            [2, 1],
            [1, 1],
            [1, 2],
            [0, 2],
            [0, 0],
          ],
        ],
      },
    };
    const p = labelPoint(fc(l));
    expect(p).toBeDefined();
    expect(inArea(fc(l), p!)).toBe(true);
  });

  it('飛び地があれば、いちばん大きい Polygon の内側の点を返す', () => {
    const towns = fc(square(0, 0, 1, ueno), square(5, 5, 3, ueno));
    const p = labelPoint(towns)!;
    expect(p[0]).toBeGreaterThan(5);
    expect(p[1]).toBeGreaterThan(5);
  });

  it('空なら undefined', () => {
    expect(labelPoint(fc())).toBeUndefined();
  });
});

describe('inArea', () => {
  it('どれかの Polygon に入っていれば true、穴の中なら false', () => {
    const towns = fc(square(0, 0, 3, ueno, [1, 1, 1]), square(5, 5, 1, ueno));
    expect(inArea(towns, [0.5, 0.5])).toBe(true);
    expect(inArea(towns, [5.5, 5.5])).toBe(true);
    expect(inArea(towns, [1.5, 1.5])).toBe(false);
    expect(inArea(towns, [4, 4])).toBe(false);
  });
});

describe('drawArea', () => {
  const fakeMap = () => {
    type Src = {
      attribution?: string;
      data: unknown;
      setData: (d: unknown) => void;
    };
    const sources = new Map<string, Src>();
    const layers = new Set<string>();
    const map = {
      isStyleLoaded: () => true,
      getSource: (id: string) => sources.get(id),
      addSource: vi.fn(
        (id: string, spec: { data: unknown; attribution?: string }) => {
          const src: Src = {
            ...spec,
            setData: (d: unknown) => {
              src.data = d;
            },
          };
          sources.set(id, src);
        },
      ),
      removeSource: vi.fn((id: string) => sources.delete(id)),
      addLayer: vi.fn((l: { id: string }) => layers.add(l.id)),
      getLayer: (id: string) => (layers.has(id) ? { id } : undefined),
      removeLayer: vi.fn((id: string) => layers.delete(id)),
    };
    return { map: map as unknown as GeoloniaMap, raw: map, sources, layers };
  };
  const area = fc(square(0, 0, 1, ueno));

  it('範囲を、その出典を付けて描く', async () => {
    const { map, sources, layers } = fakeMap();
    await drawArea(map, area, E_STAT_ATTRIBUTION);
    const [src] = [...sources.values()];
    expect(src.data).toEqual(area);
    expect(src.attribution).toBe(E_STAT_ATTRIBUTION);
    expect(layers.size).toBe(2);
  });

  it('出典が同じなら、データだけを差し替える', async () => {
    const { map, raw, sources } = fakeMap();
    await drawArea(map, area, ADMINS_ATTRIBUTION);
    const other = fc(square(5, 5, 1, ueno));
    await drawArea(map, other, ADMINS_ATTRIBUTION);
    expect(raw.addSource).toHaveBeenCalledTimes(1);
    expect([...sources.values()][0].data).toEqual(other);
  });

  it('出典が変わったら、描き直して出典表示も変える', async () => {
    const { map, raw, sources, layers } = fakeMap();
    await drawArea(map, area, ADMINS_ATTRIBUTION);
    await drawArea(map, area, E_STAT_ATTRIBUTION);
    expect(raw.addSource).toHaveBeenCalledTimes(2);
    expect([...sources.values()].map((s) => s.attribution)).toEqual([
      E_STAT_ATTRIBUTION,
    ]);
    expect(layers.size).toBe(2);
  });

  it('範囲が無ければ、描いたものと出典表示を消す', async () => {
    const { map, sources, layers } = fakeMap();
    await drawArea(map, area, E_STAT_ATTRIBUTION);
    await drawArea(map);
    expect(sources.size).toBe(0);
    expect(layers.size).toBe(0);
    // 何も描いていなければ何もしない
    await drawArea(map);
    expect(sources.size).toBe(0);
  });
});

describe('drawArea の競合', () => {
  // isStyleLoaded() が false のまま（GeoJSON の読み込み中など）で、load はもう発火しない地図。
  // スタイル本体はまだ読めておらず、styledata が来るまで addSource は例外になる。
  const busyMap = () => {
    type Src = {
      attribution?: string;
      data: unknown;
      setData: (d: unknown) => void;
    };
    const sources = new Map<string, Src>();
    const layers = new Set<string>();
    let styleReady = false;
    const handlers: Record<string, (() => void)[]> = {};
    const map = {
      isStyleLoaded: () => false,
      once: (ev: string, cb: () => void) => {
        (handlers[ev] ??= []).push(cb);
      },
      off: () => undefined,
      getSource: (id: string) => sources.get(id),
      addSource: (
        id: string,
        spec: { data: unknown; attribution?: string },
      ) => {
        if (!styleReady) throw new Error('Style is not done loading.');
        const src: Src = {
          ...spec,
          setData: (d: unknown) => {
            src.data = d;
          },
        };
        sources.set(id, src);
      },
      removeSource: (id: string) => sources.delete(id),
      addLayer: (l: { id: string }) => layers.add(l.id),
      getLayer: (id: string) => (layers.has(id) ? { id } : undefined),
      removeLayer: (id: string) => layers.delete(id),
    };
    const emit = (ev: string) => {
      const hs = handlers[ev] ?? [];
      handlers[ev] = [];
      hs.forEach((h) => h());
    };
    return {
      map: map as unknown as GeoloniaMap,
      sources,
      ready: () => {
        styleReady = true;
        emit('styledata');
      },
    };
  };
  const a = fc(square(0, 0, 1, ueno));
  const b = fc(square(5, 5, 1, ueno));

  it('isStyleLoaded() が false でも、スタイルが読めていれば load を待たずに描く', async () => {
    const { map, sources, ready } = busyMap();
    ready();
    await drawArea(map, a, ADMINS_ATTRIBUTION);
    expect([...sources.values()][0].data).toEqual(a);
  });

  it('スタイルが読めるまで待ってから描く', async () => {
    const { map, sources, ready } = busyMap();
    const p = drawArea(map, a, ADMINS_ATTRIBUTION);
    await Promise.resolve();
    expect(sources.size).toBe(0);
    ready();
    await p;
    expect([...sources.values()][0].data).toEqual(a);
  });

  it('続けて呼ぶと、最後に呼んだ範囲と出典が残る', async () => {
    const { map, sources, ready } = busyMap();
    const p1 = drawArea(map, a, ADMINS_ATTRIBUTION);
    const p2 = drawArea(map, b, E_STAT_ATTRIBUTION);
    ready();
    await Promise.all([p1, p2]);
    const [src] = [...sources.values()];
    expect(sources.size).toBe(1);
    expect(src.data).toEqual(b);
    expect(src.attribution).toBe(E_STAT_ATTRIBUTION);
  });

  it('最後の呼び出しが「消す」なら、前の範囲は残らない', async () => {
    const { map, sources, ready } = busyMap();
    const p1 = drawArea(map, a, ADMINS_ATTRIBUTION);
    const p2 = drawArea(map);
    ready();
    await Promise.all([p1, p2]);
    expect(sources.size).toBe(0);
  });
});

describe('getJson', () => {
  it('本文を読み終えるまでに時間切れになったら reject する', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn((_url: string, init?: { signal?: AbortSignal }) =>
      Promise.resolve({
        ok: true,
        // 本文が届かない。中断されたら reject する。
        json: () =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () =>
              reject(new Error('aborted')),
            );
          }),
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    try {
      const p = getJson('https://example.com/a.json', 1000);
      const settled = expect(p).rejects.toThrow();
      await vi.advanceTimersByTimeAsync(1000);
      await settled;
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });
});
