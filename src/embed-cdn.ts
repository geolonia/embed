/**
 * @file Entry for the CDN `embed`.
 *
 * npm の `dist/embed.js`（`src/embed.ts`）と同じものを、WebGL2 が使えるときだけ動かす。
 * WebGL2 が無ければ v6 版は動かさず、MapLibre GL JS v5 で作った `embed-webgl1.js` を
 * 読み込む（`src/lib/webgl1-fallback.ts` を参照）。
 *
 * `require` は呼んだときに初めてモジュールを評価するので、WebGL2 が無い環境では
 * v6 版のコード（`window.geolonia` の設定や地図の描画）は走らない。
 */

import type * as Embed from './embed';
import { hasWebGL2, loadWebGL1Bundle } from './lib/webgl1-fallback';

let embed: typeof Embed | undefined;
if (hasWebGL2()) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  embed = require('./embed');
} else {
  loadWebGL1Bundle();
}

// UMD の `geoloniaEmbed` に、これまでと同じ値を出す。v5 版を読んだときは、v5 版が上書きする。
export const geolonia = embed?.geolonia;
export const Map = embed?.Map;
export const Marker = embed?.Marker;
export const SimpleStyle = embed?.SimpleStyle;
export const embedVersion = embed?.embedVersion;
