/**
 * @file `data-address` プラグイン。住所を書いたコンテナの地図を、その住所の位置へ動かして
 * マーカーを立てる。embed 本体とは別のファイル（`plugins/address.js`）で配り、embed 本体の
 * 後に読み込む。
 */

import type { GeoloniaMap } from '@geolonia/maps-core';
import type { EmbedAttributes, EmbedPlugin } from '../../types';
import { geocode, zoomForLevel, type GeocodeResult } from './geocode';
import {
  E_STAT_ATTRIBUTION,
  adminsAttribution,
  areaBounds,
  areaColor,
  drawArea,
  setAreaColor,
  fetchAdmin,
  fetchPref,
  fetchTowns,
  townFor,
  inArea,
  labelPoint,
  prefBounds,
  viewBounds,
  type Bounds,
} from './area';

/** `data-address-status` に書く、処理の結果。 */
export type AddressStatus = 'ok' | 'not-found' | 'error';

const isPresent = (value: string | undefined): value is string =>
  value !== undefined && value !== '';

/** 地図が `remove()` された後は、地図の操作が例外になるので印を付けて避ける。 */
const watchRemoval = (map: GeoloniaMap) => {
  const state = { removed: false };
  map.once('remove', () => {
    state.removed = true;
  });
  return state;
};

/**
 * 緯度経度のときに maps-core が立てるマーカーと同じものを立てる。
 * `data-marker`、`data-marker-color`、`data-custom-marker`、`data-custom-marker-offset`、
 * `data-open-popup` と、コンテナの中の HTML（`data-popup-content`）を同じに扱う。
 */
/** data-custom-marker の要素。無いか、セレクタが不正なら undefined（既定のマーカーにする）。 */
const findCustomMarker = (atts: EmbedAttributes): HTMLElement | undefined => {
  if (!atts.customMarker) return undefined;
  try {
    return (
      document.querySelector<HTMLElement>(String(atts.customMarker)) ??
      undefined
    );
  } catch {
    return undefined;
  }
};

const addMarker = (
  map: GeoloniaMap,
  target: HTMLElement,
  atts: EmbedAttributes,
  center: [number, number],
  customElement?: HTMLElement,
) => {
  if (atts.marker !== 'on') return undefined;
  const { Marker, Popup } = window.geolonia;
  if (!Marker || !Popup) return undefined;

  let marker: InstanceType<typeof Marker> | undefined;
  if (customElement) {
    const [x, y] = String(atts.customMarkerOffset || '0, 0')
      .split(',')
      .map((n) => Number(n.trim()));
    customElement.style.display = 'block';
    marker = new Marker({
      element: customElement,
      offset: [x || 0, y || 0],
    });
  }
  marker ??= new Marker({ color: String(atts.markerColor) });
  marker.setLngLat(center).addTo(map);

  const content = target.dataset.popupContent;
  if (content) {
    marker.setPopup(new Popup({ offset: [0, -25] }).setHTML(content));
    if (atts.openPopup === 'on') {
      marker.togglePopup();
    }
  }
  marker.getElement().classList.add('geolonia-clickable-marker');
  return marker;
};

/** 位置の細かさに合わせたズームで、アニメーションなしで動かす。`data-zoom` があれば優先する。 */
/** data-address を空にしたときに戻す範囲。北方領土から与那国島まで（遠い離島は含めない）。 */
const JAPAN_BOUNDS: Bounds = [
  [122.9, 24.0],
  [149.0, 45.6],
];

const moveTo = (
  map: GeoloniaMap,
  target: HTMLElement,
  result: GeocodeResult,
  center: [number, number],
  bounds: Bounds | undefined,
  animate: boolean,
) => {
  const specified = Number.parseFloat(target.dataset.zoom ?? '');
  if (!Number.isFinite(specified) && bounds) {
    // fitBounds は bearing を省くと北を上に戻すので、今の方位を渡す。
    map.fitBounds(bounds, {
      padding: 24,
      maxZoom: 15,
      animate,
      bearing: map.getBearing(),
    });
    return;
  }
  const camera = {
    center,
    zoom: Number.isFinite(specified) ? specified : zoomForLevel(result.level),
  };
  if (animate) map.easeTo(camera);
  else map.jumpTo(camera);
};

type Marker = NonNullable<ReturnType<typeof addMarker>>;

/** 1 つのコンテナの表示の状態。`data-address` が変わるたびに使い回す。 */
type Placement = {
  /** 何回目の解決か。古い解決の結果を捨てるのに使う。 */
  seq: number;
  marker?: Marker;
  /** data-custom-marker で使った要素。マーカーを立て直すときに使い回す。 */
  customEl?: HTMLElement;
  /** 最初の解決が済んだか。最初だけ地図の絵を隠し、アニメーションしない。 */
  shown: boolean;
};

const placements = new WeakMap<HTMLElement, Placement>();

/**
 * 住所を位置にして、地図を動かす。`geocode` は差し替えられる（テスト用）。
 *
 * - 都道府県までしか読めなければ、その都道府県の広さに合わせる。
 * - 市区町村まで読めれば、市区町村の範囲を描いて、範囲に合わせる。
 * - 町字より細かく読めれば、町丁・字の区域（無ければ市区町村の範囲）を描き、位置にマーカーを立てる。
 * - `data-lat` と `data-lng` の両方があるときは、そちらが優先で、何もしない。
 * - 最初の解決中は、既定の位置の地図が見えないよう、地図の絵を隠す。
 * - 失敗したら、地図はそのまま、コンソールにエラーを出す。結果は
 *   `data-address-status`（`ok`、`not-found`、`error`）に書く。
 */
export const placeByAddress = async (
  map: GeoloniaMap,
  target: HTMLElement,
  atts: EmbedAttributes,
  resolve: typeof geocode = geocode,
): Promise<void> => {
  if (isPresent(target.dataset.lat) && isPresent(target.dataset.lng)) return;
  let placement = placements.get(target);
  if (!placement) {
    placement = { seq: 0, shown: false };
    placements.set(target, placement);
  }
  const seq = ++placement.seq;
  const current = () => placement.seq === seq;
  const address = target.dataset.address?.trim();
  if (!address) {
    // 前の呼び出しが最初の住所を調べている間に空にされたら、その呼び出しは古くなって絵を戻さないので、ここで戻す。
    map.getCanvasContainer().style.visibility = '';
    placement.marker?.remove();
    placement.marker = undefined;
    void drawArea(map);
    // 住所で一度動かした地図だけ戻す。最初から空なら、data-lat などで決めた位置のままにする。
    if (placement.shown)
      map.fitBounds(JAPAN_BOUNDS, { padding: 24, bearing: map.getBearing() });
    delete target.dataset.addressStatus;
    delete target.dataset.addressLevel;
    return;
  }

  const removal = watchRemoval(map);
  const first = !placement.shown;
  const canvasContainer = map.getCanvasContainer();
  if (first) canvasContainer.style.visibility = 'hidden';
  let status: AddressStatus = 'error';
  try {
    const result = await resolve(address);
    if (removal.removed || !current()) return;

    const warn = (e: unknown) => {
      // eslint-disable-next-line no-console
      console.warn(
        `[Geolonia] data-address: ${e instanceof Error ? e.message : String(e)}`,
      );
      return undefined;
    };
    let area;
    let attribution;
    let bounds;
    let pin = result.center;
    if (result.matchedLevel === 1 && result.prefCode) {
      // 都道府県: 範囲を描き、`view` に合わせる。ファイルが無ければ代表点からの近似に合わせる。
      const pref = await fetchPref(result.prefCode).catch(warn);
      area = pref;
      attribution = adminsAttribution(pref);
      bounds =
        (pref && viewBounds(pref)) ??
        (await prefBounds(result.prefCode).catch(() => undefined));
    } else if (result.adminCode) {
      const adminCode = result.adminCode;
      const [city, towns] = await Promise.all([
        fetchAdmin(adminCode).catch(warn),
        // 町字まで分かれば、町字と同じ名前の区域、無ければ位置を含む区域を塗る。
        // 町字に代表点が無いと位置は市区町村の代表点になり、別の町丁・字を指すので、位置では選ばない。
        // 見つからなければ市区町村の範囲を塗る。
        result.matchedLevel >= 3 && (result.level >= 3 || result.town)
          ? fetchTowns(adminCode).catch(warn)
          : undefined,
      ]);
      const town = towns
        ? townFor(
            towns,
            result.town ?? {},
            result.level >= 3 ? result.center : undefined,
          )
        : undefined;
      area = town ?? city;
      attribution = town ? E_STAT_ATTRIBUTION : adminsAttribution(city);
      // 位置が町字の代表点（または市区町村の代表点）で、塗った町丁・字の区域の外にあるときは、
      // ピンを区域の内側に立てる。代表点と e-Stat の区域は出典が違い、川沿いなどで食い違う。
      // 住居表示・地番の位置 (level 8) は、区域の外でもそのまま使う。
      if (town && result.level < 8 && !inArea(town, result.center)) {
        pin = labelPoint(town) ?? result.center;
      }
      if (result.matchedLevel === 2 && city) bounds = areaBounds(city);
      if (result.matchedLevel === 3 && town) bounds = areaBounds(town);
    }
    if (removal.removed || !current()) return;

    placement.marker?.remove();
    placement.marker = undefined;
    void drawArea(
      map,
      area,
      attribution,
      areaColor(target.dataset.addressColor),
    );
    moveTo(map, target, result, pin, bounds, !first);
    if (result.matchedLevel >= 3) {
      // 前のマーカーの remove() は要素を DOM から外すので、最初に見つけた要素を使い回す。
      placement.customEl ??= findCustomMarker(atts);
      placement.marker = addMarker(map, target, atts, pin, placement.customEl);
    }
    target.dataset.addressLevel = String(result.matchedLevel);
    status = 'ok';
  } catch (e) {
    if (!current()) return;
    delete target.dataset.addressLevel;
    status =
      (e as { code?: string })?.code === 'ZERO_RESULTS' ? 'not-found' : 'error';
    // eslint-disable-next-line no-console
    console.error(
      `[Geolonia] data-address: ${e instanceof Error ? e.message : String(e)}`,
    );
  } finally {
    if (!removal.removed && current()) {
      canvasContainer.style.visibility = '';
      // 住所で地図を動かしたときだけ立てる（空にしたときに日本全体へ戻すかの判断に使う）。
      if (status === 'ok') placement.shown = true;
      target.dataset.addressStatus = status;
    }
  }
};

export const addressPlugin: EmbedPlugin<{ address?: string }> = (
  map,
  target,
  atts,
) => {
  void placeByAddress(map, target, atts);
  // `data-address` を書き換えると、その住所へ動き直す（インクリメンタル検索用）。
  // `data-address-color` を書き換えたら、描いている範囲の色を変える。色だけなら住所は調べ直さない。
  // 両方を同時に書き換えたときも、先に色を変える（住所が見つからず範囲が残っても新しい色になる）。
  const observer = new MutationObserver((records) => {
    const changed = (name: string) =>
      records.some((r) => r.attributeName === name);
    if (changed('data-address-color')) {
      setAreaColor(map, areaColor(target.dataset.addressColor));
    }
    if (changed('data-address')) {
      void placeByAddress(map, target, atts);
    }
  });
  observer.observe(target, {
    attributes: true,
    attributeFilter: ['data-address', 'data-address-color'],
  });
  map.once('remove', () => observer.disconnect());
};

if (typeof window !== 'undefined') {
  if (window.geolonia?.registerPlugin) {
    window.geolonia.registerPlugin(addressPlugin);
  } else {
    // eslint-disable-next-line no-console
    console.error(
      '[Geolonia] plugins/address.js must be loaded after embed. data-address is ignored.',
    );
  }
}
