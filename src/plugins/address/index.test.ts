import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { GeoloniaMap } from '@geolonia/maps-core';
import type { EmbedAttributes } from '../../types';
import type { geocode as Geocode } from './geocode';

const markers: FakeMarker[] = [];
class FakeMarker {
  options: Record<string, unknown>;
  lngLat?: [number, number];
  popup?: FakePopup;
  toggled = false;
  removed = false;
  el = document.createElement('div');
  constructor(options: Record<string, unknown>) {
    this.options = options;
    markers.push(this);
  }
  setLngLat(c: [number, number]) {
    this.lngLat = c;
    return this;
  }
  addTo() {
    return this;
  }
  setPopup(p: FakePopup) {
    this.popup = p;
    return this;
  }
  togglePopup() {
    this.toggled = true;
  }
  getElement() {
    return this.el;
  }
  remove() {
    this.removed = true;
    // MapLibre の Marker.remove() は、マーカーの要素を DOM から外す
    (this.options.element as HTMLElement | undefined)?.remove();
  }
}
class FakePopup {
  html = '';
  constructor(public options: Record<string, unknown>) {}
  setHTML(html: string) {
    this.html = html;
    return this;
  }
}

const registerPlugin = vi.fn();
Object.assign(window, {
  geolonia: { registerPlugin, Marker: FakeMarker, Popup: FakePopup },
});
const { placeByAddress, addressPlugin } = await import('./index');
const { ADMINS_ATTRIBUTION, E_STAT_ATTRIBUTION } = await import('./area');
// beforeEach の restoreAllMocks で消える前に、読み込み時の呼び出しを控える。
const registeredAtLoad = registerPlugin.mock.calls.map(([plugin]) => plugin);

const makeMap = () => {
  const canvasContainer = document.createElement('div');
  let onRemove: (() => void) | undefined;
  const layers = new Map<string, Record<string, unknown>>();
  const map = {
    jumpTo: vi.fn(),
    easeTo: vi.fn(),
    getBearing: () => 45,
    fitBounds: vi.fn(),
    isStyleLoaded: () => true,
    getSource: () => undefined,
    addSource: vi.fn(),
    addLayer: vi.fn((l: { id: string; paint: Record<string, unknown> }) => {
      layers.set(l.id, { ...l.paint });
    }),
    getLayer: (id: string) => (layers.has(id) ? { id } : undefined),
    removeLayer: vi.fn((id: string) => layers.delete(id)),
    getPaintProperty: (id: string, name: string) => layers.get(id)?.[name],
    setPaintProperty: vi.fn((id: string, name: string, value: unknown) => {
      const paint = layers.get(id);
      if (paint) paint[name] = value;
    }),
    removeSource: vi.fn(),
    getCanvasContainer: () => canvasContainer,
    once: vi.fn((event: string, cb: () => void) => {
      if (event === 'remove') onRemove = cb;
    }),
  };
  return {
    map: map as unknown as GeoloniaMap,
    jumpTo: map.jumpTo,
    fitBounds: map.fitBounds,
    addSource: map.addSource,
    layers,
    canvasContainer,
    remove: () => onRemove?.(),
  };
};

const makeTarget = (dataset: Record<string, string>) => {
  const el = document.createElement('div');
  Object.assign(el.dataset, dataset);
  return el;
};

const atts = (extra: Record<string, string> = {}) =>
  ({
    marker: 'on',
    markerColor: '#E4402F',
    ...extra,
  }) as unknown as EmbedAttributes;

const found = (level = 3): typeof Geocode =>
  vi
    .fn()
    .mockResolvedValue({ center: [139.77, 35.71], level, matchedLevel: level });

beforeEach(() => {
  markers.length = 0;
  vi.restoreAllMocks();
});

describe('placeByAddress', () => {
  it('最初の住所を調べている間に data-address を空にしても、地図の絵を隠したままにしない', async () => {
    const { map, canvasContainer } = makeMap();
    const target = makeTarget({ address: '東京都台東区上野公園' });
    let release!: () => void;
    const slow = vi.fn(
      () =>
        new Promise((resolve) => {
          release = () =>
            resolve({ center: [139.77, 35.71], level: 3, matchedLevel: 3 });
        }),
    ) as unknown as typeof Geocode;
    const first = placeByAddress(map, target, atts(), slow);
    expect(canvasContainer.style.visibility).toBe('hidden');
    target.dataset.address = '';
    await placeByAddress(map, target, atts(), slow);
    expect(canvasContainer.style.visibility).toBe('');
    release();
    await first;
    expect(canvasContainer.style.visibility).toBe('');
  });

  it('住所が見つからなかった地図は、data-address を空にしても日本全体へ動かさない', async () => {
    const { map, fitBounds } = makeMap();
    const target = makeTarget({ address: 'あいうえお' });
    const notFound = vi
      .fn()
      .mockRejectedValue(
        Object.assign(new Error('no result'), { code: 'ZERO_RESULTS' }),
      ) as unknown as typeof Geocode;
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await placeByAddress(map, target, atts(), notFound);
    expect(target.dataset.addressStatus).toBe('not-found');
    target.dataset.address = '';
    await placeByAddress(map, target, atts(), notFound);
    expect(fitBounds).not.toHaveBeenCalled();
  });

  it('住所の位置へ level に合うズームで動き、マーカーを立てる', async () => {
    const { map, jumpTo } = makeMap();
    const target = makeTarget({ address: '東京都台東区上野公園' });
    await placeByAddress(map, target, atts(), found(3));
    expect(jumpTo).toHaveBeenCalledWith({ center: [139.77, 35.71], zoom: 15 });
    expect(markers).toHaveLength(1);
    expect(markers[0].lngLat).toEqual([139.77, 35.71]);
    expect(markers[0].options).toEqual({ color: '#E4402F' });
    expect(
      markers[0].getElement().classList.contains('geolonia-clickable-marker'),
    ).toBe(true);
    expect(target.dataset.addressStatus).toBe('ok');
  });

  it('data-zoom があればそれを優先する', async () => {
    const { map, jumpTo } = makeMap();
    await placeByAddress(
      map,
      makeTarget({ address: 'x', zoom: '10.5' }),
      atts(),
      found(3),
    );
    expect(jumpTo).toHaveBeenCalledWith({
      center: [139.77, 35.71],
      zoom: 10.5,
    });
  });

  it('data-zoom が数値でなければ level のズームにする', async () => {
    const { map, jumpTo } = makeMap();
    await placeByAddress(
      map,
      makeTarget({ address: 'x', zoom: 'abc' }),
      atts(),
      found(2),
    );
    expect(jumpTo).toHaveBeenCalledWith({ center: [139.77, 35.71], zoom: 12 });
  });

  it('data-lat と data-lng の両方があれば何もしない', async () => {
    const { map, jumpTo } = makeMap();
    const resolve = found();
    const target = makeTarget({ address: 'x', lat: '35', lng: '139' });
    await placeByAddress(map, target, atts(), resolve);
    expect(resolve).not.toHaveBeenCalled();
    expect(jumpTo).not.toHaveBeenCalled();
    expect(target.dataset.addressStatus).toBeUndefined();
  });

  it('data-lat だけなら住所を使う', async () => {
    const { map, jumpTo } = makeMap();
    await placeByAddress(
      map,
      makeTarget({ address: 'x', lat: '35' }),
      atts(),
      found(),
    );
    expect(jumpTo).toHaveBeenCalled();
  });

  it('data-address が空なら何もしない', async () => {
    const { map, jumpTo } = makeMap();
    const resolve = found();
    await placeByAddress(map, makeTarget({ address: '  ' }), atts(), resolve);
    expect(resolve).not.toHaveBeenCalled();
    expect(jumpTo).not.toHaveBeenCalled();
  });

  it('一度動いた地図は、data-address を空にすると日本全体に戻し、マーカーを外す', async () => {
    const { map, fitBounds } = makeMap();
    const target = makeTarget({ address: '東京都台東区上野公園' });
    await placeByAddress(map, target, atts(), found(3));
    expect(markers[0].removed).toBe(false);
    target.dataset.address = '';
    await placeByAddress(map, target, atts(), found(3));
    expect(fitBounds).toHaveBeenCalledTimes(1);
    expect(fitBounds.mock.calls[0][0]).toEqual([
      [122.9, 24.0],
      [149.0, 45.6],
    ]);
    expect(markers[0].removed).toBe(true);
    expect(target.dataset.addressLevel).toBeUndefined();
  });

  it('町字まで分かったら、代表点を含む町丁・字の区域を塗ってそこに合わせ、マーカーを立てる', async () => {
    const square = (x: number, y: number, s: number) => ({
      type: 'Polygon',
      coordinates: [
        [
          [x, y],
          [x + s, y],
          [x + s, y + s],
          [x, y + s],
          [x, y],
        ],
      ],
    });
    const city = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { name: '台東区' },
          geometry: square(139.7, 35.6, 0.2),
        },
      ],
    };
    const ueno = {
      type: 'Feature',
      properties: { KEY_CODE: '131060230', S_NAME: '上野公園', HCODE: '8101' },
      geometry: square(139.76, 35.7, 0.02),
    };
    const towns = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { KEY_CODE: '131060290', S_NAME: '谷中', HCODE: '8101' },
          geometry: square(139.74, 35.7, 0.02),
        },
        ueno,
      ],
    };
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) =>
      Promise.resolve(
        new Response(
          JSON.stringify(
            String(url).includes('e-stat-boundary-2020') ? towns : city,
          ),
        ),
      ),
    );
    const { map, fitBounds, addSource } = makeMap();
    const resolve = vi.fn().mockResolvedValue({
      center: [139.77, 35.71],
      level: 3,
      matchedLevel: 3,
      prefCode: '13',
      adminCode: '13106',
    });
    await placeByAddress(
      map,
      makeTarget({ address: '東京都台東区上野公園' }),
      atts(),
      resolve,
    );
    await Promise.resolve();
    const round = (n: number) => Math.round(n * 1e6) / 1e6;
    expect(
      (fitBounds.mock.calls[0][0] as number[][]).map((p) => p.map(round)),
    ).toEqual([
      [139.76, 35.7],
      [139.78, 35.72],
    ]);
    expect(addSource.mock.calls[0][1]).toEqual({
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [ueno] },
      attribution: E_STAT_ATTRIBUTION,
    });
    expect(markers).toHaveLength(1);
  });

  it('町字と同じ名前の区域があれば、位置がほかの区域にあってもその区域を塗る', async () => {
    const square = (x: number, y: number, s: number) => ({
      type: 'Polygon',
      coordinates: [
        [
          [x, y],
          [x + s, y],
          [x + s, y + s],
          [x, y + s],
          [x, y],
        ],
      ],
    });
    const yanaka = {
      type: 'Feature',
      properties: { KEY_CODE: '131060290', S_NAME: '谷中', HCODE: '8101' },
      geometry: square(139.74, 35.7, 0.02),
    };
    const towns = {
      type: 'FeatureCollection',
      features: [
        yanaka,
        {
          type: 'Feature',
          properties: {
            KEY_CODE: '131060230',
            S_NAME: '上野公園',
            HCODE: '8101',
          },
          geometry: square(139.76, 35.7, 0.02),
        },
      ],
    };
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) =>
      Promise.resolve(
        new Response(
          JSON.stringify(
            String(url).includes('e-stat-boundary-2020')
              ? towns
              : { type: 'FeatureCollection', features: [] },
          ),
        ),
      ),
    );
    const { map, addSource } = makeMap();
    const resolve = vi.fn().mockResolvedValue({
      center: [139.77, 35.71],
      level: 3,
      matchedLevel: 3,
      prefCode: '13',
      adminCode: '13106',
      town: { oaza_cho: '谷中' },
    });
    await placeByAddress(
      map,
      makeTarget({ address: '東京都台東区谷中' }),
      atts(),
      resolve,
    );
    await Promise.resolve();
    expect(addSource.mock.calls[0][1]).toEqual({
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [yanaka] },
      attribution: E_STAT_ATTRIBUTION,
    });
    // 位置（上野公園の区域の中）は塗った谷中の外なので、ピンは谷中の内側に立てる
    const [x, y] = markers[0].lngLat!;
    expect(x).toBeGreaterThan(139.74);
    expect(x).toBeLessThan(139.76);
    expect(y).toBeGreaterThan(35.7);
    expect(y).toBeLessThan(35.72);
  });

  it('位置が市区町村の代表点でも、町字の名前が分かれば同じ名前の区域を塗る', async () => {
    const yokooka = {
      type: 'Feature',
      properties: { KEY_CODE: '052140010', S_NAME: '横岡', HCODE: '8101' },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [139.9, 39.1],
            [139.92, 39.1],
            [139.92, 39.12],
            [139.9, 39.12],
            [139.9, 39.1],
          ],
        ],
      },
    };
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) =>
      Promise.resolve(
        new Response(
          JSON.stringify(
            String(url).includes('e-stat-boundary-2020')
              ? { type: 'FeatureCollection', features: [yokooka] }
              : { type: 'FeatureCollection', features: [] },
          ),
        ),
      ),
    );
    const { map, addSource } = makeMap();
    const resolve = vi.fn().mockResolvedValue({
      center: [139.97, 39.2],
      level: 2,
      matchedLevel: 3,
      prefCode: '05',
      adminCode: '05214',
      town: { oaza_cho: '横岡' },
    });
    await placeByAddress(
      map,
      makeTarget({ address: '秋田県にかほ市横岡' }),
      atts(),
      resolve,
    );
    await Promise.resolve();
    expect(addSource.mock.calls[0][1]).toEqual({
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [yokooka] },
      attribution: E_STAT_ATTRIBUTION,
    });
    // 位置は市区町村の代表点なので、ピンは横岡の区域の内側に立てる
    const [x, y] = markers[0].lngLat!;
    expect(x).toBeGreaterThan(139.9);
    expect(x).toBeLessThan(139.92);
    expect(y).toBeGreaterThan(39.1);
    expect(y).toBeLessThan(39.12);
  });

  it('data-zoom があって位置で動かすときも、区域の内側に立てたピンを中心にする', async () => {
    const yokooka = {
      type: 'Feature',
      properties: { KEY_CODE: '052140010', S_NAME: '横岡', HCODE: '8101' },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [139.9, 39.1],
            [139.92, 39.1],
            [139.92, 39.12],
            [139.9, 39.12],
            [139.9, 39.1],
          ],
        ],
      },
    };
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) =>
      Promise.resolve(
        new Response(
          JSON.stringify(
            String(url).includes('e-stat-boundary-2020')
              ? { type: 'FeatureCollection', features: [yokooka] }
              : { type: 'FeatureCollection', features: [] },
          ),
        ),
      ),
    );
    const { map, jumpTo } = makeMap();
    const resolve = vi.fn().mockResolvedValue({
      center: [139.97, 39.2],
      level: 2,
      matchedLevel: 3,
      prefCode: '05',
      adminCode: '05214',
      town: { oaza_cho: '横岡' },
    });
    await placeByAddress(
      map,
      makeTarget({ address: '秋田県にかほ市横岡', zoom: '15' }),
      atts(),
      resolve,
    );
    await Promise.resolve();
    const { center, zoom } = jumpTo.mock.calls[0][0] as {
      center: [number, number];
      zoom: number;
    };
    expect(zoom).toBe(15);
    expect(center).toEqual(markers[0].lngLat);
    expect(center[0]).toBeGreaterThan(139.9);
    expect(center[0]).toBeLessThan(139.92);
  });

  it('町字が分かっても、名前が無く位置が市区町村の代表点なら、町丁・字の区域を探さない', async () => {
    const fetch = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(
        new Response('{"type":"FeatureCollection","features":[]}'),
      );
    const { map } = makeMap();
    const resolve = vi.fn().mockResolvedValue({
      center: [139.97, 39.2],
      level: 2,
      matchedLevel: 3,
      prefCode: '05',
      adminCode: '05214',
    });
    await placeByAddress(
      map,
      makeTarget({ address: '秋田県にかほ市横岡' }),
      atts(),
      resolve,
    );
    const urls = fetch.mock.calls.map(([u]) => String(u));
    expect(urls.some((u) => u.includes('e-stat-boundary-2020'))).toBe(false);
  });

  it('data-marker が on 以外ならマーカーを立てないが、動きはする', async () => {
    const { map, jumpTo } = makeMap();
    await placeByAddress(
      map,
      makeTarget({ address: 'x' }),
      atts({ marker: 'off' }),
      found(),
    );
    expect(jumpTo).toHaveBeenCalled();
    expect(markers).toHaveLength(0);
  });

  it('ポップアップの内容があれば付け、data-open-popup=on で開く', async () => {
    const { map } = makeMap();
    const target = makeTarget({
      address: 'x',
      popupContent: '<b>上野公園</b>',
    });
    await placeByAddress(map, target, atts({ openPopup: 'on' }), found());
    expect(markers[0].popup?.html).toBe('<b>上野公園</b>');
    expect(markers[0].popup?.options).toEqual({ offset: [0, -25] });
    expect(markers[0].toggled).toBe(true);
  });

  it('ポップアップの内容が無ければ、data-open-popup=on でもポップアップは作らない', async () => {
    const { map } = makeMap();
    await placeByAddress(
      map,
      makeTarget({ address: 'x' }),
      atts({ openPopup: 'on' }),
      found(),
    );
    expect(markers[0].popup).toBeUndefined();
    expect(markers[0].toggled).toBe(false);
  });

  it('data-custom-marker の要素をマーカーにして、オフセットを渡す', async () => {
    const { map } = makeMap();
    const custom = document.createElement('div');
    custom.id = 'pin';
    custom.style.display = 'none';
    document.body.append(custom);
    await placeByAddress(
      map,
      makeTarget({ address: 'x' }),
      atts({ customMarker: '#pin', customMarkerOffset: '3, -4' }),
      found(),
    );
    expect(markers[0].options).toEqual({ element: custom, offset: [3, -4] });
    expect(custom.style.display).toBe('block');
    custom.remove();
  });

  it('範囲に合わせるときも、今の方位を保つ', async () => {
    const { map, fitBounds } = makeMap();
    const target = makeTarget({ address: '東京都台東区上野公園' });
    await placeByAddress(map, target, atts(), found(3));
    target.dataset.address = '';
    await placeByAddress(map, target, atts(), found(3));
    expect(fitBounds.mock.calls[0][1]).toMatchObject({ bearing: 45 });
  });

  it('住所を書き換えても、data-custom-marker の同じ要素をマーカーに使う', async () => {
    const { map } = makeMap();
    const custom = document.createElement('div');
    custom.id = 'pin';
    document.body.append(custom);
    const target = makeTarget({ address: 'x' });
    const a = atts({ customMarker: '#pin' });
    await placeByAddress(map, target, a, found());
    target.dataset.address = 'y';
    await placeByAddress(map, target, a, found());
    expect(markers).toHaveLength(2);
    expect(markers[0].removed).toBe(true);
    expect(markers[1].options.element).toBe(custom);
    custom.remove();
  });

  it('data-custom-marker の要素が無い、または不正なセレクタなら既定のマーカー', async () => {
    const { map } = makeMap();
    for (const customMarker of ['#nothing', '[[']) {
      await placeByAddress(
        map,
        makeTarget({ address: 'x' }),
        atts({ customMarker }),
        found(),
      );
    }
    expect(markers.map((m) => m.options)).toEqual([
      { color: '#E4402F' },
      { color: '#E4402F' },
    ]);
  });

  it('見つからないときは地図もマーカーもそのままで、status は not-found', async () => {
    const { map, jumpTo } = makeMap();
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const resolve: typeof Geocode = vi.fn().mockRejectedValue(
      Object.assign(new Error('no result for "x".'), {
        code: 'ZERO_RESULTS',
      }),
    );
    const target = makeTarget({ address: 'x' });
    await placeByAddress(map, target, atts(), resolve);
    expect(jumpTo).not.toHaveBeenCalled();
    expect(markers).toHaveLength(0);
    expect(target.dataset.addressStatus).toBe('not-found');
    expect(error).toHaveBeenCalledWith(
      '[Geolonia] data-address: no result for "x".',
    );
  });

  it('住所データを取れないときは status が error', async () => {
    const { map } = makeMap();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const resolve: typeof Geocode = vi
      .fn()
      .mockRejectedValue(new Error('down'));
    const target = makeTarget({ address: 'x' });
    await placeByAddress(map, target, atts(), resolve);
    expect(target.dataset.addressStatus).toBe('error');
  });

  it('解決中は地図の絵を隠し、成功しても失敗しても戻す', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const resolve of [
      found(),
      vi.fn().mockRejectedValue(new Error('down')) as typeof Geocode,
    ]) {
      const { map, canvasContainer } = makeMap();
      let during = '';
      const slow: typeof Geocode = async (a) => {
        during = canvasContainer.style.visibility;
        return resolve(a);
      };
      await placeByAddress(map, makeTarget({ address: 'x' }), atts(), slow);
      expect(during).toBe('hidden');
      expect(canvasContainer.style.visibility).toBe('');
    }
  });

  it('解決中に地図が remove されたら、地図を操作しない', async () => {
    const { map, jumpTo, remove } = makeMap();
    const target = makeTarget({ address: 'x' });
    const resolve: typeof Geocode = async () => {
      remove();
      return { center: [139.77, 35.71], level: 3, matchedLevel: 3 };
    };
    await placeByAddress(map, target, atts(), resolve);
    expect(jumpTo).not.toHaveBeenCalled();
    expect(markers).toHaveLength(0);
    expect(target.dataset.addressStatus).toBeUndefined();
  });
});

describe('範囲の色 (data-address-color)', () => {
  const fill = (layers: Map<string, Record<string, unknown>>) =>
    [...layers.entries()].find(([id]) => id.endsWith('-fill'))?.[1]?.[
      'fill-color'
    ];

  it('data-address-color の色で範囲を描く', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: {},
              geometry: {
                type: 'Polygon',
                coordinates: [
                  [
                    [139, 35],
                    [140, 35],
                    [140, 36],
                    [139, 36],
                    [139, 35],
                  ],
                ],
              },
            },
          ],
        }),
      ),
    );
    const { map, layers } = makeMap();
    const target = makeTarget({
      address: '東京都',
      addressColor: '#E4402F',
    });
    const resolve = vi.fn().mockResolvedValue({
      center: [139.77, 35.71],
      level: 1,
      matchedLevel: 1,
      prefCode: '13',
    });
    await placeByAddress(map, target, atts(), resolve);
    await vi.waitFor(() => expect(fill(layers)).toBe('#E4402F'));
  });

  it('data-address-color だけを書き換えると、住所は調べ直さず、描いている範囲の色を変える', async () => {
    const { map, layers } = makeMap();
    // 描いている範囲の代わりに、層を置いておく
    layers.set('geolonia-address-area-fill', { 'fill-color': '#1e6ec8' });
    layers.set('geolonia-address-area-line', { 'line-color': '#1e6ec8' });
    const target = makeTarget({});
    addressPlugin(map, target, atts());
    const removeLayer = (
      map as unknown as { removeLayer: ReturnType<typeof vi.fn> }
    ).removeLayer;
    // data-address が空なので、最初の呼び出しは範囲を消す。置き直す。
    layers.set('geolonia-address-area-fill', { 'fill-color': '#1e6ec8' });
    layers.set('geolonia-address-area-line', { 'line-color': '#1e6ec8' });
    const removed = removeLayer.mock.calls.length;

    target.dataset.addressColor = '#E4402F';
    await vi.waitFor(() => expect(fill(layers)).toBe('#E4402F'));
    expect(layers.get('geolonia-address-area-line')?.['line-color']).toBe(
      '#E4402F',
    );
    // 住所を調べ直していれば、空の住所の処理が範囲を消す
    expect(removeLayer.mock.calls.length).toBe(removed);
  });
});

describe('data-address と data-address-color を同時に書き換えたとき', () => {
  it('住所が見つからなくても、残った範囲の色は新しい色になる', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    const { map, layers } = makeMap();
    const target = makeTarget({});
    addressPlugin(map, target, atts());
    // 前の住所で描いた範囲の代わりに、層を置いておく（空の住所の最初の処理が消した後）
    layers.set('geolonia-address-area-fill', { 'fill-color': '#1e6ec8' });
    layers.set('geolonia-address-area-line', { 'line-color': '#1e6ec8' });

    target.dataset.address = 'あいうえお';
    target.dataset.addressColor = '#E4402F';
    await vi.waitFor(() =>
      expect(layers.get('geolonia-address-area-fill')?.['fill-color']).toBe(
        '#E4402F',
      ),
    );
    expect(layers.get('geolonia-address-area-line')?.['line-color']).toBe(
      '#E4402F',
    );
  });
});

describe('範囲の出典', () => {
  const FILE_ATTRIBUTION =
    '<a href="https://example.com/">範囲のファイルの出典</a>';
  const polygon = {
    type: 'Polygon',
    coordinates: [
      [
        [139.7, 35.6],
        [139.9, 35.6],
        [139.9, 35.8],
        [139.7, 35.8],
        [139.7, 35.6],
      ],
    ],
  };
  const admin = (extra: Record<string, unknown> = {}) => ({
    type: 'FeatureCollection',
    ...extra,
    features: [{ type: 'Feature', properties: {}, geometry: polygon }],
  });
  const towns = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {
          KEY_CODE: '131060230',
          S_NAME: '上野公園',
          HCODE: '8101',
        },
        geometry: polygon,
      },
    ],
  };
  /** 住所を `level` まで読めたときに、描いた範囲に付いた出典。 */
  const drawnAttribution = async (level: number, adminFile: unknown) => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) =>
      Promise.resolve(
        new Response(
          JSON.stringify(
            String(url).includes('e-stat-boundary-2020') ? towns : adminFile,
          ),
        ),
      ),
    );
    // 範囲のファイルはコードごとに 1 回しか取らないので、テストごとに読み直して前の応答を使わない。
    vi.resetModules();
    const { placeByAddress: place } = await import('./index');
    const { map, addSource } = makeMap();
    const resolve = vi.fn().mockResolvedValue({
      center: [139.77, 35.71],
      level,
      matchedLevel: level,
      prefCode: '13',
      adminCode: level >= 2 ? '13106' : undefined,
    });
    await place(map, makeTarget({ address: '東京都' }), atts(), resolve);
    await vi.waitFor(() => expect(addSource).toHaveBeenCalled());
    return (addSource.mock.calls[0][1] as { attribution?: string }).attribution;
  };

  it.each([
    ['都道府県', 1],
    ['市区町村', 2],
  ])(
    '%s: ファイルに attribution があれば、それを出典にする',
    async (_, level) => {
      expect(
        await drawnAttribution(level, admin({ attribution: FILE_ATTRIBUTION })),
      ).toBe(FILE_ATTRIBUTION);
    },
  );

  it.each([
    ['都道府県', 1],
    ['市区町村', 2],
  ])(
    '%s: ファイルに attribution が無ければ、既定の出典にする',
    async (_, level) => {
      expect(await drawnAttribution(level, admin())).toBe(ADMINS_ATTRIBUTION);
    },
  );

  it.each([[''], ['  '], [null], [123]])(
    'attribution が %j なら、既定の出典にする',
    async (attribution) => {
      expect(await drawnAttribution(2, admin({ attribution }))).toBe(
        ADMINS_ATTRIBUTION,
      );
    },
  );

  it('町丁・字の区域を塗るときは、市区町村のファイルの attribution を使わない', async () => {
    expect(
      await drawnAttribution(3, admin({ attribution: FILE_ATTRIBUTION })),
    ).toBe(E_STAT_ATTRIBUTION);
  });
});

describe('登録', () => {
  it('読み込むと registerPlugin に addressPlugin を渡す', () => {
    expect(registeredAtLoad).toEqual([addressPlugin]);
  });
});
