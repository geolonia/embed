# Change Logs

## @geolonia/embed

### v6.5.0

`data-address` が塗る都道府県・市区町村の範囲の出典を、範囲のデータから取るようにしました。同梱する `maplibre-gl` を 6.22.0 に上げています。

- **Feature**: `data-address` プラグインは、都道府県・市区町村の範囲を塗るとき、範囲のファイルに `attribution` があれば、それを地図の出典表示に出すようにしました（[#633](https://github.com/geolonia/embed/pull/633)、[#632](https://github.com/geolonia/embed/issues/632)）。範囲の元データが変わると、出典表示も一緒に切り替わります。
  - ファイルに `attribution` が無いときは、これまでどおり国土数値情報の出典を出します。
  - 町丁・字の範囲の出典は変わりません。
- 同梱する `maplibre-gl` を 6.21.0 から 6.22.0 に上げました（[#630](https://github.com/geolonia/embed/pull/630)）。変更点は [MapLibre GL JS 6.22.0 のリリースノート](https://github.com/maplibre/maplibre-gl-js/releases/tag/v6.22.0)にあります。

### v6.4.0

`data-address` が塗る範囲の色を指定できるようにし、`data-api-url` が地図の API の取得先に効くようにしました。同梱する `@geolonia/maps-core` を 0.10.3、`maplibre-gl` を 6.21.0 に上げ、出典表示のサニタイズを迂回できる問題を修正しています。

- **Feature**: `data-address` プラグインが塗る範囲の色を、`data-address-color` で指定できるようにしました（[#624](https://github.com/geolonia/embed/pull/624)、[#623](https://github.com/geolonia/embed/issues/623)）。これまでは `#1e6ec8` の決め打ちでした。
  ```html
  <div class="geolonia" data-address="東京都台東区上野公園" data-address-color="#E4402F"></div>
  ```
  - 塗り（不透明度 15%）と輪郭線の両方に使います。省略したときは、これまでどおり `#1e6ec8` です。属性名は `data-marker-color`、`data-cluster-color`、`data-mask-color` に合わせました。
  - MapLibre GL JS が読める色なら使えます（`#E4402F`、`rgb(228, 64, 47)`、`tomato` など）。
  - 地図を作った後に `data-address-color` だけを書き換えると、住所は調べ直さずに、描いている範囲の色だけが変わります。
  - 色として読めない値や、MapLibre GL JS が読めない値（`lab()`、`color-mix()` など）は、`console.warn` で警告して既定の色にします。警告は値ごとに 1 回だけです。
- **Fix**: `.geolonia` の要素に書いた `data-api-url` が、地図の `/sources` の取得先に効くようになりました（[#622](https://github.com/geolonia/embed/pull/622)、[#603](https://github.com/geolonia/embed/issues/603)、[#617](https://github.com/geolonia/embed/issues/617)）。v6 では `attsToOptions` が maps-core の `apiUrl` に値を渡しておらず、属性を書いても取得先が変わりませんでした。6.3.0 の項の「`.geolonia` の要素の属性（`data-api-url`）からは、まだ指定できません」は、この状態のことです。
  - 相対 URL（`/fake-api/v1` など）は、ページの URL を基準に絶対 URL にして渡します。v5 は相対 URL のまま取得していたので、同じオリジンの API を指す書き方がそのまま使えます。
  - http(s) でない値（`javascript:` など）は `console.warn` で警告して渡しません。既定の API で地図を表示します。
  - 属性を書かないときの取得先は変わりません。
- **Fix**: 同梱する maps-core 0.10.3 で、出典のサニタイズを `body` という名前の要素で迂回できる問題が修正されました（[geolonia/maps-core#213](https://github.com/geolonia/maps-core/issues/213)、[#625](https://github.com/geolonia/embed/pull/625)）。
  - **影響する版**: embed 6.1.1 / 6.2.0 / 6.3.0 です（maps-core 0.9.1 から 0.10.1 を同梱しています）。6.1.0 以前は、そもそも出典をサニタイズしていません。
  - **条件**: 第三者のスタイルや TileJSON の `attribution` など、信頼できない出典を表示する場合です。`customAttribution` と `data-raster-tiles-attribution` も同じ処理を通ります。自分で書いた出典だけを表示する場合は影響を受けません。
  - **ブラウザ**: WebKit と Firefox で、除去されずに残った要素のイベントハンドラーが動きます。Chromium では起きません。
  - **対応**: CDN（`https://cdn.geolonia.com/embed/v6/embed`）から読み込んでいる場合は、こちらの配信差し替えで自動的に直ります。npm から入れて自前でバンドルしている場合は、`@geolonia/embed` を 6.4.0 に更新してください。
  - MapLibre GL JS を更新しても直りません。maps-core は本家の出典コントロールを使っていないためです。
- **Fix**: `@playwright/test` を `dependencies` から `devDependencies` へ移しました（[#628](https://github.com/geolonia/embed/pull/628)、[#627](https://github.com/geolonia/embed/issues/627)）。これまでは、npm から `@geolonia/embed` を入れた利用者も、E2E テストランナーである Playwright 本体を取得していました。実行時には読み込んでいないので、地図の挙動は変わりません。更新すると、利用者側の `node_modules` が小さくなり、`npm audit` や Dependabot alerts に embed と無関係な Playwright の指摘が出なくなります。

### v6.3.0

WebGL2 が使えない環境でも地図を表示できるようにしました。同梱する `@geolonia/maps-core` を 0.10.1 に上げています。

- **Feature**: CDN の `embed` が最初に WebGL2 の有無を調べ、使えなければ、MapLibre GL JS v5 で作った `embed-webgl1.js` を同じディレクトリから読み込むようにしました（[#614](https://github.com/geolonia/embed/pull/614)）。同梱する MapLibre GL JS v6 は WebGL2 が必須で、これまで WebGL1 しか使えない環境では地図が表示されませんでした。v5 は WebGL1 でも動きます。`embed` の URL と使い方は変わりません。WebGL2 が使える環境では、これまでと同じく v6 で動き、読み込むファイルも変わりません。
  - `<script>` のクエリ（`geolonia-api-key` など）と、`nonce`、`crossorigin`、`referrerpolicy` は `embed-webgl1.js` に引き継ぎます。`integrity` は `embed` にしか効きません。
  - 通常の `<script>` で読み込んだときは、`embed-webgl1.js` が `embed` の直後に動くので、続くインラインスクリプトからこれまでどおり `geolonia.Map` を使えます。
  - `async`、`defer`、JavaScript で足した `<script>` のときは、`embed-webgl1.js` を非同期で読み込みます。このとき `embed-webgl1.js` は `embed` の後に続くスクリプトより後に動くことがあり、たとえば `defer` の `plugins/address.js` は `data-address` を無視します。WebGL2 が使えない環境で `data-address` を使うページは、`embed` を通常の `<script>` で読み込んでください。
  - `<script type="module">` で読み込んだときは、`document.currentScript` が無いため `embed-webgl1.js` の場所が分からず、`console.error` を出して地図を表示しません。WebGL2 が使えない環境に対応するページは、`type="module"` を付けずに読み込んでください。
  - WebGL2 が使えない環境では、v5 と v6 の差がそのまま見えます。たとえば、コンストラクタの `transformStyle` は v5 では使われません。差の一覧は maps-core の README の「[Using MapLibre GL JS v5](https://github.com/geolonia/maps-core#using-maplibre-gl-js-v5)」にあります。
  - ファイルを自分で配信している場合は、`embed-webgl1.js` を `embed` と同じ場所に置いてください。npm の `dist/embed.js`（unpkg や jsDelivr で配信されるもの）と `@geolonia/embed/core` は、これまでどおり v6 だけで動き、振り分けません。
- **Feature**: 同梱する maps-core 0.10.1（`apiUrl` は 0.10.0 で追加）では、JavaScript で地図を作るときに、`geolonia.Map` のオプション `apiUrl` を指定できるようになりました（[geolonia/maps-core#204](https://github.com/geolonia/maps-core/pull/204)）。`.geolonia` の要素の属性（`data-api-url`）からは、まだ指定できません（[#617](https://github.com/geolonia/embed/issues/617)）。Geolonia API のベース URL（stage を含む。例 `http://localhost:8765/v1`）を指定すると、`/sources` をその URL から取得します。省略したときの取得先は変わりません。

### v6.2.0

住所から地図を置く `data-address` プラグインを追加しました。同梱する `@geolonia/maps-core` を 0.9.2、`maplibre-gl` を 6.20.0 に上げています。

- **Feature**: 別ファイルのプラグイン（`plugins/address.js`）を読み込むと、`data-address` に書いた日本の住所の位置へ地図を動かせるようにしました（[#607](https://github.com/geolonia/embed/pull/607)、[#610](https://github.com/geolonia/embed/pull/610)）。プラグインを読み込まないページでは、読み込むものも挙動も変わりません。
  ```html
  <div class="geolonia" data-address="東京都台東区上野公園"></div>
  <script src="https://cdn.geolonia.com/embed/v6/embed?geolonia-api-key=YOUR-API-KEY"></script>
  <script src="https://cdn.geolonia.com/embed/v6/plugins/address.js"></script>
  ```
  - 住所は [`@geolonia/normalize-japanese-addresses`](https://github.com/geolonia/normalize-japanese-addresses) で読みます。住所データは `https://japanese-addresses-v2.geoloniamaps.com` から取得します。
  - 読めたところまでの範囲（都道府県、市区町村、町丁・字）を塗り、地図をその範囲に合わせます。範囲は `https://cdn.geolonia.com` から取得し、塗っている間は、そのデータの出典（国土数値情報、または e-Stat）を地図の出典表示に出します。
  - 町丁・字まで読めたとき（町丁・字、街区、住居表示・地番）は、マーカーを立てます。都道府県・市区町村までのときは、範囲を塗るだけです。`data-marker`、`data-custom-marker`、ポップアップなどは、`data-lat` / `data-lng` のときと同じように使えます。
  - `data-address` を書き換えると、新しい住所へアニメーションで動きます。結果はコンテナの `data-address-status`（`ok`、`not-found`、`error`）に書きます。
  - Content-Security-Policy を設定しているサイトでは、`connect-src` に `https://japanese-addresses-v2.geoloniamaps.com` と `https://cdn.geolonia.com` を加えてください。詳しくは README の「data-address attribute (plugin)」を見てください。
- **Fix**: `data-geojson` に対応していない値（JSON として読めない要素、中身が空の要素、インラインの JSON 文字列、`./` の無い相対パス、何も指さないセレクタ、FeatureCollection でない要素）を、`console.warn` で警告して無視するようにしました（[#596](https://github.com/geolonia/embed/pull/596)）。ただし、`.` で始まる値（`.missing` など）は、何も指さなければ、これまでどおり相対 URL として取得します（`#missing` は警告して無視します）。これまでは、JSON として読めない要素を指すと地図そのものが作られませんでした。
- **Fix**: `data-lang` を `ja`、`en`、`auto` に正規化してから maps-core に渡すようにしました（[#596](https://github.com/geolonia/embed/pull/596)）。ラベルの言語の決まり方は変わりません。これまでジェスチャー制御（スクロールで地図を動かすときの案内）が付かなかった `ja-jp` などの値でも、付くようになります。
- **Fix**: 同梱する maps-core 0.9.2 で、次の片付けの漏れが修正されました（[geolonia/maps-core#195](https://github.com/geolonia/maps-core/pull/195)）。
  - 地図の初期化が例外を投げたときに、ローディング表示と canvas がコンテナに残っていました。
  - 破棄した地図に遅れて届いたエラーで、同じコンテナに作り直した地図の canvas が消えることがありました。
  - `setStyle` をくり返すと、`data-simple-vector` のクリックなどのリスナーが増えていました。
  - 破棄した地図にも、取得し終えた `data-geojson` を書き込もうとしていました。
- **Docs**: README のインストール例の CDN の URL を `embed/v6` に直し、`data-projection` の節を足しました（[#596](https://github.com/geolonia/embed/pull/596)）。

#### 6.1.1 から更新する場合

- **`data-geojson` に対応していない値を入れていたページでは、その値が警告とともに無視されます。** 地図そのものは作られます。
  - **対応**: URL（`https://...`、`/...`、`./...`）か、中身が GeoJSON の FeatureCollection である要素を指す CSS セレクタを指定してください。
- **`data-lang` に `ja`、`en`、`auto`、空文字以外の値（`ja-jp` など）を入れていたページでは、ジェスチャー制御が付くようになります。**
  - **対応**: 付けたくない場合は `data-gesture-handling="off"` を指定してください。

### v6.1.1

セキュリティ修正です。同梱する `@geolonia/maps-core` を 0.9.1 に上げました。v6 系の 6.1.0 以前を使っている場合は、更新をお勧めします（v5 系は 5.2.3 で対応済みです）。

- **Security**: 地図の出典表示が、スタイルや TileJSON の `attribution` と `data-raster-tiles-attribution` の値を、サニタイズせずに HTML として表示していた問題を修正しました（[#591](https://github.com/geolonia/embed/pull/591)、maps-core の修正は [geolonia/maps-core#191](https://github.com/geolonia/maps-core/pull/191)）。細工された HTML が入ると、地図を操作しなくてもスクリプトが実行される場合がありました。外部のスタイル URL を読み込むサイトは特に影響を受けます。0.9.1 以降は、MapLibre 本家と同じ許可リストでサニタイズします。
  - 許可リストにない要素は中身ごと取り除かれ、`on*` などの属性は属性ごと取り除かれます。`href` と `src` は、`http:`、`https:`、`mailto:` 以外のスキーム（`javascript:` など）なら属性ごと取り除かれ、相対 URL は残ります。
  - 通常のリンク（`<a href="https://...">`）と、`b`、`i`、`em` などの書式のタグは、これまでどおり表示されます。`style` 属性と、許可リストにない要素（`font`、`table` など）は表示されなくなります。
  - 6.1.0 の `data-raster-tiles-attribution` の **Note**（HTML として表示されるので外から受け取った値を入れない）のうち、スクリプトが実行される点は、6.1.1 以降では起きません。ただし、許可リストにあるリンクや画像は表示されるため、外から受け取った値をそのまま入れる使い方は、引き続きお勧めしません。
- **Fix**: 同梱する maps-core 0.9.1 で、新しいスタイルを適用したあとに、重ねたタイル、`data-geojson`、`data-simple-vector`、`data-mask` などの拡張を追加し直す処理が修正されました（[geolonia/maps-core#188](https://github.com/geolonia/maps-core/pull/188)）。
- **Docs**: `data-raster-tiles-attribution` の README と型の説明を、サニタイズされる挙動に合わせました。

### v6.1.0

同梱する `@geolonia/maps-core` を 0.9.0 に上げ、0.9.0 で追加された機能を `data-*` 属性から使えるようにしました。既存の属性の扱いは変わりません。

- **Feature**: `data-projection="globe"` で、地図を地球儀（globe 投影）で表示できるようにしました（[#580](https://github.com/geolonia/embed/pull/580)）。
- **Feature**: `data-raster-tiles` で、他の配信元のラスタタイル（ハザードマップ、地理院タイルなど）を地図に 1 枚重ねられるようにしました（[#580](https://github.com/geolonia/embed/pull/580)）。出典は `data-raster-tiles-attribution`、不透明度は `-opacity`、タイルの大きさは `-size`、配信されているズームの範囲は `-min-zoom` と `-max-zoom` で指定します。
  - **Note**: `data-raster-tiles-attribution` は HTML として表示されます。ページの作者が書いた値だけを入れ、URL のパラメータなど外から受け取った値を入れないでください。
- **Feature**: `data-choropleth-colors` と `data-circle-colors` に `normal:#3b82f6, danger:#ef4444` のような `値:色` の組を書くと、値ごとの色を指定できるようにしました（[#582](https://github.com/geolonia/embed/pull/582)）。色だけを並べた書き方は、これまでどおり使えます。
- **Feature**: `data-extrusion` で、`data-geojson` のポリゴンをプロパティの値に応じた高さで立体的に描けるようにしました（[#583](https://github.com/geolonia/embed/pull/583)）。高さは `-max-height`、`-height-scale`、`-height-range`、色は `-color`、`-colors`、`-color-range` で調整します。`-colors` にも `値:色` の組を書けます。立体に見せるには `data-pitch` も指定してください。
- **Feature**: `data-mask` で、境界の GeoJSON で指定した範囲の外側を暗くできるようにしました（[#583](https://github.com/geolonia/embed/pull/583)）。色は `-color`、不透明度は `-opacity`、境界線は `-outline="on"` で指定します。
- **Fix**: 地図の読み込みが終わる前に `remove()` した地図のローディング表示が、コンテナに残らないようにしました。あわせて、破棄した地図に `remove()` をもう一度呼んでも、同じコンテナに作り直した地図を壊さないようにしました（maps-core 0.9.0 の修正、[maps-core#173](https://github.com/geolonia/maps-core/pull/173)）。
- **Docs**: `data-geojson` と `data-lang` の TSDoc と README を、実際の挙動に合わせました（[#569](https://github.com/geolonia/embed/pull/569)）。

#### 6.0.1 から更新する場合

- **`data-projection`、`data-raster-tiles`、`data-extrusion`、`data-mask` とその補助の属性を独自の用途で付けていたページでは、その値が地図の描き方に使われるようになります。**
  - **対応**: 衝突する場合は属性名を変えてください。
- **TypeScript で、`@geolonia/embed` が再エクスポートする `GeoloniaMapOptions` の `choropleth` や `circle` の `colors` を読んでいる場合、その型が `string[]` から `string[] | ColorMap` に広がりました**（maps-core 0.9.0）。値を渡す側のコードはそのまま動きます。
  - **対応**: 値を読む側では、値と色の対応表（`ColorMap`）の場合も扱ってください。

### v6.0.1

- **Fix**: API キーを付けない embed を別オリジンの iframe の中で読み込んだとき、`class="geolonia"` の要素が地図にならなかった問題を修正しました（[#565](https://github.com/geolonia/embed/pull/565)）。iframe の中かどうかで描画を止める判定を削除しました。API キーを付けない場合に表示できるのは、これまでどおり `data-style` で指定した Geolonia 以外のスタイルです。

### v6.0.0

`6.0.0-pre.2` から続いた pre 表記が外れる最初の正式版です。配布物に関わる変更は、同梱する maplibre-gl の更新と、型定義まわりの修正と変更です。それ以外は開発環境の整備で、地図の見た目や `data-*` 属性の振る舞いは 6.0.0-pre.6 から変わりません。

#### 5.x から更新する場合

npm の `latest` は現在 `5.2.2` です。この節は `6.0.0-pre.6` からの差分なので、5.x から上げる場合に対応が要るものをここにまとめます。詳細は各 prerelease の節を参照してください。

- **同梱する maplibre-gl が `5.19.0` から `6.16.0` になりました**（v6.0.0-pre.4）。`window.geolonia`（および `window.maplibregl` / `window.mapboxgl`）経由で maplibre の API を直接触っている場合は、maplibre-gl v6 の破壊的変更を受けます。v6 にデフォルトエクスポートはありません。
  - **対応**: [maplibre-gl v6 の変更点](https://github.com/maplibre/maplibre-gl-js/releases) を確認してください。HTML の `data-*` 属性だけで地図を使っている場合は影響ありません。
- **Content-Security-Policy を設定しているページは `worker-src blob:` の許可が必要です**（v6.0.0-pre.4）。maplibre-gl v6 の worker を 1 ファイル配布のまま動かすため、バンドルへ埋め込んだ worker を `blob:` URL から起動します。許可が無いと worker を起動できず地図が表示されません。
  - **対応**: CSP に `worker-src blob:` を足してください。
  - **Note**: worker を埋め込むぶん配布ファイルが大きくなります。`dist/embed.js` は gzip で約 297 KB から 455 KB になりました。
- **`keyring.parse()` は廃止されました**（v6.0.0-pre.2）。
  - **対応**: `<script src="...?geolonia-api-key=KEY">` で API キーを渡す従来の方式はそのまま動きます。`keyring.parse()` を自分で呼んでいる場合のみ削除してください。
- **`data-choropleth`、`data-heatmap`、`data-circle-size`、`data-circle-color` を独自の用途で付けていたページでは、その値が地図の描き方に使われるようになります**（v6.0.0-pre.6）。
  - **対応**: 衝突する場合は属性名を変えてください。
- **`new geolonia.Map({ transformRequest })` で渡した関数が、Geolonia のソースとスプライトへのリクエストにも呼ばれるようになりました**（v6.0.0-pre.6）。maps-core が `key` や `sessionId` を付けた後の URL で呼ばれます。
  - **対応**: URL で分岐している場合は Geolonia 側の URL が来る前提に直してください。HTML 属性だけで地図を使っている場合は影響ありません。
- **TypeScript の型定義を使っている場合、`EmbedAttributes` が `undefined` を含むようになりました**（v6.0.0。下記の Breaking を参照）。
  - **対応**: 任意のキーで引いた値は `?? ''` などで未定義を畳んでください。

#### 6.0.0-pre.6 からの変更

- **Fix**: 同梱する maplibre-gl を `6.12.0` から `6.16.0` へ更新しました（[#549](https://github.com/geolonia/embed/pull/549)）。
  - **6.0.0-pre.5 で案内した `setStyle` の回避策は不要になりました。** 「WebGL コンテキストが失われている最中に `setStyle()` を呼ぶと未捕捉エラーになる」不具合は 6.14.0 で修正されており（maplibre-gl-js#8693）、6.16.0 はこれを含みます。`map.on('webglcontextrestored', ...)` の中まで `setStyle()` を遅らせる必要はもうありません。
  - WebGL コンテキストまわりでは、**喪失後のリサイズで地図が 1 ピクセルに潰れる**不具合も 6.16.0 で直っています（maplibre-gl-js#8837）。`webglcontextlost` が発火する前にリサイズが入ると起きていました。
  - **iOS / iPadOS Safari** の修正が複数入りました。省メモリのために OS がバックグラウンドの worker を落としても地図が読み込み続けるようになり（maplibre-gl-js#8461、#8491）、iPadOS 16 Safari で地図が真っ白のまま反応しなくなる問題（maplibre-gl-js#8364）も解消しています。Safari 26.6 以降でページをバックグラウンドに置くとタイルが読み込まれなくなる回帰にも対処が入りました（maplibre-gl-js#8780）。
  - **文字まわり**では、`font-faces` で表示している文字が PBF の取得後に glyphs URL 側のグリフへ入れ替わってしまう問題（maplibre-gl-js#8490）と、glyphs URL を持つスタイルでデーヴァナーガリー・タイ・テルグなどの表記が字体混在や文字落ちを起こす問題（maplibre-gl-js#8741）が直っています。
  - ほかに、ETag が変わらないサーバーで `setFilter()` などの再読み込み時に期限切れベクタータイルがエラーになる問題（maplibre-gl-js#8771）、`GeoJSONSource.getBounds` が空のジオメトリを持つ地物で例外を投げる問題（maplibre-gl-js#8814）、180 度をまたいで移動した後に `addImage` の画像が出ない問題（maplibre-gl-js#8858）などが含まれます。
  - **Note**: `Map` の生成時に `transformStyle` を渡せるようになり（maplibre-gl-js#8786）、`dragRotate` に `{ around: 'pointer' }` が入りました（maplibre-gl-js#8628）。これに伴い `aroundCenter` は非推奨です。`window.geolonia` 経由で maplibre の API を直接触っている場合のみ関係します。
- **Fix**: `package.json` が指す型定義のパスが存在しないファイルを指していた問題を修正しました（[#563](https://github.com/geolonia/embed/pull/563)）。`types` と `exports` の `types` がいずれも `dist/src/embed.d.ts` / `dist/src/embed-core.d.ts` を指していましたが、実際の出力は `dist/embed.d.ts` / `dist/embed-core.d.ts` です。`moduleResolution` が `node10`（旧 `node`）の環境では型定義がまったく解決されず、`import ... from '@geolonia/embed'` が暗黙の `any` になっていました（TS7016）。`6.0.0-pre.6` までのすべてのバージョンが該当します。
  - `bundler` / `node16` / `nodenext` では、`exports` の `default` の隣にある宣言へ偶然フォールバックしていたため影響はありませんでした。
  - **Note**: `@geolonia/embed/core` のサブパスは `exports` でのみ公開しているため、`node10` では型も実体も解決できません。こちらを使う場合は `bundler` / `node16` / `nodenext` を指定してください。
- **Breaking**: `EmbedAttributes` のインデックスシグネチャが `string | number` から `string | number | undefined` になりました（[#559](https://github.com/geolonia/embed/pull/559)）。TypeScript を `strict` でビルドするようにしたのに合わせたもので、`data-choropleth` のように指定したときだけキーが入る属性の型と整合させています。型定義を使っていて、任意のキーで引いた値を `string | number` へそのまま代入している箇所があるとコンパイルが通らなくなります。`?? ''` などで未定義を畳んでください。JavaScript から使っている場合は影響ありません。
- **Change**: プラグインの型が使いやすくなりました（[#559](https://github.com/geolonia/embed/pull/559)）。`registerPlugin` が generic になり、`EmbedPlugin<{ foo: string }>` のように固有の `data-*` を要求するプラグインをそのまま登録できます。`window.geolonia.registerPlugin` も同じ型です。あわせて `EmbedPluginAttributes`（`{ [otherKey: string]: string | undefined }`）を公開し、`EmbedPlugin` の型引数の制約をこれにしました。プラグイン固有の `data-*` は `container.dataset` 経由で必ず文字列として渡るため、`EmbedPlugin<{ foo: number }>` は宣言した時点で弾かれます。
- **Internal**: TypeScript を 6 系へ更新し、`strict` を有効にしました（[#559](https://github.com/geolonia/embed/pull/559)）。`moduleResolution` を `bundler` へ変更し、`rootDir` と `types` を明示しています。`checkPermission` の内部で `window.top?.location.origin` と、親要素を持たないコンテナで `MutationObserver` を登録しない形に変えていますが、どちらも実質到達しない経路で戻り値は変わりません。TypeScript 7 へは上げられないことが分かっており、理由と再開条件は [#560](https://github.com/geolonia/embed/issues/560) に残してあります。
- **Internal**: ESLint を 10 系へ更新しました（[#559](https://github.com/geolonia/embed/pull/559)）。`eslint-plugin-import` は 2025-06-20 を最後にリリースが止まっていて eslint 10 を peer に宣言していないため、フォークの `eslint-plugin-import-x` へ置き換えています（[#562](https://github.com/geolonia/embed/pull/562)、[#561](https://github.com/geolonia/embed/issues/561)）。
- **Internal**: vitest を 5 系へ更新しました（[#556](https://github.com/geolonia/embed/pull/556)、[#555](https://github.com/geolonia/embed/issues/555)）。
- **Internal**: 未使用の依存を 4 件削除しました（[#559](https://github.com/geolonia/embed/pull/559)）。`@types/jsdom`、`node-fetch`、`eslint-plugin-react`、`eslint-plugin-react-hooks` で、依存ツリーから 50 パッケージ減っています。React を使っていた頃の名残（`tsconfig.json` の `jsx`、`webpack.config.js` の `.tsx`、ESLint の jsx/tsx glob）も落としました。バンドルの中身は変わっていません。
- **Internal**: 開発用の Node.js を 22.23.4 に上げました（[#559](https://github.com/geolonia/embed/pull/559)）。`jsdom` 30 が `^22.22.2` を要求するためで、`.tool-versions` と README を揃えています。
- **Internal**: Dependabot の更新を取り込みました（[#536](https://github.com/geolonia/embed/pull/536)、[#539](https://github.com/geolonia/embed/pull/539)、[#540](https://github.com/geolonia/embed/pull/540)、[#547](https://github.com/geolonia/embed/pull/547)、[#548](https://github.com/geolonia/embed/pull/548)、[#553](https://github.com/geolonia/embed/pull/553)、[#554](https://github.com/geolonia/embed/pull/554)、[#558](https://github.com/geolonia/embed/pull/558)）。いずれも開発時のみの依存か、GitHub Actions の更新です。

### v6.0.0-pre.6

`@geolonia/maps-core` を `^0.8.0` へ更新し、GeoJSON をデータの値で描き分ける `data-*` 属性を追加しました。同梱する maplibre-gl は `6.12.0` のままです。

- **Feature**: `data-choropleth`、`data-heatmap`、`data-circle-*` 属性で、GeoJSON をコロプレス、ヒートマップ、データ駆動の円で描けるようにしました（[#546](https://github.com/geolonia/embed/issues/546)）。maps-core 0.8.0 の `choropleth`、`heatmap`、`circle` オプションへそのまま渡します。例は `docs/data-viz/` にあります。
  - `data-choropleth` にプロパティ名を指定すると、ポリゴンをその値で塗り分けます。色は `data-choropleth-colors`、値の範囲は `data-choropleth-range`（`最小,最大`）で指定します。範囲を省略するか、数値 2 つとして読めない値や最小が最大以上の値を指定すると、データの最小値と最大値を使います。地物の simplestyle の `fill` より優先し、`fill-opacity` が無い地物は不透明度 0.7 で描きます。
  - `data-heatmap` にプロパティ名を指定すると、その値を重みにしたヒートマップで描きます。`on` で重みなし、`off` か空の値でヒートマップにしません（`on` と `off` は大文字小文字と前後の空白を区別しません）。色は `data-heatmap-colors` で指定します。ヒートマップにするとクラスタリングとポイントのマーカーは表示しません。
  - `data-circle-size` と `data-circle-color` にプロパティ名を指定すると、ポイントの円の大きさと色をその値で変えます。色は `data-circle-colors` で指定します。指定するとクラスタリングは行わず、`marker-symbol` を持つポイントも円で描きます（アイコンとタイトルは表示しません）。
  - 色はカンマで区切ります。`rgb(0, 0, 255)` のような括弧の中のカンマは区切りとして扱いません。`-colors` と `-range` は、描き方を有効にする属性が無いときは無視します。
  - **Note**: これまで同じ名前の `data-*` 属性を独自の用途で付けていたページでは、その値が地図の描き方に使われるようになります。
- **Change**: ナビゲーションコントロールのコンパスが地図の傾きも表し、クリックで向きと傾きの両方を戻すようになりました（[maps-core#154](https://github.com/geolonia/maps-core/pull/154)）。`data-navigation-control` を使うすべての地図に効きます。傾けていない地図では見た目は変わりません。
- **Change**: `new geolonia.Map({ transformRequest })` で渡した関数が、Geolonia のソースとスプライトへのリクエストにも、maps-core が `key` や `sessionId` を付けた後の URL で呼ばれるようになりました（[maps-core#140](https://github.com/geolonia/maps-core/pull/140)）。HTML 属性だけで地図を使っている場合は影響ありません。
  - **Note**: `map.setTransformRequest()` で関数を差し替えると、maps-core の変換も外れます。後から差し替える場合は `key` や `sessionId` を自分で付ける必要があります。
- **Internal**: `@geolonia/maps-core` `^0.8.0` に依存します（[#544](https://github.com/geolonia/embed/issues/544)）。あわせてポップアップ本文のサニタイズに使う sanitize-html が `2.18.0` から `2.18.1` になりました。

### v6.0.0-pre.5

配布物に関わる変更は、maplibre-gl の更新とライセンス表記の修正の 2 点です。それ以外は開発環境と CI の整備で、`dist/` の中身は 6.0.0-pre.4 と実質同一です。

- **Fix**: 同梱する maplibre-gl を `6.11.2` から `6.12.0` へ更新しました。利用者に関係する修正として、1 つの attribution に閉じていないタグがあると他の attribution まで消えてしまう問題（各 attribution を個別にサニタイズするよう修正、maplibre-gl-js#8569）、`GeoJSONSource#setData` を worker の処理より速く呼ぶとメモリが増え続けてページがクラッシュする問題、terrain 有効時に `fill-outline-color` と塗りのアンチエイリアス縁が描画されない問題などが含まれます。
  - **Note**: 6.12.0 には、WebGL コンテキストが失われている最中に `setStyle` を呼ぶと未捕捉エラーになる不具合があります（maplibre-gl-js#8693 で 6.14.0 にて修正）。embed 自身はこのコードパスを通りませんが、`window.geolonia` 経由で `map.setStyle()` を直接呼んでいる場合は該当しえます。
    - **回避策**: コンテキストが失われている間は `setStyle()` を呼ばず、`map.on('webglcontextrestored', ...)` の中で適用してください。maplibre はコンテキスト復元時に painter を再生成したうえでこのイベントを発火するため、この中での `setStyle()` は安全です。喪失は `map.on('webglcontextlost', ...)` で検知できます。
    - なお maplibre は**喪失前のスタイルを復元時に自動で適用し直す**ため、スタイルを切り替えていない場合は特に対処は要りません。
    - `try`/`catch` では防げません。エラーは `setStyle()` の呼び出し時ではなく、破棄済みの painter でレンダリングしようとした時点で発生します（6.14.0 の修正も、コンテキスト喪失中はレンダリングを飛ばすというものです）。
    - 6.14.0 への更新は [#534](https://github.com/geolonia/embed/issues/534) で対応します。
- **Fix**: `dist/embed-core.js` に maplibre-gl のライセンス表記が付かなくなっていた問題を修正しました。6.0.0-pre.4 では `dist/embed-core.js.LICENSE.txt` が出力されず、maplibre-gl を同梱しながら表記が無い状態で公開されていました（6.0.0-pre.3 までは出力されていました）。terser が maplibre のソース先頭の `@license` コメントを、付随するコードごと落としていたのが原因です。webpack の `BannerPlugin` で明示的に付与するよう変更し、偶然に依存しないようにしました。
- **Internal**: パッケージマネージャを npm から pnpm へ移行しました（[#520](https://github.com/geolonia/embed/issues/520)）。配布物の中身は変わりません。`@types/geojson` を devDependencies に明示（これまで hoist に依存していました）、`.npmrc` の設定を `pnpm-workspace.yaml` へ移設、CI と publish を pnpm 化しています。
- **Internal**: Dependabot が動かなくなっていた問題を解消しました（[#524](https://github.com/geolonia/embed/issues/524)）。pnpm 12 は `pnpm-lock.yaml` を複数ドキュメントで書き出しますが、GitHub の依存グラフのパーサーは先頭のドキュメントしか読まないため、グラフが 23 パッケージまで縮んでアラートが出ない状態でした。`pnpm-workspace.yaml` の `pmOnFail: ignore` で単一ドキュメントに戻し（796 パッケージに回復）、あわせて `.github/dependabot.yml` を追加しています。
- **Internal**: webpack 系のツールチェーンをまとめて更新しました（[#527](https://github.com/geolonia/embed/issues/527)）。webpack-dev-server 6 / webpack-cli 7 / webpack-bundle-analyzer 5 / css-loader 7 / style-loader 4 へ上げ、未使用だった babel-loader を削除しています。いずれも開発時のみの依存です。これにより `uuid` の脆弱性アラート（GHSA-w5hq-g745-h8pq、webpack-dev-server 5 の sockjs 経由）が解消し、open なアラートは 0 件になりました。出力の差分は webpack の内部モジュール ID の採番のみで、ファイル構成は一致しています。
- **Internal**: production バンドル（`dist/embed.js`）を直接読み込む e2e を追加しました（[#529](https://github.com/geolonia/embed/pull/529)）。これまでの e2e は dev サーバーのバンドルを読んでおり、minify やローダーの更新で production だけが壊れる事故を検知できませんでした。
- **Internal**: 開発環境と CI を整備しました。pnpm を `.tool-versions` で管理し、`package.json` の `packageManager` とのズレを CI で検査します（[#526](https://github.com/geolonia/embed/pull/526)）。また workflow の GitHub Actions をすべて commit SHA で固定し（[#530](https://github.com/geolonia/embed/pull/530)）、長く `@v1` のままだった `aws-actions/configure-aws-credentials`（→ v6.3.0）と `chetan/git-restore-mtime-action`（→ v2.3）、および `actions/checkout`（→ v7.0.1）、`actions/setup-node`（→ v7.0.0）を更新しました。

### v6.0.0-pre.4

- **Breaking**: バンドルする maplibre-gl を v6 系（`6.11.2`）へ更新しました（[#518](https://github.com/geolonia/embed/issues/518)）。`@geolonia/maps-core` `^0.6.0` の `peerDependencies` が `maplibre-gl: ^6.0.0` になったことへの追従です。maplibre-gl v6 にデフォルトエクスポートはありません。`window.geolonia` 経由で maplibre の API を直接触っている場合は [maplibre-gl v6 の変更点](https://github.com/maplibre/maplibre-gl-js/releases) を確認してください。
- **Fix**: UMD バンドルで地図が表示されない問題に対処しました。maplibre-gl v6 は worker を `import.meta.url` 基準で解決しますが、UMD 出力では webpack が `import.meta.url` をビルド時に解決してしまうため、実行時に worker を読み込めません。embed は 1 ファイルで完結する配布形態を保つため、worker を esbuild で自己完結する 1 ファイルへ束ねてバンドルへ埋め込み、実行時に Blob URL 化して maplibre に渡します。
  - **Note**: このため worker は `blob:` URL から起動します。Content-Security-Policy を設定しているページでは `worker-src blob:` の許可が必要です。
  - **Note**: worker を埋め込むぶん配布ファイルが大きくなります。`dist/embed.js` は gzip で約 297 KB → 455 KB になりました。
- **Internal**: `@geolonia/maps-core` `^0.6.0` に依存します。0.6.0 は ESM-only（`main` と `exports.require` を廃止）ですが、embed は webpack で `exports.import` を解決するため影響はありません。
- **Internal**: dependabot の [#498](https://github.com/geolonia/embed/pull/498) 相当のセキュリティ更新を取り込みました（`jsdom` `^29.1.1`、`webpack-dev-server` `^5.2.6` と、webpack / postcss / js-yaml / follow-redirects / shell-quote 等の推移的依存）。いずれも開発時のみの依存で、配布物には含まれません。

### v6.0.0-pre.3

- **Fix**: maplibre-gl 5.11.0 以降で帰属表示が空になる問題を修正しました（[#512](https://github.com/geolonia/embed/issues/512)）。ソースに指定した `attribution` だけでなく、ベーススタイルの `© Geolonia` / `© OpenStreetMap` も表示されない状態でした。修正の実体は [maps-core#102](https://github.com/geolonia/maps-core/pull/102) で、embed 側は依存を更新して取り込みます。
- **Internal**: `@geolonia/maps-core` `^0.5.1` に依存します。

### v6.0.0-pre.2

コア実装を `@geolonia/maps-core` に委譲し、embed は「HTML 埋め込みラッパー」に専念する構成へ移行しました。

- **Refactor**: 地図コア（`GeoloniaMap` / `GeoloniaMarker` / `SimpleStyle` / `SimpleStyleVector` / `keyring` / attribution・logo コントロール等）を [`@geolonia/maps-core`](https://github.com/geolonia/maps-core) に移管。embed 側には `data-*` 属性のパースと DOM 自動走査・遅延読み込み・プラグイン機構といったラッパー機能のみを残しました。
- **Compat**: `GeoloniaMap` コンストラクタは `GeoloniaMapOptions` オブジェクト形式（`new geolonia.Map({ container })`）を推奨しますが、旧 embed 互換として CSS セレクタ文字列（`new geolonia.Map('#map')`）や HTMLElement の直接指定も引き続き受け付けます（[maps-core#90](https://github.com/geolonia/maps-core/issues/90)）。legacy 形式ではコンテナの `data-*` 属性を読み取って options に反映します。
- **Breaking**: `keyring.parse()`（DOM スキャン）は廃止されました。API キーは `<script src="...?geolonia-api-key=KEY">` から embed が読み取り、`keyring.setApiKey()` で maps-core に渡します（既存の script タグ方式は引き続き動作します）。
- **Internal**: maps-core が内包する依存（pmtiles / sanitize-html / tinycolor2 / turf / gesture-handling 等）を embed の直接依存から削除しました。
- **Internal**: `@geolonia/maps-core` `^0.4.3` に依存します。

### nightly

- **Feature**: Added support for external style.json URLs in `data-style` attribute
  - You can now specify full URLs: `data-style="https://tile.openstreetmap.jp/styles/osm-bright/style.json"`
  - Relative paths are also supported: `data-style="./custom-style.json"`
  - Files ending in `.json` are automatically resolved to absolute URLs
  - External styles work without a Geolonia API key
  - API key is now only required for Geolonia's hosted styles and tiles
  - Added Mixed Content warnings for HTTP styles on HTTPS pages
  - Added CORS error guidance for external styles
- **Improvement**: API key scope is now limited to Geolonia domains only (security enhancement)
- Renamed as `@geolonia/embed`
- plugin system

### v0.2.5

- Add popup if container has innerHTML
- `data-bearing` and `data-pitch` options for HTML template

### v0.2.4

- `data-hash` option for HTML template to enable URL hash routing

### v0.2.2
