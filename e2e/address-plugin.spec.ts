import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import {
  TEST_URL,
  mockGeoloniaTiles,
  waitForStyleLoad,
  getCenter,
  getZoom,
} from './helper';

// 住所データ API (NJA が取りに行く) の応答。本物の応答から、このテストで使う
// 町字だけを残したもの。
const fixture = (name: string) =>
  readFileSync(join(__dirname, 'fixtures', 'address', name), 'utf8');

const mockAddressApi = async (page: Page) => {
  await page.route(/japanese-addresses-v2\.geoloniamaps\.com\/api\/ja\.json/, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: fixture('ja.json') }),
  );
  await page.route(/japanese-addresses-v2\.geoloniamaps\.com\/api\/ja\/.+\.json/, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: fixture('taito.json') }),
  );
};

// 範囲のファイル (cdn.geolonia.com の japanese-admins と e-stat-boundary-2020)。
// 台東区 (13106) の市区町村の範囲と町丁・字の区域だけを返し、ほかは 404 にする。
const mockAreas = async (page: Page) => {
  await page.route(/cdn\.geolonia\.com\/japanese-admins\/13\/13106\.json/, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: fixture('admins-13106.json') }),
  );
  await page.route(/cdn\.geolonia\.com\/e-stat-boundary-2020\/13\/13106\.json/, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: fixture('e-stat-13106.json') }),
  );
};

const failAreas = async (page: Page) => {
  await page.route(/cdn\.geolonia\.com\/(japanese-admins|e-stat-boundary-2020)\//, (route) =>
    route.fulfill({ status: 404, body: '' }),
  );
};

/** 地図に描いた範囲の source の、Feature の名前と出典。 */
const drawnArea = async (page: Page, id: string) => {
  const handle = await page.waitForFunction((sel) => {
    const map = (document.querySelector(sel) as unknown as { geoloniaMap?: unknown })?.geoloniaMap as
      | { getSource: (id: string) => { _data?: unknown; serialize: () => { data: { features: { properties: { S_NAME?: string } }[] }; attribution?: string } } | undefined }
      | undefined;
    const src = map?.getSource('geolonia-address-area');
    if (!src) return undefined;
    const { data, attribution } = src.serialize();
    return { names: [...new Set(data.features.map((f) => f.properties.S_NAME))], attribution };
  }, `#${id}`);
  return handle.jsonValue();
};

/** 描いた範囲の、塗りと輪郭線の色。MapLibre が値として受け取った文字列を返す。 */
const areaColors = (page: Page, id: string) =>
  page.evaluate((sel) => {
    const map = (document.querySelector(sel) as unknown as { geoloniaMap: { getLayer: (id: string) => unknown; getPaintProperty: (id: string, name: string) => unknown } }).geoloniaMap;
    if (!map.getLayer('geolonia-address-area-fill')) return undefined;
    return [
      map.getPaintProperty('geolonia-address-area-fill', 'fill-color'),
      map.getPaintProperty('geolonia-address-area-line', 'line-color'),
    ];
  }, `#${id}`);

// 上野公園（level 3 の代表点）
const UENO_PARK = { lng: 139.773549, lat: 35.715329 };

const status = (page: Page, id: string) =>
  page.waitForFunction(
    (sel) => document.querySelector(sel)?.getAttribute('data-address-status'),
    `#${id}`,
  );

const markerCount = (page: Page, id: string) =>
  page.locator(`#${id} .maplibregl-marker`).count();

test.describe('data-address プラグイン', () => {
  test.beforeEach(async ({ page }) => {
    await mockGeoloniaTiles(page);
    await mockAddressApi(page);
  });

  test('町字まで分かれば、町丁・字の区域を塗って出典を出し、マーカーを立てる', async ({ page }) => {
    await mockAreas(page);
    await page.goto(`${TEST_URL}/address.html`);
    await status(page, 'map-address');
    const area = await drawnArea(page, 'map-address');
    expect(area?.names).toEqual(['上野公園']);
    expect(area?.attribution).toContain('e-Stat');
    await expect(page.locator('#map-address .maplibregl-ctrl-attrib')).toContainText('e-Stat');
    expect(await markerCount(page, 'map-address')).toBe(1);
  });

  test('data-address-color の色で範囲を描き、書き換えると色を変える。MapLibre が読めない色は既定の色にする', async ({ page }) => {
    await mockAreas(page);
    const warnings: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'warning') warnings.push(msg.text());
    });
    await page.goto(`${TEST_URL}/address.html`);
    await status(page, 'map-color');
    await expect.poll(() => areaColors(page, 'map-color')).toEqual(['#E4402F', '#E4402F']);
    // 属性を書かない地図は既定の色のまま
    await expect.poll(() => areaColors(page, 'map-address')).toEqual(['#1e6ec8', '#1e6ec8']);

    const setColor = (color: string) =>
      page.evaluate((c) => {
        (document.querySelector('#map-color') as HTMLElement).dataset.addressColor = c;
      }, color);
    await setColor('rgb(0, 128, 0)');
    await expect.poll(() => areaColors(page, 'map-color')).toEqual(['rgb(0, 128, 0)', 'rgb(0, 128, 0)']);

    // CSS では読めるが MapLibre GL JS は読めない色
    await setColor('lab(50% 40 59)');
    await expect.poll(() => areaColors(page, 'map-color')).toEqual(['#1e6ec8', '#1e6ec8']);
    expect(warnings.some((w) => w.includes('data-address-color'))).toBe(true);
  });

  test('data-address を続けて書き換えても、最後の住所の範囲と出典が残る', async ({ page }) => {
    await mockAreas(page);
    await page.goto(`${TEST_URL}/address.html`);
    await status(page, 'map-address');
    const write = (address: string) =>
      page.evaluate((v) => {
        (document.querySelector('#map-address') as HTMLElement).dataset.address = v;
      }, address);
    // 段階と出典の両方が期待どおりになるまで待つ。直前の状態と違う出典を待つので、書き換えが無視されれば時間切れで落ちる。
    const settled = async (level: string, source: string) => {
      await expect.poll(() => page.locator('#map-address').getAttribute('data-address-level')).toBe(level);
      await expect.poll(async () => (await drawnArea(page, 'map-address'))?.attribution ?? '').toContain(source);
      return drawnArea(page, 'map-address');
    };

    // 初期表示は上野公園（町丁・字）なので、まず市区町村の状態にする。
    await write('東京都台東区');
    await settled('2', '国土数値情報');

    // 市区町村の状態から、続けて書き換える。前の住所は今と同じ市区町村で、最後の住所だけが町丁・字。
    await write('東京都台東区');
    await write('東京都台東区上野公園');
    const town = await settled('3', 'e-Stat');
    expect(town?.names).toEqual(['上野公園']);

    // 町丁・字の状態から、続けて書き換える。最後の住所だけが市区町村。
    await write('東京都台東区上野公園');
    await write('東京都台東区');
    await settled('2', '国土数値情報');
  });

  test('市区町村の範囲のファイルに attribution があれば、それを出典に出す', async ({ page }) => {
    await mockAreas(page);
    // 後から足した route が先に使われる
    await page.route(/cdn\.geolonia\.com\/japanese-admins\/13\/13106\.json/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ...JSON.parse(fixture('admins-13106.json')),
          attribution: '<a href="https://example.com/">範囲のファイルの出典</a>を加工して作成',
        }),
      }),
    );
    await page.goto(`${TEST_URL}/address.html`);
    await status(page, 'map-address');
    await page.evaluate(() => {
      (document.querySelector('#map-address') as HTMLElement).dataset.address = '東京都台東区';
    });
    const attrib = page.locator('#map-address .maplibregl-ctrl-attrib');
    await expect(attrib).toContainText('範囲のファイルの出典を加工して作成');
    await expect(attrib).not.toContainText('国土数値情報');
    await expect(attrib.locator('a[href="https://example.com/"]')).toHaveCount(1);
  });

  test('範囲のファイルを取れなくても、住所の位置へ動き、町字の細かさのズームでマーカーが立つ', async ({ page }) => {
    await failAreas(page);
    await page.goto(`${TEST_URL}/address.html`);
    await status(page, 'map-address');
    await waitForStyleLoad(page, '#map-address');
    const center = await getCenter(page, '#map-address');
    expect(center.lng).toBeCloseTo(UENO_PARK.lng, 4);
    expect(center.lat).toBeCloseTo(UENO_PARK.lat, 4);
    expect(await getZoom(page, '#map-address')).toBeCloseTo(15, 1);
    expect(await markerCount(page, 'map-address')).toBe(1);
    // コンテナの中の HTML がポップアップになり、data-open-popup="on" で開く
    await expect(page.locator('#map-address .maplibregl-popup')).toContainText('上野公園');
    // 解決が済んだので、地図の絵は隠れていない
    await expect(page.locator('#map-address .maplibregl-canvas-container')).toHaveCSS('visibility', 'visible');
  });

  test('data-zoom が指定されていれば、位置の細かさより優先する', async ({ page }) => {
    await failAreas(page);
    await page.goto(`${TEST_URL}/address.html`);
    await status(page, 'map-zoom');
    expect(await getZoom(page, '#map-zoom')).toBeCloseTo(10, 1);
  });

  test('data-marker="off" ではマーカーを立てない', async ({ page }) => {
    await failAreas(page);
    await page.goto(`${TEST_URL}/address.html`);
    await status(page, 'map-no-marker');
    const center = await getCenter(page, '#map-no-marker');
    expect(center.lng).toBeCloseTo(UENO_PARK.lng, 4);
    expect(await markerCount(page, 'map-no-marker')).toBe(0);
  });

  test('data-lat と data-lng があるときは住所を使わない', async ({ page }) => {
    await failAreas(page);
    await page.goto(`${TEST_URL}/address.html`);
    await waitForStyleLoad(page, '#map-latlng');
    await expect(page.locator('#map-latlng .maplibregl-marker')).toHaveCount(1);
    const center = await getCenter(page, '#map-latlng');
    expect(center.lng).toBeCloseTo(139, 4);
    expect(center.lat).toBeCloseTo(35, 4);
    expect(await page.locator('#map-latlng').getAttribute('data-address-status')).toBeNull();
  });

  test('見つからない住所でも地図は壊れず、マーカーも立たない', async ({ page }) => {
    await failAreas(page);
    await page.goto(`${TEST_URL}/address.html`);
    await expect.poll(() =>
      page.locator('#map-not-found').getAttribute('data-address-status'),
    ).toBe('not-found');
    await waitForStyleLoad(page, '#map-not-found');
    expect(await markerCount(page, 'map-not-found')).toBe(0);
    // 地図の絵は隠れたままにならない
    await expect(page.locator('#map-not-found .maplibregl-canvas-container')).toHaveCSS('visibility', 'visible');
  });
});

test.describe('data-address プラグイン: 住所データ API が答えないとき', () => {
  test('エラーを出し、地図は壊れない', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    await mockGeoloniaTiles(page);
    await page.route(/japanese-addresses-v2\.geoloniamaps\.com\/.*/, (route) =>
      route.fulfill({ status: 500, body: '' }),
    );
    await page.goto(`${TEST_URL}/address.html`);
    await expect.poll(() =>
      page.locator('#map-address').getAttribute('data-address-status'),
    ).toBe('error');
    await waitForStyleLoad(page, '#map-address');
    expect(await markerCount(page, 'map-address')).toBe(0);
    await expect(page.locator('#map-address .maplibregl-canvas-container')).toHaveCSS('visibility', 'visible');
    expect(errors.some((e) => e.includes('[Geolonia] data-address'))).toBe(true);
  });
});
