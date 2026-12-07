/**
 * @file `data-address` プラグイン。住所を書いたコンテナの地図を、その住所の位置へ動かして
 * マーカーを立てる。embed 本体とは別のファイル（`plugins/address.js`）で配り、embed 本体の
 * 後に読み込む。
 */

import type { GeoloniaMap } from '@geolonia/maps-core';
import type { EmbedAttributes, EmbedPlugin } from '../../types';
import { geocode, zoomForLevel, type GeocodeResult } from './geocode';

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
const addMarker = (
  map: GeoloniaMap,
  target: HTMLElement,
  atts: EmbedAttributes,
  center: [number, number],
) => {
  if (atts.marker !== 'on') return;
  const { Marker, Popup } = window.geolonia;
  if (!Marker || !Popup) return;

  let marker: InstanceType<typeof Marker> | undefined;
  if (atts.customMarker) {
    let customEl: HTMLElement | null = null;
    try {
      customEl = document.querySelector<HTMLElement>(String(atts.customMarker));
    } catch {
      // 不正なセレクタは、見つからなかったものとして既定のマーカーに戻す。
    }
    if (customEl) {
      const [x, y] = String(atts.customMarkerOffset || '0, 0')
        .split(',')
        .map((n) => Number(n.trim()));
      customEl.style.display = 'block';
      marker = new Marker({
        element: customEl,
        offset: [x || 0, y || 0],
      });
    }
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
};

/** 位置の細かさに合わせたズームで、アニメーションなしで動かす。`data-zoom` があれば優先する。 */
const moveTo = (
  map: GeoloniaMap,
  target: HTMLElement,
  result: GeocodeResult,
) => {
  const specified = Number.parseFloat(target.dataset.zoom ?? '');
  map.jumpTo({
    center: result.center,
    zoom: Number.isFinite(specified) ? specified : zoomForLevel(result.level),
  });
};

/**
 * 住所を位置にして、地図を動かしてマーカーを立てる。`geocode` は差し替えられる（テスト用）。
 *
 * - `data-lat` と `data-lng` の両方があるときは、そちらが優先で、何もしない。
 * - 住所の解決中は、既定の位置の地図が見えないよう、地図の絵を隠す。成功しても失敗しても
 *   必ず戻す。
 * - 失敗したら、地図は既定の位置のまま、コンソールにエラーを出す。結果は
 *   `data-address-status`（`ok`、`not-found`、`error`）に書く。
 */
export const placeByAddress = async (
  map: GeoloniaMap,
  target: HTMLElement,
  atts: EmbedAttributes,
  resolve: typeof geocode = geocode,
): Promise<void> => {
  const address = target.dataset.address?.trim();
  if (!address) return;
  if (isPresent(target.dataset.lat) && isPresent(target.dataset.lng)) return;

  const removal = watchRemoval(map);
  const canvasContainer = map.getCanvasContainer();
  canvasContainer.style.visibility = 'hidden';
  let status: AddressStatus = 'error';
  try {
    const result = await resolve(address);
    if (removal.removed) return;
    moveTo(map, target, result);
    addMarker(map, target, atts, result.center);
    status = 'ok';
  } catch (e) {
    status =
      (e as { code?: string })?.code === 'ZERO_RESULTS' ? 'not-found' : 'error';
    // eslint-disable-next-line no-console
    console.error(
      `[Geolonia] data-address: ${e instanceof Error ? e.message : String(e)}`,
    );
  } finally {
    if (!removal.removed) {
      canvasContainer.style.visibility = '';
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
