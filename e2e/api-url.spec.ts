import { test, expect } from '@playwright/test';
import { TEST_URL, mockGeoloniaTiles, waitForStyleLoad } from './helper';

// data-api-url は embed の parse-atts.ts が maps-core の apiUrl に渡す (#603)。
// ここでは、スタイルの `https://api.geolonia.com/v1/sources` を指すソースが、
// data-api-url を書いた地図では、その URL (ページ基準で解決した相対 URL) から
// 取得されることを確かめる。書かない地図は従来どおり api.geolonia.com から取る。
const TILEJSON = JSON.stringify({
  tilejson: '2.2.0',
  tiles: ['https://tileserver.geolonia.com/test/{z}/{x}/{y}.pbf'],
  minzoom: 0,
  maxzoom: 14,
});

test.describe('data-api-url → maps-core apiUrl (wrapper-only)', () => {
  test('data-api-url を書いた地図だけが /sources をその URL から取得する', async ({
    page,
  }) => {
    await mockGeoloniaTiles(page);

    // 後から登録した route が優先される。
    await page.route(/cdn\.geolonia\.com\/style\/api-url-test\/ja\.json/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          version: 8,
          glyphs: '/glyphs/{fontstack}/{range}.pbf',
          sources: {
            geolonia: {
              type: 'vector',
              url: 'https://api.geolonia.com/v1/sources',
            },
          },
          layers: [
            {
              id: 'background',
              type: 'background',
              paint: { 'background-color': '#cccccc' },
            },
          ],
        }),
      }),
    );

    const fakeApi: string[] = [];
    await page.route(/\/fake-api\/v1\/sources/, (route) => {
      fakeApi.push(route.request().url());
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: TILEJSON,
      });
    });
    const defaultApi: string[] = [];
    await page.route(/api\.geolonia\.com\/v1\/sources/, (route) => {
      defaultApi.push(route.request().url());
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: TILEJSON,
      });
    });

    await page.goto(`${TEST_URL}/api-url.html`);
    await waitForStyleLoad(page, '#with-api-url');
    await waitForStyleLoad(page, '#default');

    expect(fakeApi).toHaveLength(1);
    const fake = new URL(fakeApi[0]);
    expect(fake.origin).toBe(new URL(TEST_URL).origin);
    expect(fake.pathname).toBe('/fake-api/v1/sources');
    expect(fake.searchParams.get('key')).toBe('YOUR-API-KEY');

    expect(defaultApi).toHaveLength(1);
    expect(new URL(defaultApi[0]).pathname).toBe('/v1/sources');
  });
});
