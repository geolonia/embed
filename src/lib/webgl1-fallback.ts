/**
 * @file WebGL2 が使えない環境で、MapLibre GL JS v5 で作った embed を読み込む。
 *
 * embed が同梱する MapLibre GL JS v6 は WebGL2 が必須で、WebGL1 しか使えない環境では
 * 地図を描けない。v5 は WebGL1 でも動くので、CDN の `embed` は最初に WebGL2 の有無を
 * 調べ、無ければ v6 版を動かさずに、同じ場所に置いた v5 版（`embed-webgl1.js`）を読み込む。
 *
 * @see https://github.com/geolonia/embed/issues/613
 */

/** v5 版のファイル名。CDN では `embed` と同じディレクトリに置く。 */
export const WEBGL1_BUNDLE_FILENAME = 'embed-webgl1.js';

/** 書き込んだ `<script>` を見つけるための属性。 */
const MARKER_ATTRIBUTE = 'data-geolonia-webgl1';

/**
 * WebGL2 のコンテキストを作れるかを調べる。
 *
 * 作ったコンテキストは、ブラウザが同時に持てる数を圧迫しないように、すぐに手放す。
 */
export const hasWebGL2 = (doc: Document = document): boolean => {
  try {
    const gl = doc.createElement('canvas').getContext('webgl2');
    if (!gl) {
      return false;
    }
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
};

/**
 * `embed` の URL から、同じディレクトリにある v5 版の URL を作る。
 *
 * クエリ（`geolonia-api-key` など）はそのまま引き継ぐ。v5 版も自分の `<script>` の
 * URL から API キーを読むため。
 */
export const webgl1BundleUrl = (scriptSrc: string, base: string): string => {
  const url = new URL(scriptSrc, base);
  const lastSlash = url.pathname.lastIndexOf('/');
  url.pathname = `${url.pathname.slice(0, lastSlash + 1)}${WEBGL1_BUNDLE_FILENAME}`;
  url.hash = '';
  return url.toString();
};

const escapeAttribute = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/**
 * v5 版を読み込む `<script>` を、今の `<script>` の直後に置く。
 *
 * 通常の `<script>`（`async` も `defer` も無く、文書の解析中）で読まれたときは、
 * `document.write` で書き込む。書き込んだ `<script>` は今の `<script>` が終わった直後に
 * 同期で実行されるので、後に続くインラインスクリプトから `geolonia` をすぐ使える。
 *
 * `async`、`defer`、後から追加された `<script>` では `document.write` が効かないので、
 * `<script>` 要素を足す。この場合、v5 版は非同期で実行される。
 *
 * @returns v5 版を読み込む `<script>`。今の `<script>` が分からないときは `null`
 */
export const loadWebGL1Bundle = (
  doc: Document = document,
  current: HTMLScriptElement | null = doc.currentScript as HTMLScriptElement | null,
): HTMLScriptElement | null => {
  if (!current || !current.src) {
    // eslint-disable-next-line no-console
    console.error(
      '[Geolonia] WebGL2 is not available, and the MapLibre GL JS v5 build could not be located.',
    );
    return null;
  }

  const src = webgl1BundleUrl(current.src, doc.baseURI);
  // 同じページで embed を 2 回読んでも、それぞれが書き込んだ要素を見分けられるようにする
  const token = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const { nonce, crossOrigin } = current;
  const referrerPolicy = current.getAttribute('referrerpolicy');
  // 後から追加された <script> は、属性が無くても `async` が true になる
  const isAsync = current.async || current.hasAttribute('async');
  const isDefer = current.defer || current.hasAttribute('defer');

  if (doc.readyState === 'loading' && !isAsync && !isDefer) {
    const attributes = [
      `src="${escapeAttribute(src)}"`,
      `${MARKER_ATTRIBUTE}="${token}"`,
      nonce ? `nonce="${escapeAttribute(nonce)}"` : '',
      crossOrigin !== null ? `crossorigin="${escapeAttribute(crossOrigin)}"` : '',
      referrerPolicy ? `referrerpolicy="${escapeAttribute(referrerPolicy)}"` : '',
    ].filter(Boolean);
    doc.write(`<script ${attributes.join(' ')}></script>`);
    const written = doc.querySelector<HTMLScriptElement>(
      `script[${MARKER_ATTRIBUTE}="${token}"]`,
    );
    // ブラウザが書き込みを無視したとき（後から追加された <script> など）は、下で要素を足す
    if (written) {
      return written;
    }
  }

  const script = doc.createElement('script');
  script.src = src;
  script.setAttribute(MARKER_ATTRIBUTE, token);
  if (nonce) {
    script.nonce = nonce;
  }
  if (crossOrigin !== null) {
    script.crossOrigin = crossOrigin;
  }
  if (referrerPolicy) {
    script.setAttribute('referrerpolicy', referrerPolicy);
  }
  if (current.parentNode) {
    current.parentNode.insertBefore(script, current.nextSibling);
  } else {
    doc.head.appendChild(script);
  }
  return script;
};
