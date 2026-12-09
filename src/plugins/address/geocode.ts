// NJA は webpack が plugins/address.js へ同梱する。実行時には解決されないので
// devDependencies に置いており、`@geolonia/embed` を入れた利用者には入らない。
// eslint-disable-next-line import-x/no-extraneous-dependencies
import {
  normalize,
  type NormalizeResult,
} from '@geolonia/normalize-japanese-addresses';

/** `geocode()` が reject するときの `code`。 */
export type GeocodeErrorCode =
  /** 入力が空です。 */
  | 'INVALID_REQUEST'
  /** 住所を特定できませんでした。 */
  | 'ZERO_RESULTS'
  /** 住所データの取得に失敗しました。 */
  | 'ERROR';

/** `geocode()` が失敗したときに reject される Error。 */
export class GeocodeError extends Error {
  readonly code: GeocodeErrorCode;

  constructor(message: string, code: GeocodeErrorCode) {
    super(message);
    this.name = 'GeocodeError';
    this.code = code;
  }
}

export type GeocodeResult = {
  /** 位置。[経度, 緯度] の順。 */
  center: [number, number];
  /**
   * `center` の正確さ。1 都道府県、2 市区町村、3 丁目・町字、
   * 8 住居表示住所・地番の代表点。
   */
  level: number;
  /**
   * 住所をどこまで読み取れたか（NJA の `level`）。1 都道府県、2 市区町村、3 町字、
   * 8 住居表示住所・地番。`level`（位置の正確さ）とは別で、例えば「東京都台東区上野」は
   * 町字まで読めず `matchedLevel` が 2 になる。
   */
  matchedLevel: number;
  /** 都道府県コード（2 桁、例 `13`）。都道府県まで読めなければ無い。 */
  prefCode?: string;
  /** 行政区域コード（5 桁、例 `13106`）。市区町村まで読めなければ無い。 */
  adminCode?: string;
  /**
   * 町字の名前（住所データの大字・町、丁目、小字）。町字まで読めなければ無い。
   * 町丁・字の区域を名前で探すのに使う。
   */
  town?: { oaza_cho?: string; chome?: string; koaza?: string };
};

type Point = NonNullable<NormalizeResult['point']>;

// 住所データを取りに行ってから、答えが無いと見なすまでの時間。
const TIMEOUT_MS = 10_000;

/**
 * `point.level` ごとの、地図で見せるズーム。幅 512px 程度の地図に、都道府県、
 * 市区町村、町丁目、番地がそれぞれ収まる大きさ。maps-react の `geocode()` が返す
 * 範囲（中心から端までが 180 / 2^9、2^12、2^15、2^18 度）と同じ広さに合わせてある。
 */
const ZOOM_BY_LEVEL: Record<number, number> = {
  1: 9,
  2: 12,
  3: 15,
  8: 18,
};

/** 未知の `level` に使うズーム。maps-react と同じく、最も広い都道府県の広さ。 */
const FALLBACK_ZOOM = ZOOM_BY_LEVEL[1];

/** `point.level` に合うズームを返す。 */
export const zoomForLevel = (level: number): number =>
  ZOOM_BY_LEVEL[level] ?? FALLBACK_ZOOM;

const isValidPoint = (p: Point): boolean =>
  Number.isFinite(p.lat) &&
  Number.isFinite(p.lng) &&
  Math.abs(p.lat) <= 90 &&
  Math.abs(p.lng) <= 180;

// NJA が市区町村まで読み取ったのに位置を返さなかった場合に、市区町村の代表点で
// 補う。例: 都道府県を省いた「府中市」。
const cityPoint = (r: NormalizeResult): Point | undefined => {
  const lngLat = r.metadata?.city?.point;
  if (!r.city || !lngLat) return undefined;
  return { lat: lngLat[1], lng: lngLat[0], level: 2 };
};

/**
 * 日本の住所を検索して、位置と正確さを返す。
 *
 * 住所データは持たず、検索したときに住所データ API から必要な分を取得する。
 * 失敗すると、`code` を持つ {@link GeocodeError} で reject する。
 */
export const geocode = async (address: string): Promise<GeocodeResult> => {
  const input = typeof address === 'string' ? address.trim() : '';
  if (!input) {
    throw new GeocodeError('an address is required.', 'INVALID_REQUEST');
  }

  let r: NormalizeResult;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // NJA は途中で止められないので、応答の無い通信で待ち続けないよう、一定時間で
    // 見切る。
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(
        () => reject(new Error(`no answer in ${TIMEOUT_MS / 1000}s`)),
        TIMEOUT_MS,
      );
    });
    r = await Promise.race([normalize(input), timeout]);
  } catch (e) {
    throw new GeocodeError(
      `failed to load address data (${e instanceof Error ? e.message : String(e)}).`,
      'ERROR',
    );
  } finally {
    clearTimeout(timer);
  }

  const point = r.point ?? cityPoint(r);
  if (!point) {
    throw new GeocodeError(`no result for "${input}".`, 'ZERO_RESULTS');
  }
  // 座標は住所データ由来で、壊れた行からは NaN が来うる。
  if (!isValidPoint(point)) {
    throw new GeocodeError(
      `the address data has invalid coordinates for "${input}".`,
      'ERROR',
    );
  }
  // 全国地方公共団体コード（6 桁、先頭 0 は数値で落ちる）から、都道府県コードと、
  // 検査数字を除いた 5 桁の行政区域コードを作る。
  const lgCode = (n: number | undefined) =>
    typeof n === 'number' ? String(n).padStart(6, '0') : undefined;
  const pref = lgCode(r.metadata?.prefecture?.code);
  const city = r.city ? lgCode(r.metadata?.city?.code) : undefined;
  const ma = r.metadata?.machiAza;
  return {
    center: [point.lng, point.lat],
    level: point.level,
    matchedLevel: r.level,
    prefCode: pref?.slice(0, 2),
    adminCode: city?.slice(0, 5),
    town: ma
      ? { oaza_cho: ma.oaza_cho, chome: ma.chome, koaza: ma.koaza }
      : undefined,
  };
};
