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

  test('data-address を続けて書き換えても、最後の住所の範囲と出典が残る', async ({ page }) => {
    await mockAreas(page);
    await page.goto(`${TEST_URL}/address.html`);
    await status(page, 'map-address');
    const write = (address: string) =>
      page.evaluate((v) => {
        (document.querySelector('#map-address') as HTMLElement).dataset.address = v;
      }, address);
    const settled = async (level: string) => {
      await expect.poll(() => page.locator('#map-address').getAttribute('data-address-level')).toBe(level);
      // 描き終わるのを待つ
      await page.waitForTimeout(500);
      return drawnArea(page, 'map-address');
    };

    await write('東京都台東区');
    await write('東京都台東区上野公園');
    const town = await settled('3');
    expect(town?.names).toEqual(['上野公園']);
    expect(town?.attribution).toContain('e-Stat');

    await write('東京都台東区上野公園');
    await write('東京都台東区');
    const city = await settled('2');
    expect(city?.attribution).toContain('国土数値情報');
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
