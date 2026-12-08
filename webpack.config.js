const path = require('path');
const { BundleAnalyzerPlugin } = require('webpack-bundle-analyzer');
const { BannerPlugin, DefinePlugin } = require('webpack');
const esbuild = require('esbuild');
const fs = require('fs');

/**
 * maplibre-gl v6 の worker を、依存する `maplibre-gl-shared.mjs` ごと自己完結する
 * 1 ファイルへ束ね、その中身を文字列として返す。
 *
 * v6 の worker は `import.meta.url` 基準の実 URL として解決されるが、UMD 出力では
 * webpack が `import.meta.url` をビルドマシンの `file:///...` へ置換してしまい、
 * maplibre はそれを `https?:` でないと判断して worker URL を空文字へフォールバックする
 * （例外もエラーも出ないまま地図だけが出ない）。UMD の利点である単一ファイル配布を保つため、
 * 別ファイルを配るのではなくバンドルへ埋め込む。`src/lib/maplibre-worker.ts` を参照。
 *
 * @see https://github.com/geolonia/embed/issues/518
 * @returns {string} worker のソースコード
 */
const bundleMaplibreWorkerSource = () => {
  const result = esbuild.buildSync({
    entryPoints: [require.resolve('maplibre-gl/dist/maplibre-gl-worker.mjs')],
    bundle: true,
    format: 'esm',
    minify: true,
    write: false,
  });
  return result.outputFiles[0].text;
};

/**
 * バンドルした maplibre-gl のライセンス表記。
 *
 * maplibre-gl のソース先頭には `@license` コメントがあり、通常は terser の
 * extractComments が `<bundle>.js.LICENSE.txt` へ切り出す。ただし terser はコメント単体
 * ではなく「コメントが付いているコード」を基準に扱うため、そのコードが削除・並べ替えされると
 * コメントごと消え、extractComments まで届かない。
 *
 * embed.js は `Object.assign(..., maplibregl, ...)` で名前空間を丸ごと使うので偶然残るが、
 * embed-core.js は一部のシンボルしか使わないため消える。実際 6.0.0-pre.4 の
 * `dist/embed-core.js` は maplibre を同梱しながらライセンス表記が無い状態で公開された
 * （6.0.0-pre.3 までは残っていた）。偶然に頼らず明示する。
 *
 * バージョンは maplibre-gl から読むので手で追従する必要はない。maplibre を同梱しなくなったら
 * この banner も外すこと。
 */
const maplibreLicenseBanner = `/**
* MapLibre GL JS
* @license 3-Clause BSD. Full text of license: https://github.com/maplibre/maplibre-gl-js/blob/v${require('maplibre-gl/package.json').version}/LICENSE.txt
*/`;

const plugins = [
  new DefinePlugin({
    'process.env.MAP_PLATFORM_STAGE': JSON.stringify(process.env.MAP_PLATFORM_STAGE || 'dev'),
    __MAPLIBRE_WORKER_SOURCE__: JSON.stringify(bundleMaplibreWorkerSource()),
  }),
  new BannerPlugin({
    banner: maplibreLicenseBanner,
    raw: true,
    entryOnly: true,
  }),
];
if (process.env.ANALYZE === 'true') {
  plugins.push(new BundleAnalyzerPlugin());
}

const sharedConfig = {
  plugins: plugins,
  module: {
    rules: [
      {
        // maplibre-gl v6 は worker URL のフォールバック経路で
        // `new URL(expr, import.meta.url)` を使う。webpack はこれを解決できない
        // asset 参照と見なして "Critical dependency" を警告し、dist ディレクトリ全体の
        // context module を作る。worker は DefinePlugin による埋め込みで解決済みで
        // この経路には到達しないため、maplibre に限って `new URL()` の asset 解釈を切る。
        test: /[\\/]node_modules[\\/]maplibre-gl[\\/].+\.mjs$/,
        parser: { url: false },
      },
      {
        test: /\.svg$/,
        use: {
          loader: 'svg-inline-loader',
        },
      },
      {
        test: /\.ts$/,
        use: {
          loader: 'ts-loader',
          options: {
            configFile: 'tsconfig.build.json',
          },
        },
        exclude: /node_modules/,
      },
      {
        test: /\.css$/,
        use: ['style-loader', 'css-loader'],
      },
    ],
  },
  resolve: {
    extensions: ['.ts', '.js'],
  },
};

const embedConfig = {
  name: 'embed',
  ...sharedConfig,
  entry: './src/embed.ts',
  output: {
    path: path.join(__dirname, 'dist'),
    filename: 'embed.js',
    chunkFilename: path.join('embed-chunks', '[chunkhash].js'),
    clean: true,
    publicPath: 'auto',
    library: {
      name: 'geoloniaEmbed',
      type: 'umd',
    },
  },
};

const embedCoreConfig = {
  name: 'embed-core',
  dependencies: ['embed'],
  ...sharedConfig,
  entry: './src/embed-core.ts',
  output: {
    path: path.join(__dirname, 'dist'),
    filename: 'embed-core.js',
    chunkFilename: path.join('embed-chunks', '[chunkhash].js'),
    clean: false,
    publicPath: 'auto',
    library: {
      name: 'geoloniaEmbedCore',
      type: 'umd',
    },
  },
};

/**
 * `data-address` プラグイン。embed 本体とは別の 1 ファイルとして配る。`@geolonia/
 * normalize-japanese-addresses`（minify して gzip で 20 KB 前後）を同梱するので、
 * `data-address` を使わないページの embed 本体は大きくならない。
 *
 * maplibre-gl は同梱しない。プラグインは実行時に `window.geolonia` の `Marker` と
 * `Popup` を使い、`@geolonia/maps-core` からは型だけを取り込む。maplibre の banner や
 * worker の埋め込みも要らないので、`sharedConfig` の plugins は使わない。
 * 単体で読み込める script として出すので `library` は付けない。
 */
// NJA は package.json を exports へ出していないので、main のパスから読む。
const njaVersion = JSON.parse(
  fs.readFileSync(
    path.join(
      path.dirname(require.resolve('@geolonia/normalize-japanese-addresses')),
      '..',
      'package.json',
    ),
    'utf8',
  ),
).version;

const addressPluginConfig = {
  name: 'plugin-address',
  dependencies: ['embed'],
  plugins: [
    // 同梱した NJA（MIT）の表記。バージョンは依存から読むので手で追従しなくてよい。
    new BannerPlugin({
      banner: `/**
* @geolonia/normalize-japanese-addresses v${njaVersion}
* @license MIT. https://github.com/geolonia/normalize-japanese-addresses/blob/master/LICENSE
*/`,
      raw: true,
      entryOnly: true,
    }),
  ],
  module: sharedConfig.module,
  resolve: sharedConfig.resolve,
  entry: './src/plugins/address/index.ts',
  output: {
    path: path.join(__dirname, 'dist'),
    filename: path.join('plugins', 'address.js'),
    clean: false,
  },
};

module.exports = [embedConfig, embedCoreConfig, addressPluginConfig];
