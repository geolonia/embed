import { test, expect, Page } from '@playwright/test';
import { TEST_URL, mockGeoloniaTiles, recordRequests, waitForStyleLoad } from './helper';

/**
 * CDN の `embed` は、WebGL2 が使えないと MapLibre GL JS v5 で作った `embed-webgl1.js` を
 * 読み込む（embed#613）。headless Chromium は WebGL2 を持つので、`getContext('webgl2')` が
 * null を返すようにして WebGL1 だけの環境を作る。
 */
const disableWebGL2 = (page: Page) =>
  page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...args: any[]) {
      if (type === 'webgl2') {
        return null;
      }
      return original.call(this, type, ...args);
    } as any;
  });

const isWebGL1Bundle = (url: string) => new URL(url).pathname.endsWith('/embed-webgl1.js');

const getVersion = (page: Page) =>
  page.evaluate(() => (window as any).geolonia.getVersion() as string);

test.describe('WebGL1 へのフォールバック', () => {
  test('WebGL2 が無いと、API キーを引き継いで v5 版を読み込み、地図を描く', async ({ page }) => {
    await disableWebGL2(page);
    await mockGeoloniaTiles(page);
    const requests = recordRequests(page, isWebGL1Bundle);

    await page.goto(`${TEST_URL}/webgl1.html`);
    await waitForStyleLoad(page, '#map');

    expect(requests).toHaveLength(1);
    expect(new URL(requests[0]).searchParams.get('geolonia-api-key')).toBe('YOUR-API-KEY');
    expect(await getVersion(page)).toMatch(/^5\./);
    await expect(page.locator('#map canvas')).toBeVisible();
  });

  test('WebGL2 が無くても、embed の直後のインラインスクリプトから geolonia.Map を使える', async ({ page }) => {
    await disableWebGL2(page);
    await mockGeoloniaTiles(page);

    await page.goto(`${TEST_URL}/webgl1.html`);

    const syncResult = await page.evaluate(() => (window as any).syncResult);
    expect(syncResult.hasMap).toBe(true);
    expect(syncResult.version).toMatch(/^5\./);
    await waitForStyleLoad(page, '#js-map');
  });

  test('async で読み込まれても、v5 版を読み込んで地図を描く', async ({ page }) => {
    await disableWebGL2(page);
    await mockGeoloniaTiles(page);
    const requests = recordRequests(page, isWebGL1Bundle);

    await page.goto(`${TEST_URL}/webgl1-async.html`);
    await waitForStyleLoad(page, '#map');

    expect(requests).toHaveLength(1);
    expect(await getVersion(page)).toMatch(/^5\./);
  });

  test('WebGL2 があれば v5 版は読み込まず、v6 で描く', async ({ page }) => {
    await mockGeoloniaTiles(page);
    const requests = recordRequests(page, isWebGL1Bundle);

    await page.goto(`${TEST_URL}/webgl1.html`);
    await waitForStyleLoad(page, '#map');

    expect(requests).toHaveLength(0);
    expect(await getVersion(page)).toMatch(/^6\./);
    const syncResult = await page.evaluate(() => (window as any).syncResult);
    expect(syncResult.hasMap).toBe(true);
  });
});
