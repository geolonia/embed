'use strict';

import type { ControlPosition } from 'maplibre-gl';
import type { FeatureCollection } from 'geojson';
import {
  getLang,
  keyring,
  type ChoroplethOptions,
  type CircleOptions,
  type ColorMap,
  type ExtrusionColorOptions,
  type ExtrusionHeightOptions,
  type ExtrusionOptions,
  type GeoloniaMapOptions,
  type HeatmapOptions,
  type MaskOptions,
  type RasterTilesOptions,
} from '@geolonia/maps-core';
import type { EmbedAttributes } from '../types';

type ParseAttsParams = {
  interactive?: boolean;
};

/**
 * Read the `data-*` attributes off a map container and normalise them into the
 * embed's `EmbedAttributes` shape (string values, `'on'`/`'off'` flags).
 *
 * This is the value handed to registered plugins, so its shape is kept stable
 * for backward compatibility. The map itself is constructed from
 * {@link attsToOptions}, which converts these into a typed
 * `GeoloniaMapOptions` for maps-core.
 */
export default (
  container: HTMLElement,
  params: ParseAttsParams = {},
): EmbedAttributes => {
  // HTMLElement なら dataset は必ずあるが、plain object を渡していた頃の経路の
  // 保険として残している。HTMLElement.dataset は readonly なのでキャストする。
  if (!container.dataset) {
    (container as unknown as { dataset: DOMStringMap }).dataset = {};
  }

  // Check if using Geolonia style or external style
  const style = container.dataset.style || 'geolonia/basic-v2';
  keyring.isGeoloniaStyle = keyring.isGeoloniaStyleCheck(style);

  return {
    lat: 0,
    lng: 0,
    zoom: 0,
    bearing: 0,
    pitch: 0,
    hash: 'off',
    marker: 'on',
    markerColor: '#E4402F',
    openPopup: 'off',
    customMarker: '',
    customMarkerOffset: '0, 0',
    gestureHandling: params.interactive === false ? 'off' : 'on',
    navigationControl: params.interactive === false ? 'off' : 'on',
    geolocateControl: 'off',
    fullscreenControl: 'off',
    scaleControl: 'off',
    geoloniaControl: 'on',
    geojson: '',
    simpleVector: '',
    cluster: 'on',
    clusterColor: '#ff0000',
    style: 'geolonia/basic-v2',
    // `data-lang` が指定されていれば、末尾の `...container.dataset` がその生の値で
    // 上書きする (plugin にはこの生の値が渡る)。maps-core へは attsToOptions が
    // ja / en / auto に正規化して渡す。この値が残るのは `data-lang` が未指定のときだけ。
    lang: getLang(),
    plugin: 'off',
    key: keyring.apiKey,
    apiUrl: `https://api.geolonia.com/${keyring.stage}`,
    stage: keyring.stage,
    loader: 'on',
    minZoom: '',
    maxZoom: 20,
    '3d': '',
    ...container.dataset,
  };
};

const CONTROL_POSITIONS: ControlPosition[] = [
  'top-right',
  'bottom-right',
  'bottom-left',
  'top-left',
];

/**
 * Convert a `data-*-control` value (`'on'` / `'off'` / a position string) into
 * the `boolean | ControlPosition` maps-core expects.
 */
const controlOption = (att: string | number): boolean | ControlPosition => {
  const value = String(att).toLowerCase();
  if ((CONTROL_POSITIONS as string[]).includes(value)) {
    return value as ControlPosition;
  }
  return value === 'on';
};

/**
 * Decide whether a value is a CSS selector pointing at an inline element
 * (e.g. a `<script type="application/json">`) rather than a URL / path.
 */
const isCssSelector = (value: string): Element | false => {
  if (/^https?:\/\//.test(value) || /^\.?\.?\//.test(value)) {
    return false;
  }
  try {
    return document.querySelector(value) || false;
  } catch {
    return false;
  }
};

/**
 * Whether maps-core's `isURL` treats the value as a URL (absolute, or relative
 * starting with `/`, `.` or `..`). Kept in step with maps-core, which does not
 * export it.
 */
const isUrlForMapsCore = (value: string): boolean =>
  /^https?:\/\//.test(value) || /^\//.test(value) || /^\.\.?/.test(value);

/**
 * Check only the top-level shape. Features without a geometry still reach
 * maps-core, which logs the failure with `console.error`.
 */
const isFeatureCollection = (value: unknown): value is FeatureCollection =>
  typeof value === 'object' &&
  value !== null &&
  (value as { type?: unknown }).type === 'FeatureCollection' &&
  Array.isArray((value as { features?: unknown }).features);

const warnGeojson = (value: string, reason: string): undefined => {
  const shown = value.length > 80 ? `${value.slice(0, 80)}...` : value;
  // eslint-disable-next-line no-console
  console.warn(`[Geolonia] data-geojson: ignored "${shown}", ${reason}`);
  return undefined;
};

/**
 * Resolve a `data-geojson` value into what maps-core's SimpleStyle accepts:
 * a URL string, or the FeatureCollection in the inline element a CSS selector
 * points at.
 *
 * Any other value (inline JSON, a relative path without `./`, a selector that
 * matches nothing, an element whose content is empty, not JSON or not a
 * FeatureCollection) is ignored with a `console.warn`, so the rest of the map
 * still works (https://github.com/geolonia/embed/issues/570).
 */
const resolveGeojson = (
  value: string,
): string | FeatureCollection | undefined => {
  const el = isCssSelector(value);
  if (el) {
    const text = (el.textContent ?? '').trim();
    if (text === '') {
      return warnGeojson(value, 'the element it points at is empty.');
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return warnGeojson(
        value,
        'the content of the element is not valid JSON.',
      );
    }
    if (!isFeatureCollection(parsed)) {
      return warnGeojson(
        value,
        'the content of the element is not a GeoJSON FeatureCollection.',
      );
    }
    return parsed;
  }
  if (isUrlForMapsCore(value)) {
    return value;
  }
  return warnGeojson(
    value,
    'which is neither a URL (https://..., /..., ./... or ../...) nor a CSS selector of an element with a FeatureCollection.',
  );
};

/**
 * Normalise `data-lang` into the `'ja' | 'en' | 'auto'` maps-core accepts.
 * maps-core passes the value on to the gesture handling control, which only
 * knows `ja` and `en` (https://github.com/geolonia/embed/issues/571). The
 * mapping matches maps-core's own style language: `ja` and `ja-jp` are
 * Japanese, `auto` and an empty value follow the browser, and everything else
 * (compared case-sensitively) is English.
 */
const normalizeLang = (value: unknown): 'ja' | 'en' | 'auto' => {
  const lang = String(value ?? '');
  if (lang === '' || lang === 'auto') {
    return 'auto';
  }
  return lang === 'ja' || lang === 'ja-jp' ? 'ja' : 'en';
};

/**
 * Split a comma-separated list. Commas inside parentheses (`rgb(0, 0, 0)`) are
 * part of the item, not separators. Items are trimmed and empty ones dropped.
 */
const splitList = (value: string): string[] => {
  const items: string[] = [];
  let depth = 0;
  let current = '';
  for (const char of value) {
    if (char === '(') depth++;
    if (char === ')') depth = Math.max(0, depth - 1);
    if (char === ',' && depth === 0) {
      items.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  items.push(current);
  return items.map((c) => c.trim()).filter((c) => c !== '');
};

/** Split a comma-separated list of CSS colors (see {@link splitList}). */
const parseColors = (value: string): string[] => splitList(value);

/**
 * Index of the last `:` outside parentheses, or -1. CSS colors have no `:`
 * outside parentheses, so the last one separates the value from the color and
 * a value may itself contain `:` (`10:30:#ff0000`).
 */
const lastPairSeparator = (item: string): number => {
  let depth = 0;
  let index = -1;
  for (let i = 0; i < item.length; i++) {
    const char = item[i];
    if (char === '(') depth++;
    if (char === ')') depth = Math.max(0, depth - 1);
    if (char === ':' && depth === 0) index = i;
  }
  return index;
};

/**
 * Read a `-colors` attribute as either a list of colors or a value-to-color
 * map (maps-core's `ColorMap`).
 *
 * - When no item has a `value:color` pair, it is a list of colors, as before.
 * - When at least one item has a pair, it is a map. Items without a pair and
 *   pairs with an empty color are ignored with a `console.warn`. The value and
 *   the color are trimmed, so `: #fff` maps the empty value. A later pair for
 *   the same value wins.
 *
 * Returns `undefined` when nothing usable is left, so maps-core uses its
 * default colors (an empty map would paint every feature in the fallback
 * color instead).
 */
const parseColorsOrMap = (
  value: string,
  attribute: string,
): string[] | ColorMap | undefined => {
  const items = splitList(value);
  if (!items.some((item) => lastPairSeparator(item) !== -1)) {
    return items.length > 0 ? items : undefined;
  }
  // On `{}`, assigning to `__proto__` goes to the prototype setter (which drops
  // a string) instead of creating a key, so a `__proto__` value would be lost.
  const map: ColorMap = Object.create(null) as ColorMap;
  let size = 0;
  for (const item of items) {
    const index = lastPairSeparator(item);
    const color = index === -1 ? '' : item.slice(index + 1).trim();
    if (color === '') {
      // eslint-disable-next-line no-console
      console.warn(
        `[Geolonia] ${attribute}: ignored "${item}", which is not a "value:color" pair with a color.`,
      );
      continue;
    }
    map[item.slice(0, index).trim()] = color;
    size++;
  }
  return size > 0 ? map : undefined;
};

/**
 * Parse `"min,max"` into a range, or `undefined` when it is not two numbers
 * with min < max (a reversed range would paint everything in one color).
 */
const parseRange = (value: string): [number, number] | undefined => {
  const parts = value.split(',').map((n) => n.trim());
  if (parts.length !== 2 || parts.some((n) => n === '')) {
    return undefined;
  }
  const [min, max] = parts.map(Number);
  if (!Number.isFinite(min) || !Number.isFinite(max) || min >= max) {
    return undefined;
  }
  return [min, max];
};

/**
 * Convert `data-choropleth` / `data-heatmap` / `data-circle-*` into maps-core's
 * data-driven options. The `-colors` / `-range` attributes only apply when the
 * attribute that turns the drawing on is present.
 */
const dataDrivenOptions = (
  atts: EmbedAttributes,
): Pick<GeoloniaMapOptions, 'choropleth' | 'heatmap' | 'circle'> => {
  const options: Pick<GeoloniaMapOptions, 'choropleth' | 'heatmap' | 'circle'> =
    {};

  if (atts.choropleth) {
    const choropleth: ChoroplethOptions = { property: String(atts.choropleth) };
    const colors = atts.choroplethColors
      ? parseColorsOrMap(
          String(atts.choroplethColors),
          'data-choropleth-colors',
        )
      : undefined;
    if (colors) {
      choropleth.colors = colors;
    }
    const range = atts.choroplethRange
      ? parseRange(String(atts.choroplethRange))
      : undefined;
    if (range) {
      choropleth.range = range;
    }
    options.choropleth = choropleth;
  }

  const heatmapValue = String(atts.heatmap ?? '').trim();
  const heatmapFlag = heatmapValue.toLowerCase();
  if (heatmapValue && heatmapFlag !== 'off') {
    const heatmap: HeatmapOptions = {};
    if (heatmapFlag !== 'on') {
      heatmap.weight = heatmapValue;
    }
    if (atts.heatmapColors) {
      heatmap.colors = parseColors(String(atts.heatmapColors));
    }
    options.heatmap = heatmap;
  }

  if (atts.circleSize || atts.circleColor) {
    const circle: CircleOptions = {};
    if (atts.circleSize) {
      circle.size = String(atts.circleSize);
    }
    if (atts.circleColor) {
      circle.color = String(atts.circleColor);
    }
    const colors = atts.circleColors
      ? parseColorsOrMap(String(atts.circleColors), 'data-circle-colors')
      : undefined;
    if (colors) {
      circle.colors = colors;
    }
    options.circle = circle;
  }

  return options;
};

/**
 * Read a numeric attribute, or `undefined` when it is empty or not a finite
 * number. `Number('')` is `0`, so empty strings are checked first.
 */
const finiteNumber = (value: unknown): number | undefined => {
  if (value === undefined || String(value).trim() === '') {
    return undefined;
  }
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
};

/**
 * Convert `data-api-url` into maps-core's `apiUrl` option. Only an explicit
 * attribute is passed, so maps-core still builds the default from the stage.
 * A relative URL is resolved against the page, as v5 fetched it from the page's
 * origin. maps-core throws on a value that is not an http(s) URL, which would
 * stop the map from being created, so such a value is ignored with a
 * `console.warn` and the map uses the default API.
 */
const apiUrlOption = (value: string | undefined): string | undefined => {
  const trimmed = String(value ?? '').trim();
  if (!trimmed) {
    return undefined;
  }
  let url: URL | undefined;
  try {
    url = new URL(trimmed, document.baseURI);
  } catch {
    url = undefined;
  }
  if (!url || (url.protocol !== 'http:' && url.protocol !== 'https:')) {
    const shown = trimmed.length > 80 ? `${trimmed.slice(0, 80)}...` : trimmed;
    // eslint-disable-next-line no-console
    console.warn(
      `[Geolonia] data-api-url: ignored "${shown}", it is not an http(s) URL.`,
    );
    return undefined;
  }
  return url.href;
};

/**
 * Convert `data-raster-tiles` and its `-attribution` / `-opacity` / `-size` /
 * `-min-zoom` / `-max-zoom` attributes into maps-core's `rasterTiles` option.
 * The other attributes only apply when `data-raster-tiles` is present.
 * Values maps-core would reject (a URL without `{z}`/`{x}`/`{y}`, an opacity
 * outside 0 to 1) are passed through; maps-core warns about or clamps them.
 */
const rasterTilesOption = (
  atts: EmbedAttributes,
): RasterTilesOptions | undefined => {
  const url = String(atts.rasterTiles ?? '').trim();
  if (!url) {
    return undefined;
  }
  const rasterTiles: RasterTilesOptions = { url };
  const attribution = String(atts.rasterTilesAttribution ?? '').trim();
  if (attribution) {
    rasterTiles.attribution = attribution;
  }
  const opacity = finiteNumber(atts.rasterTilesOpacity);
  if (opacity !== undefined) {
    rasterTiles.opacity = opacity;
  }
  const tileSize = finiteNumber(atts.rasterTilesSize);
  if (tileSize !== undefined) {
    rasterTiles.tileSize = tileSize;
  }
  const minZoom = finiteNumber(atts.rasterTilesMinZoom);
  if (minZoom !== undefined) {
    rasterTiles.minZoom = minZoom;
  }
  const maxZoom = finiteNumber(atts.rasterTilesMaxZoom);
  if (maxZoom !== undefined) {
    rasterTiles.maxZoom = maxZoom;
  }
  return rasterTiles;
};

/** Read a string attribute trimmed, or `undefined` when it is empty. */
const trimmed = (value: unknown): string | undefined => {
  const text = String(value ?? '').trim();
  return text === '' ? undefined : text;
};

/**
 * Convert `data-extrusion` and its `-max-height` / `-height-scale` /
 * `-height-range` / `-color` / `-colors` / `-color-range` attributes into
 * maps-core's `extrusion` option. The other attributes only apply when
 * `data-extrusion` is present. Values that cannot be read (not a finite number,
 * not a `min,max` range) are left out so maps-core uses its defaults.
 */
const extrusionOption = (
  atts: EmbedAttributes,
): string | ExtrusionOptions | undefined => {
  const property = trimmed(atts.extrusion);
  if (!property) {
    return undefined;
  }

  const height: ExtrusionHeightOptions = { property };
  const maxHeight = finiteNumber(atts.extrusionMaxHeight);
  if (maxHeight !== undefined) {
    height.maxHeight = maxHeight;
  }
  const heightScale = finiteNumber(atts.extrusionHeightScale);
  if (heightScale !== undefined) {
    height.heightScale = heightScale;
  }
  const heightRange = atts.extrusionHeightRange
    ? parseRange(String(atts.extrusionHeightRange))
    : undefined;
  if (heightRange) {
    height.range = heightRange;
  }

  // 色のプロパティを省略すると、maps-core は高さと同じプロパティで色分けする。
  const color: ExtrusionColorOptions = {
    property: trimmed(atts.extrusionColor) ?? property,
  };
  const colors = atts.extrusionColors
    ? parseColorsOrMap(String(atts.extrusionColors), 'data-extrusion-colors')
    : undefined;
  if (colors) {
    color.colors = colors;
  }
  const colorRange = atts.extrusionColorRange
    ? parseRange(String(atts.extrusionColorRange))
    : undefined;
  if (colorRange) {
    color.range = colorRange;
  }

  if (Object.keys(height).length === 1 && Object.keys(color).length === 1) {
    return color.property === property
      ? property
      : { height: property, color: color.property };
  }
  return { height, color };
};

/**
 * Convert `data-mask` and its `-color` / `-opacity` / `-outline` attributes
 * into maps-core's `mask` option. The other attributes only apply when
 * `data-mask` is present. `data-mask` is passed as is (trimmed); maps-core
 * reports a value that is not a URL with `console.error` and adds no mask.
 */
const maskOption = (
  atts: EmbedAttributes,
): string | MaskOptions | undefined => {
  const geojson = trimmed(atts.mask);
  if (!geojson) {
    return undefined;
  }
  const mask: MaskOptions = { geojson };
  const color = trimmed(atts.maskColor);
  if (color) {
    mask.color = color;
  }
  const opacity = finiteNumber(atts.maskOpacity);
  if (opacity !== undefined) {
    mask.opacity = opacity;
  }
  if (
    String(atts.maskOutline ?? '')
      .trim()
      .toLowerCase() === 'on'
  ) {
    mask.outline = true;
  }
  return Object.keys(mask).length === 1 ? geojson : mask;
};

/**
 * Convert normalised {@link EmbedAttributes} into a typed `GeoloniaMapOptions`
 * for maps-core's `GeoloniaMap` constructor.
 *
 * `center` is only set when both `data-lat` and `data-lng` are present so that
 * maps-core keeps its default marker gating (marker requires a center) and
 * GeoJSON `fitBounds` (skipped only when an explicit center is given).
 */
export const attsToOptions = (
  container: HTMLElement,
  atts: EmbedAttributes,
): GeoloniaMapOptions => {
  const options: GeoloniaMapOptions = {
    container,
    style: String(atts.style),
    lang: normalizeLang(atts.lang),
    bearing: parseFloat(String(atts.bearing)) || 0,
    pitch: parseFloat(String(atts.pitch)) || 0,
    zoom: parseFloat(String(atts.zoom)) || 0,
    hash: atts.hash === 'on',
    marker: atts.marker === 'on',
    markerColor: String(atts.markerColor),
    openPopup: atts.openPopup === 'on',
    loader: atts.loader !== 'off',
    gestureHandling: atts.gestureHandling !== 'off',
    navigationControl: controlOption(atts.navigationControl),
    geolocateControl: controlOption(atts.geolocateControl),
    fullscreenControl: controlOption(atts.fullscreenControl),
    scaleControl: controlOption(atts.scaleControl),
    geoloniaControl: controlOption(atts.geoloniaControl),
    cluster: atts.cluster === 'on',
    clusterColor: String(atts.clusterColor),
    '3d': atts['3d'] === 'on',
  };

  const apiKey = String(atts.key || '');
  if (apiKey) {
    options.apiKey = apiKey;
  }
  const stage = String(atts.stage || '');
  if (stage) {
    options.stage = stage;
  }
  const apiUrl = apiUrlOption(container.dataset?.apiUrl);
  if (apiUrl) {
    options.apiUrl = apiUrl;
  }

  const dataset = container.dataset || {};
  const hasLat = dataset.lat !== undefined && dataset.lat !== '';
  const hasLng = dataset.lng !== undefined && dataset.lng !== '';
  if (hasLat && hasLng) {
    options.center = [
      parseFloat(String(atts.lng)),
      parseFloat(String(atts.lat)),
    ];
  }

  if (atts.customMarker) {
    options.customMarker = String(atts.customMarker);
  }
  if (atts.customMarkerOffset) {
    const [x, y] = String(atts.customMarkerOffset)
      .split(',')
      .map((n) => Number(n.trim()));
    options.customMarkerOffset = [x || 0, y || 0];
  }

  if (atts.geojson) {
    const geojson = resolveGeojson(String(atts.geojson));
    if (geojson !== undefined) {
      options.geojson = geojson;
    }
  }
  if (atts.simpleVector) {
    options.simpleVector = String(atts.simpleVector);
  }
  Object.assign(options, dataDrivenOptions(atts));

  // `globe` / `mercator` 以外の値は maps-core が console.error に出して無視する。
  const projection = String(atts.projection ?? '').trim();
  if (projection) {
    options.projection = projection as GeoloniaMapOptions['projection'];
  }
  const rasterTiles = rasterTilesOption(atts);
  if (rasterTiles) {
    options.rasterTiles = rasterTiles;
  }
  const extrusion = extrusionOption(atts);
  if (extrusion) {
    options.extrusion = extrusion;
  }
  const mask = maskOption(atts);
  if (mask) {
    options.mask = mask;
  }

  if (
    atts.minZoom !== '' &&
    (Number(atts.minZoom) === 0 || Number(atts.minZoom))
  ) {
    options.minZoom = Number(atts.minZoom);
  }
  if (
    atts.maxZoom !== '' &&
    (Number(atts.maxZoom) === 0 || Number(atts.maxZoom))
  ) {
    options.maxZoom = Number(atts.maxZoom);
  }

  return options;
};
