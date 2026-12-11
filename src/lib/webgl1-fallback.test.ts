import { describe, it, expect, afterEach, vi } from 'vitest';
import { hasWebGL2, loadWebGL1Bundle, webgl1BundleUrl, WEBGL1_BUNDLE_FILENAME } from './webgl1-fallback';

const EMBED_URL = 'https://cdn.geolonia.com/v1/embed?geolonia-api-key=YOUR-API-KEY';
const WEBGL1_URL = 'https://cdn.geolonia.com/v1/embed-webgl1.js?geolonia-api-key=YOUR-API-KEY';

const makeCurrentScript = (attributes: Record<string, string> = {}): HTMLScriptElement => {
  const script = document.createElement('script');
  script.src = EMBED_URL;
  for (const [name, value] of Object.entries(attributes)) {
    script.setAttribute(name, value);
  }
  document.body.appendChild(script);
  return script;
};

afterEach(() => {
  vi.restoreAllMocks();
  document.head.innerHTML = '';
  document.body.innerHTML = '';
});

describe('webgl1BundleUrl', () => {
  it('同じディレクトリの embed-webgl1.js を指し、クエリを引き継ぐ', () => {
    expect(webgl1BundleUrl(EMBED_URL, 'https://example.com/')).toBe(WEBGL1_URL);
  });

  it('版のディレクトリも保つ', () => {
    expect(webgl1BundleUrl('https://cdn.geolonia.com/embed/v6.1.0/embed', 'https://example.com/')).toBe(
      `https://cdn.geolonia.com/embed/v6.1.0/${WEBGL1_BUNDLE_FILENAME}`,
    );
  });

  it('相対 URL は base から解決し、ハッシュは落とす', () => {
    expect(webgl1BundleUrl('../embed?x=1#top', 'http://localhost:3000/e2e/page.html')).toBe(
      'http://localhost:3000/embed-webgl1.js?x=1',
    );
  });
});

describe('hasWebGL2', () => {
  it('webgl2 のコンテキストを作れれば true を返し、すぐ手放す', () => {
    const loseContext = vi.fn();
    const getContext = vi.fn().mockReturnValue({
      getExtension: (name: string) => (name === 'WEBGL_lose_context' ? { loseContext } : null),
    });
    vi.spyOn(document, 'createElement').mockReturnValue({ getContext } as unknown as HTMLCanvasElement);

    expect(hasWebGL2()).toBe(true);
    expect(getContext).toHaveBeenCalledWith('webgl2');
    expect(loseContext).toHaveBeenCalledOnce();
  });

  it('webgl2 のコンテキストが null なら false を返す', () => {
    const getContext = vi.fn().mockReturnValue(null);
    vi.spyOn(document, 'createElement').mockReturnValue({ getContext } as unknown as HTMLCanvasElement);

    expect(hasWebGL2()).toBe(false);
  });

  it('getContext が例外を投げても false を返す', () => {
    const getContext = vi.fn().mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(document, 'createElement').mockReturnValue({ getContext } as unknown as HTMLCanvasElement);

    expect(hasWebGL2()).toBe(false);
  });
});

describe('loadWebGL1Bundle', () => {
  it('解析中の通常の <script> からは document.write で書き込み、属性を引き継ぐ', () => {
    const current = makeCurrentScript({ nonce: 'abc', crossorigin: 'anonymous', referrerpolicy: 'no-referrer' });
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    const write = vi.spyOn(document, 'write').mockImplementation((html: string) => {
      // jsdom の document.write は解析中の文書を前提にしないので、書き込みを要素の追加で再現する
      const template = document.createElement('template');
      template.innerHTML = html;
      current.after(template.content);
    });

    const script = loadWebGL1Bundle(document, current);

    expect(write).toHaveBeenCalledOnce();
    const html = write.mock.calls[0][0];
    expect(html).toContain(`src="${WEBGL1_URL}"`);
    expect(html).toContain('nonce="abc"');
    expect(html).toContain('crossorigin="anonymous"');
    expect(html).toContain('referrerpolicy="no-referrer"');
    expect(script).not.toBeNull();
    expect(script?.src).toBe(WEBGL1_URL);
  });

  it('URL の & は属性の中でエスケープする', () => {
    const current = makeCurrentScript();
    current.src = `${EMBED_URL}&a="b"`;
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    const write = vi.spyOn(document, 'write').mockImplementation(() => {});

    loadWebGL1Bundle(document, current);

    const html = write.mock.calls[0][0];
    expect(html).toContain('&amp;a=%22b%22');
    expect(html).not.toMatch(/src="[^"]*"[^ >]/);
  });

  it('書き込みが無視されたときは、<script> 要素を直後に足す', () => {
    const current = makeCurrentScript();
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    vi.spyOn(document, 'write').mockImplementation(() => {});

    const script = loadWebGL1Bundle(document, current);

    expect(script?.src).toBe(WEBGL1_URL);
    expect(current.nextSibling).toBe(script);
  });

  it.each([
    ['async', { async: '' }, 'loading'],
    ['defer', { defer: '' }, 'loading'],
    ['解析後', {}, 'complete'],
  ] as const)('%s の <script> では document.write を使わず、要素を足す', (_, attributes, readyState) => {
    const current = makeCurrentScript({
      ...attributes,
      nonce: 'abc',
      crossorigin: 'use-credentials',
      referrerpolicy: 'origin',
    });
    vi.spyOn(document, 'readyState', 'get').mockReturnValue(readyState);
    const write = vi.spyOn(document, 'write');

    const script = loadWebGL1Bundle(document, current);

    expect(write).not.toHaveBeenCalled();
    expect(script?.src).toBe(WEBGL1_URL);
    expect(script?.nonce).toBe('abc');
    expect(script?.crossOrigin).toBe('use-credentials');
    expect(script?.getAttribute('referrerpolicy')).toBe('origin');
    expect(current.nextSibling).toBe(script);
  });

  it('今の <script> が分からなければ、何も足さずにエラーを出す', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(loadWebGL1Bundle(document, null)).toBeNull();
    expect(error).toHaveBeenCalledOnce();
    expect(document.querySelectorAll('script')).toHaveLength(0);
  });
});
