/**
 * @file 行政区域の範囲。都道府県と市区町村の範囲は geolonia/japanese-admins の GeoJSON を、
 * 町丁・字の区域は geolonia/e-stat-boundary-2020 の GeoJSON を使う。
 * 都道府県のファイルを取れないときは、住所データ API の市区町村の代表点から広さを求める。
 */

import type { GeoloniaMap } from '@geolonia/maps-core';
import type { FeatureCollection, Polygon } from 'geojson';

const ADMINS_BASE = 'https://cdn.geolonia.com/japanese-admins';
const E_STAT_BASE = 'https://cdn.geolonia.com/e-stat-boundary-2020';
const ADDRESS_API =
  'https://japanese-addresses-v2.geoloniamaps.com/api/ja.json';

export const SOURCE_ID = 'geolonia-address-area';
const FILL_ID = `${SOURCE_ID}-fill`;
const LINE_ID = `${SOURCE_ID}-line`;

export type Bounds = [[number, number], [number, number]];

const adminCache = new Map<string, Promise<FeatureCollection<Polygon>>>();

/** 範囲のファイルを待つ時間。本文を読み終えるまでを含む。 */
const FETCH_TIMEOUT_MS = 10_000;

/**
 * JSON を取る。`timeoutMs` のうちに本文まで読めなければ中断して reject する
 * （CDN が応答しないまま、地図の絵を隠し続けたり、マーカーを立てられなかったりしないように）。
 */
export const getJson = async <T>(
  url: string,
  timeoutMs = FETCH_TIMEOUT_MS,
): Promise<T> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`failed to load ${url} (HTTP ${res.status})`);
    return (await res.json()) as T;
  } catch (e) {
    if (controller.signal.aborted)
      throw new Error(`no answer from ${url} in ${timeoutMs / 1000}s`, {
        cause: e,
      });
    throw e;
  } finally {
    clearTimeout(timer);
  }
};

/** 同じパスは 1 回だけ取りに行く（失敗したら次に取り直す）。 */
const fetchArea = <T>(path: string): Promise<T> => {
  const url = `${ADMINS_BASE}/${path}`;
  let p = adminCache.get(url) as Promise<T> | undefined;
  if (!p) {
    p = (async () => {
      try {
        return await getJson<T>(url);
      } catch (e) {
        adminCache.delete(url);
        throw e;
      }
    })();
    adminCache.set(url, p as Promise<FeatureCollection<Polygon>>);
  }
  return p;
};

/** 都道府県・市区町村の範囲。`attribution` は地図に出す出典の HTML で、無いファイルもある。 */
export type AdminArea = FeatureCollection<Polygon> & { attribution?: unknown };

/** 市区町村の範囲を取得する。 */
export const fetchAdmin = (adminCode: string): Promise<AdminArea> =>
  fetchArea(`${adminCode.slice(0, 2)}/${adminCode}.json`);

/** 町丁・字の区域（geolonia/e-stat-boundary-2020）。 */
export type TownProps = {
  KEY_CODE: string;
  S_NAME: string | null;
  /** 8101 は町丁・字、8154 は水面調査区 */
  HCODE: string;
};
export type Towns = FeatureCollection<Polygon, TownProps>;

const townCache = new Map<string, Promise<Towns>>();

/** 市区町村の町丁・字の区域を取得する。同じ URL は 1 回だけ取りに行く（失敗したら次に取り直す）。 */
export const fetchTowns = (adminCode: string): Promise<Towns> => {
  const url = `${E_STAT_BASE}/${adminCode.slice(0, 2)}/${adminCode}.json`;
  let p = townCache.get(url);
  if (!p) {
    p = (async () => {
      try {
        return await getJson<Towns>(url);
      } catch (e) {
        townCache.delete(url);
        throw e;
      }
    })();
    townCache.set(url, p);
  }
  return p;
};

/** 偶奇判定で、点がリングの内側にあるか。 */
const inRing = ([x, y]: [number, number], ring: number[][]): boolean => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
};

const inPolygon = (point: [number, number], polygon: Polygon): boolean => {
  const [outer, ...holes] = polygon.coordinates;
  return inRing(point, outer) && !holes.some((h) => inRing(point, h));
};

/** 区域（飛び地を含む）のどれかの Polygon に点が入っているか。 */
export const inArea = (
  fc: FeatureCollection<Polygon>,
  point: [number, number],
): boolean => fc.features.some((f) => inPolygon(point, f.geometry));

/** リングの面積（向きは問わない）。 */
const ringArea = (ring: number[][]): number => {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    a += (ring[j][0] + ring[i][0]) * (ring[j][1] - ring[i][1]);
  }
  return Math.abs(a / 2);
};

/** 点から線分までの距離（経緯度のまま。内側の点どうしを比べるだけなので十分）。 */
const segDist = (
  [px, py]: [number, number],
  [ax, ay]: number[],
  [bx, by]: number[],
): number => {
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len
    ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len))
    : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
};

const edgeDist = (point: [number, number], polygon: Polygon): number => {
  let d = Infinity;
  for (const ring of polygon.coordinates) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      d = Math.min(d, segDist(point, ring[j], ring[i]));
    }
  }
  return d;
};

/**
 * ピンを立てる、区域の内側の点を返す。いちばん大きい Polygon の中で、縁から最も離れた点を
 * 格子で探す（凹んだ形でも外に出ない）。区域が空なら undefined。
 */
export const labelPoint = (
  fc: FeatureCollection<Polygon>,
): [number, number] | undefined => {
  const polygon = fc.features
    .map((f) => f.geometry)
    .sort((a, b) => ringArea(b.coordinates[0]) - ringArea(a.coordinates[0]))[0];
  if (!polygon) return undefined;
  const outer = polygon.coordinates[0] as [number, number][];
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of outer) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  const N = 32;
  let best: [number, number] | undefined;
  let bestD = -1;
  // 粗い格子で探してから、いちばん良かった点のまわりを細かい格子で探す
  for (let pass = 0; pass < 2; pass++) {
    const [sx, sy, w, h] =
      pass === 0 || !best
        ? [x0, y0, x1 - x0, y1 - y0]
        : [
            best[0] - (x1 - x0) / N,
            best[1] - (y1 - y0) / N,
            (2 * (x1 - x0)) / N,
            (2 * (y1 - y0)) / N,
          ];
    for (let i = 0; i <= N; i++) {
      for (let j = 0; j <= N; j++) {
        const p: [number, number] = [sx + (w * i) / N, sy + (h * j) / N];
        if (!inPolygon(p, polygon)) continue;
        const d = edgeDist(p, polygon);
        if (d > bestD) {
          bestD = d;
          best = p;
        }
      }
    }
  }
  return best ?? outer[0];
};

/** 町字の名前（NJA の `metadata.machiAza` の項目）。 */
export type TownName = { oaza_cho?: string; chome?: string; koaza?: string };

/** 名前の比較用。全角・半角と、ヶ・ケ、ヵ・カの違いをそろえる。 */
const normalizeName = (name: string): string =>
  name.normalize('NFKC').replace(/[ヶヵ]/g, (c) => (c === 'ヶ' ? 'ケ' : 'カ'));

/**
 * 町丁・字の区域として扱うか。水面調査区と、KEY_CODE が市区町村まで（5 桁以下）しか無い
 * 区域（所属の決まっていない島など）は扱わない。
 */
const isTownArea = (f: Towns['features'][number]): boolean =>
  f.properties.HCODE === '8101' && f.properties.KEY_CODE.length > 5;

const byKey = (towns: Towns, key: string): Towns => ({
  type: 'FeatureCollection',
  features: towns.features.filter((f) => f.properties.KEY_CODE === key),
});

/**
 * 町字に対応する町丁・字の区域を返す。飛び地も含めて、同じ KEY_CODE の Polygon をすべて返す。
 *
 * 1. 同じ名前 (S_NAME) の区域があれば、それを返す。名前は大字・町と丁目と小字を続けたもので比べ、
 *    一致する区域が無く小字があれば、大字・町と丁目までで比べる。ただし、位置がその名前で始まる
 *    区域（同じ大字・町の中のより細かい区域）にあれば、そちらを返す。
 *    同じ名前の区域が複数あれば、位置を含むものを返す。
 * 2. 同じ名前の区域が無い（または複数あってどれも位置を含まない）ときは、位置を含む区域を返す。
 *
 * 位置だけで選ぶと、町字の代表点が隣の区域（川の区域など）に落ちたときに隣を塗るので、名前を優先する。
 * @param point 町字の代表点以上に正確な位置。無ければ名前だけで探す。
 */
export const townFor = (
  towns: Towns,
  town: TownName,
  point?: [number, number],
): Towns | undefined => {
  const areas = towns.features.filter(isTownArea);
  const byPoint = () =>
    point ? areas.find((f) => inPolygon(point, f.geometry)) : undefined;
  const base = normalizeName(`${town.oaza_cho ?? ''}${town.chome ?? ''}`);
  const names = town.koaza ? [base + normalizeName(town.koaza), base] : [base];
  for (const [i, name] of names.entries()) {
    if (name === '') continue;
    const same = areas.filter(
      (f) => normalizeName(f.properties.S_NAME ?? '') === name,
    );
    const keys = new Set(same.map((f) => f.properties.KEY_CODE));
    if (keys.size === 0) continue;
    if (i > 0) {
      const hit = byPoint();
      if (hit && normalizeName(hit.properties.S_NAME ?? '').startsWith(name)) {
        return byKey(towns, hit.properties.KEY_CODE);
      }
    }
    if (keys.size === 1) return byKey(towns, [...keys][0]);
    const hit = point && same.find((f) => inPolygon(point, f.geometry));
    if (hit) return byKey(towns, hit.properties.KEY_CODE);
    break;
  }
  const hit = byPoint();
  return hit ? byKey(towns, hit.properties.KEY_CODE) : undefined;
};

/** 都道府県の範囲。`view` は地図を合わせる範囲（離れた島を除く）で、[西, 南, 東, 北]。 */
export type PrefArea = AdminArea & {
  view?: [number, number, number, number];
};

/** 都道府県の範囲を取得する。 */
export const fetchPref = (prefCode: string): Promise<PrefArea> =>
  fetchArea(`${prefCode}.json`);

/** `view` を fitBounds に渡せる形にする。 */
export const viewBounds = (area: PrefArea): Bounds | undefined =>
  area.view
    ? [
        [area.view[0], area.view[1]],
        [area.view[2], area.view[3]],
      ]
    : undefined;

type JaJson = {
  data: {
    code: number;
    point: [number, number];
    cities: { point: [number, number] }[];
  }[];
};
let jaJson: Promise<JaJson> | undefined;

/**
 * 都道府県の広さを、市区町村の代表点の範囲で近似する。都道府県の範囲のデータが無いための代用。
 * 離島（例: 東京都の小笠原村）まで含めると地図が海ばかりになるので、都道府県庁からの距離が
 * 中央値の 4 倍を超える代表点は外す。
 */
export const prefBounds = async (
  prefCode: string,
): Promise<Bounds | undefined> => {
  jaJson ??= getJson<JaJson>(ADDRESS_API);
  let json: JaJson;
  try {
    json = await jaJson;
  } catch (e) {
    jaJson = undefined;
    throw e;
  }
  const pref = json.data.find((p) =>
    String(p.code).padStart(6, '0').startsWith(prefCode),
  );
  if (!pref) return undefined;
  const [ox, oy] = pref.point;
  const dist = ([x, y]: [number, number]) => Math.hypot(x - ox, y - oy);
  const points = pref.cities.map((c) => c.point);
  const sorted = points.map(dist).sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
  const near = points.filter((p) => dist(p) <= Math.max(median * 4, 0.05));
  return boundsOf([pref.point, ...near]);
};

const boundsOf = (points: [number, number][]): Bounds | undefined => {
  if (points.length === 0) return undefined;
  let [x0, y0, x1, y1] = [180, 90, -180, -90];
  for (const [x, y] of points) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return [
    [x0, y0],
    [x1, y1],
  ];
};

/** 範囲の外接矩形。 */
export const areaBounds = (
  fc: FeatureCollection<Polygon>,
): Bounds | undefined =>
  boundsOf(
    fc.features.flatMap((f) => f.geometry.coordinates[0] as [number, number][]),
  );

/** 都道府県と市区町村の範囲（geolonia/japanese-admins）の、ファイルに出典が無いときの出典。 */
export const ADMINS_ATTRIBUTION =
  '<a href="https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N03-2026.html" target="_blank" rel="noopener">「国土数値情報（行政区域データ）」（国土交通省）</a>を加工して作成';

/** 町丁・字の区域（geolonia/e-stat-boundary-2020）の出典。 */
export const E_STAT_ATTRIBUTION =
  '<a href="https://www.e-stat.go.jp/" target="_blank" rel="noopener">「令和2年国勢調査 小地域（町丁・字等別）境界データ」（政府統計の総合窓口(e-Stat)）</a>を加工して作成';

/**
 * 都道府県・市区町村の範囲の出典。ファイルの先頭の `attribution` を使い、無ければ
 * {@link ADMINS_ATTRIBUTION} にする。元データが変わっても、出典がデータと一緒に切り替わる。
 */
export const adminsAttribution = (area: AdminArea | undefined): string => {
  const attribution = area?.attribution;
  return typeof attribution === 'string' && attribution.trim() !== ''
    ? attribution
    : ADMINS_ATTRIBUTION;
};

const removeArea = (map: GeoloniaMap): void => {
  for (const id of [LINE_ID, FILL_ID]) {
    if (map.getLayer(id)) map.removeLayer(id);
  }
  if (map.getSource(SOURCE_ID)) map.removeSource(SOURCE_ID);
};

/** `data-address-color` を書かないときの、範囲の塗りと輪郭線の色。 */
export const DEFAULT_AREA_COLOR = '#1e6ec8';

/**
 * 色として使えなかった値。{@link areaColor} はこの値をすぐ既定の色にするので、住所を書き換えるたびに
 * 同じ値を MapLibre に渡して（MapLibre の `console.error` と）警告が並ぶことはない。警告は値ごとに 1 回。
 */
const rejectedColors = new Set<string>();

const warnColor = (value: string, reason: string): void => {
  if (rejectedColors.has(value)) return;
  rejectedColors.add(value);
  const shown = value.length > 80 ? `${value.slice(0, 80)}...` : value;
  // eslint-disable-next-line no-console
  console.warn(
    `[Geolonia] data-address-color: ignored "${shown}", ${reason} The default color is used.`,
  );
};

/**
 * `data-address-color` の値を、範囲を描く色にする。空なら既定の色。
 * ブラウザが CSS の色として読めない値は、警告を出して既定の色にする。
 * CSS では読めても MapLibre が読めない色（`lab()`、`color-mix()` など）は、描くときに {@link applyArea} が確かめる。
 */
export const areaColor = (value: string | undefined): string => {
  const trimmed = String(value ?? '').trim();
  if (!trimmed || rejectedColors.has(trimmed)) return DEFAULT_AREA_COLOR;
  if (
    typeof CSS !== 'undefined' &&
    typeof CSS.supports === 'function' &&
    !CSS.supports('color', trimmed)
  ) {
    warnColor(trimmed, 'it is not a CSS color.');
    return DEFAULT_AREA_COLOR;
  }
  return trimmed;
};

/**
 * 描いている範囲の色を変える。範囲を描いていなければ何もしない。
 * MapLibre が読めない色は、`setPaintProperty` が値を変えずに終わるので、警告を出して既定の色にする。
 */
const paintArea = (map: GeoloniaMap, color: string): void => {
  if (!map.getLayer(FILL_ID)) return;
  if (map.getPaintProperty(FILL_ID, 'fill-color') === color) return;
  map.setPaintProperty(FILL_ID, 'fill-color', color);
  if (map.getPaintProperty(FILL_ID, 'fill-color') !== color) {
    warnColor(color, 'MapLibre GL JS cannot read it as a color.');
    if (color !== DEFAULT_AREA_COLOR) paintArea(map, DEFAULT_AREA_COLOR);
    return;
  }
  map.setPaintProperty(LINE_ID, 'line-color', color);
};

const applyArea = (
  map: GeoloniaMap,
  fc: FeatureCollection<Polygon> | undefined,
  attribution: string | undefined,
  color: string,
): void => {
  if (!fc || fc.features.length === 0) {
    removeArea(map);
    return;
  }
  const source = map.getSource(SOURCE_ID) as
    { setData?: (d: unknown) => void; attribution?: string } | undefined;
  if (
    source?.setData &&
    source.attribution === attribution &&
    map.getLayer(FILL_ID)
  ) {
    source.setData(fc);
    paintArea(map, color);
    return;
  }
  removeArea(map);
  map.addSource(SOURCE_ID, { type: 'geojson', data: fc, attribution });
  // MapLibre は読めない色の層を足さずに終わる（例外は投げない）ので、足せなければ既定の色で足し直す。
  for (const c of color === DEFAULT_AREA_COLOR
    ? [color]
    : [color, DEFAULT_AREA_COLOR]) {
    map.addLayer({
      id: FILL_ID,
      type: 'fill',
      source: SOURCE_ID,
      paint: { 'fill-color': c, 'fill-opacity': 0.15 },
    });
    if (map.getLayer(FILL_ID)) {
      map.addLayer({
        id: LINE_ID,
        type: 'line',
        source: SOURCE_ID,
        paint: { 'line-color': c, 'line-width': 2 },
      });
      return;
    }
    warnColor(c, 'MapLibre GL JS cannot read it as a color.');
  }
};

/** スタイルがまだ読めていないときに MapLibre が投げる例外か。 */
const isStyleNotLoaded = (e: unknown): boolean =>
  e instanceof Error && /not done loading/i.test(e.message);

/**
 * 地図ごとの、範囲を描く色。drawArea と setAreaColor が最後に受け取った色で、
 * スタイルを待っている間に色を変えられても、待ち終えた drawArea はこの色で描く。
 */
const areaColors = new WeakMap<GeoloniaMap, string>();

/** 地図ごとの、最後に呼ばれた drawArea の番号。古い呼び出しは描かずに終わる。 */
const drawSeq = new WeakMap<GeoloniaMap, number>();

/**
 * 範囲を、その出典を付けて描く。範囲が無い（空）なら、描いたものと出典表示を消す。
 * 出典は source の `attribution` で出すので、出典が変わったら source を作り直す。
 *
 * `isStyleLoaded()` は、範囲の GeoJSON を読み込んでいる間も false になり、`load` は地図ごとに
 * 1 回しか発火しないので、それでは待たない。描いてみて、スタイルがまだ読めていなければ
 * `styledata` を待って描き直す。続けて呼ばれたときは、最後の呼び出しだけを描く。
 * 失敗しても reject せず、警告を出す。
 */
export const drawArea = async (
  map: GeoloniaMap,
  fc?: FeatureCollection<Polygon>,
  attribution?: string,
  color = DEFAULT_AREA_COLOR,
): Promise<void> => {
  const seq = (drawSeq.get(map) ?? 0) + 1;
  drawSeq.set(map, seq);
  areaColors.set(map, color);
  for (;;) {
    if (drawSeq.get(map) !== seq) return;
    try {
      // 待っている間にほかの地図がこの色を使えないと分かったら、MapLibre に渡さず既定の色で描く。
      applyArea(map, fc, attribution, areaColor(areaColors.get(map) ?? color));
      return;
    } catch (e) {
      if (!isStyleNotLoaded(e)) {
        // eslint-disable-next-line no-console
        console.warn(
          `[Geolonia] data-address: failed to draw the area (${e instanceof Error ? e.message : String(e)})`,
        );
        return;
      }
    }
    await new Promise<void>((resolve) => {
      map.once('styledata', () => resolve());
    });
  }
};

/**
 * 描いている範囲の色だけを変える（`data-address-color` を書き換えたとき）。
 * 範囲をまだ描いていなければ、スタイルを待っている drawArea がこの色で描く。
 */
export const setAreaColor = (map: GeoloniaMap, color: string): void => {
  areaColors.set(map, color);
  try {
    paintArea(map, areaColor(color));
  } catch (e) {
    // eslint-disable-next-line no-console
    console.warn(
      `[Geolonia] data-address-color: failed to change the color (${e instanceof Error ? e.message : String(e)})`,
    );
  }
};
