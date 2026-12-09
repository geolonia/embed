import { describe, it, expect, vi, afterEach } from 'vitest';

const normalize = vi.fn();
vi.mock('@geolonia/normalize-japanese-addresses', () => ({ normalize }));

const { geocode, zoomForLevel } = await import('./geocode');
import type { GeocodeError } from './geocode';

afterEach(() => {
  normalize.mockReset();
  vi.useRealTimers();
});

const reject = async (address: string) => {
  try {
    await geocode(address);
  } catch (e) {
    return e as GeocodeError;
  }
  throw new Error('geocode did not reject');
};

describe('geocode', () => {
  it('位置を [経度, 緯度] と level で返す', async () => {
    normalize.mockResolvedValue({
      point: { lat: 35.715329, lng: 139.773549, level: 3 },
    });
    expect(await geocode(' 東京都台東区上野公園 ')).toEqual({
      center: [139.773549, 35.715329],
      level: 3,
    });
    expect(normalize).toHaveBeenCalledWith('東京都台東区上野公園');
  });

  it('町字まで読めたら、町字の名前 (大字・町、丁目、小字) を town で返す', async () => {
    normalize.mockResolvedValue({
      level: 3,
      point: { lat: 35.79, lng: 139.7, level: 3 },
      metadata: {
        machiAza: {
          machiaza_id: '0030001',
          oaza_cho: '浮間',
          chome: '一丁目',
          point: [139.7, 35.79],
        },
      },
    });
    expect((await geocode('東京都北区浮間一丁目')).town).toEqual({
      oaza_cho: '浮間',
      chome: '一丁目',
      koaza: undefined,
    });
  });

  it('町字まで読めなければ town は無い', async () => {
    normalize.mockResolvedValue({
      level: 2,
      point: { lat: 35.75, lng: 139.72, level: 2 },
    });
    expect((await geocode('東京都北区')).town).toBeUndefined();
  });

  it('空の入力は住所データを取りに行かずに INVALID_REQUEST', async () => {
    const e = await reject('  ');
    expect(e.code).toBe('INVALID_REQUEST');
    expect(normalize).not.toHaveBeenCalled();
  });

  it('位置が無ければ ZERO_RESULTS', async () => {
    normalize.mockResolvedValue({ pref: '', level: 0 });
    expect((await reject('あいうえお')).code).toBe('ZERO_RESULTS');
  });

  it('市区町村まで読めて位置が無いときは、市区町村の代表点(level 2)で補う', async () => {
    normalize.mockResolvedValue({
      city: '府中市',
      metadata: { city: { point: [139.477, 35.669] } },
    });
    expect(await geocode('府中市')).toEqual({
      center: [139.477, 35.669],
      level: 2,
    });
  });

  it.each([
    { lat: NaN, lng: 139, level: 3 },
    { lat: 35, lng: Infinity, level: 3 },
    { lat: 91, lng: 139, level: 3 },
    { lat: 35, lng: 181, level: 3 },
  ])('壊れた座標は ERROR: %o', async (point) => {
    normalize.mockResolvedValue({ point });
    expect((await reject('x')).code).toBe('ERROR');
  });

  it('住所データの取得に失敗したら ERROR', async () => {
    normalize.mockRejectedValue(new Error('network'));
    const e = await reject('東京都');
    expect(e.code).toBe('ERROR');
    expect(e.message).toContain('network');
  });

  it('10 秒答えが無ければ ERROR', async () => {
    vi.useFakeTimers();
    normalize.mockReturnValue(new Promise(() => {}));
    const pending = reject('東京都');
    await vi.advanceTimersByTimeAsync(10_000);
    const e = await pending;
    expect(e.code).toBe('ERROR');
    expect(e.message).toContain('no answer in 10s');
  });
});

describe('zoomForLevel', () => {
  it('level に合うズームを返す', () => {
    expect([1, 2, 3, 8].map(zoomForLevel)).toEqual([9, 12, 15, 18]);
  });

  it('未知の level は都道府県のズーム', () => {
    expect(zoomForLevel(0)).toBe(9);
    expect(zoomForLevel(5)).toBe(9);
  });
});
