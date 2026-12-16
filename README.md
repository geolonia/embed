# @geolonia/embed

[![build](https://github.com/geolonia/embed/actions/workflows/build.yml/badge.svg)](https://github.com/geolonia/embed/actions/workflows/build.yml)

JS embed API for Geolonia service.

## Features

- webGL vector map rendering
- simple configuration
- map lazy rendering

## Examples

https://geolonia.github.io/embed/

## Usage

Specify `.geolonia` class for target elements.

```html
<!DOCTYPE html>
<html>
  <body>
    <div class="geolonia" ...></div>
    <script src="https://cdn.geolonia.com/embed/v6/embed?geolonia-api-key=YOUR-API-KEY"></script>
  </body>
</html>
```

Or

```html
<!DOCTYPE html>
<html>
  <body>
    <div class="geolonia" data-key="YOUR-API-KEY" ...></div>
    <script src="https://cdn.geolonia.com/embed/v6/embed"></script>
  </body>
</html>
```

### Browsers without WebGL 2

The bundled MapLibre GL JS v6 requires WebGL 2. When the browser cannot create a WebGL 2 context, the CDN `embed` does not start the v6 build. Instead it loads `embed-webgl1.js` from the same directory, a build of the same embed with MapLibre GL JS v5, which also runs on WebGL 1. The query string of the `<script>` (such as `geolonia-api-key`) and its `nonce`, `crossorigin` and `referrerpolicy` attributes are passed on to it.

- With a plain `<script>`, `embed-webgl1.js` runs right after `embed`, so an inline script that follows can use `geolonia.Map` as usual.
- With `async`, `defer` or a script added by JavaScript, `embed-webgl1.js` is loaded asynchronously. It can run after scripts that follow `embed`. For example, a deferred `plugins/address.js` then runs before `geolonia` exists, and `data-address` is ignored (see **Load order** in [data-address attribute (plugin)](#data-address-attribute-plugin)).
- An `integrity` attribute on the `<script>` covers `embed` only. `embed-webgl1.js` is loaded without it.
- A `<script type="module">` has no `document.currentScript`, so `embed` cannot find `embed-webgl1.js`; it logs an error and no map is shown. Load `embed` without `type="module"`.
- If you host the files yourself, put `embed-webgl1.js` next to `embed`.
- `dist/embed.js` (what `@geolonia/embed` imports, also served by unpkg and jsDelivr) and `@geolonia/embed/core` always use MapLibre GL JS v6 and do not fall back.

### Using with npm (for React, Next.js, Astro, Fresh, etc.)

For modern web frameworks, use `@geolonia/embed/core` — an entry point designed for programmatic use.

```shell
npm install @geolonia/embed
```

```typescript
import { GeoloniaMap, keyring } from "@geolonia/embed/core";

keyring.setApiKey("YOUR-API-KEY");

const map = new GeoloniaMap({
  container: "#map",
  style: "geolonia/gsi",
  center: [139.7671, 35.6812],
  zoom: 14,
});
```

Unlike the default `@geolonia/embed` entry point, `/core` does **not** automatically scan the DOM or set `window.geolonia`. This makes it safe to use in SSR environments and avoids double-initialization issues in frameworks like React, Preact, and Vue. (Its only import-time side effect is registering the bundled MapLibre worker, which is skipped outside the browser.)

### Content Security Policy

`@geolonia/embed` ships as a single file, so the MapLibre worker is embedded in the bundle and started from a `blob:` URL.
If your page sets a Content Security Policy, allow `blob:` as a worker source:

```
Content-Security-Policy: worker-src blob:;
```

### Using External Styles Without API Key

You can use external style.json URLs without a Geolonia API key. This is useful when:
- Using open-source tile servers like OpenStreetMap Japan
- Self-hosting your own tiles and styles
- Distributing maps without API key dependencies

**Note:** Geolonia API key is only required when using Geolonia's hosted styles and tiles.

```html
<!DOCTYPE html>
<html>
  <body>
    <!-- Using OpenStreetMap Japan tiles (no API key needed) -->
    <!-- Note: tile.openstreetmap.jp is for non-commercial use only -->
    <div
      class="geolonia"
      data-lat="35.6812"
      data-lng="139.7671"
      data-zoom="14"
      data-style="https://tile.openstreetmap.jp/styles/osm-bright/style.json"
    ></div>
    <script src="https://cdn.geolonia.com/embed/v6/embed"></script>
  </body>
</html>
```

You can also use npm/unpkg/jsDelivr for self-hosted or CDN distribution:

```html
<!-- Using npm CDN (unpkg) -->
<script src="https://unpkg.com/@geolonia/embed@latest/dist/embed.js"></script>

<!-- Using jsDelivr -->
<script src="https://cdn.jsdelivr.net/npm/@geolonia/embed@latest/dist/embed.js"></script>
```

#### data-style attribute

The `data-style` attribute accepts:
- **Geolonia style names**: `geolonia/basic`, `geolonia/gsi` (requires API key)
- **Full URLs**: `https://example.com/style.json`
- **Relative paths**: `./custom-style.json`, `/styles/my-style.json`
- **Files ending in .json**: Automatically resolved to absolute URLs

#### data-lang attribute

The `data-lang` attribute controls the language of map labels (when `data-style` is omitted or a Geolonia style name) and of the gesture handling messages:

- `ja` / `ja-jp`: Japanese labels
- `en` (or any value other than `ja`, `ja-jp`, `auto` and an empty value): English labels
- `auto`: follow the browser language (`navigator.languages`)
- empty value: same as `auto`
- **omitted**: same as `auto` (follows the browser language)

`ja` / `ja-jp` always resolve to Japanese; `auto`, an empty value and an omitted attribute follow the browser language; every other value resolves to English. The match is case-sensitive, so `ja-JP` resolves to English.

**Important:** when neither `data-lang` nor `lang` is specified, the language follows the browser setting. On a non-Japanese browser this loads the English style (`en.json`). Set it explicitly to force a language:

```html
<div class="geolonia" data-lang="ja" ...></div>
```

When using the JavaScript API (`new GeoloniaMap({...})`), pass `lang` in the options instead of a `data-lang` attribute:

```ts
const map = new GeoloniaMap({ container: "#map", lang: "ja" });
```

#### data-projection attribute

The `data-projection` attribute sets the map projection: `globe` shows the map as a globe, and `mercator` shows it flat.

```html
<div
  class="geolonia"
  data-zoom="2"
  data-projection="globe"
></div>
```

Leading and trailing spaces are removed. Any other value is reported in the console and ignored. When the attribute is omitted or empty, the projection of the style is used (mercator if the style has none).

#### data-raster-tiles attribute

The `data-raster-tiles` attribute overlays raster tiles from another provider (hazard maps, GSI tiles and so on). Give a URL template that contains `{z}`, `{x}` and `{y}`:

```html
<div
  class="geolonia"
  data-raster-tiles="https://example.com/tiles/{z}/{x}/{y}.png"
  data-raster-tiles-attribution="Example tiles"
  data-raster-tiles-opacity="0.7"
  data-raster-tiles-max-zoom="17"
></div>
```

`data-raster-tiles-attribution` is shown in the attribution control. It accepts the same HTML as MapLibre's attribution: links and basic formatting tags are kept, and everything else is removed (scripts, event handler attributes such as `onclick`, and other elements together with their content). A `href` or `src` whose scheme is not `http:`, `https:` or `mailto:` (for example `javascript:`) is removed; relative URLs are kept. This requires `@geolonia/maps-core` 0.9.1 or later: versions of `@geolonia/embed` that bundle an earlier maps-core render the value as HTML without sanitizing it.

#### data-extrusion attribute

The `data-extrusion` attribute draws the polygons of `data-geojson` in 3D, with a height (and, unless `data-extrusion-color` names another property, a color) from the given property. It has no effect without `data-geojson`.

```html
<div
  class="geolonia"
  data-geojson="https://example.com/areas.geojson"
  data-extrusion="population"
  data-extrusion-max-height="3000"
  data-pitch="60"
></div>
```

**Important:** set `data-pitch` as well. With the default pitch of 0 the map is seen from straight above, so the polygons look flat.

#### data-mask attribute

The `data-mask` attribute darkens everything outside an area. Give the URL of a GeoJSON file with the boundary:

```html
<div
  class="geolonia"
  data-mask="https://example.com/city.geojson"
  data-mask-opacity="0.5"
  data-mask-outline="on"
></div>
```

When the map has no center (`data-lat` and `data-lng`), no `data-geojson` and no `data-simple-vector`, it fits to the boundary.

#### data-address attribute (plugin)

`data-address` places the map at a Japanese address instead of `data-lat` / `data-lng`. It is a separate plugin file, so pages that do not load it get no extra bytes in `embed`. Load it after `embed`:

```html
<div class="geolonia" data-address="東京都台東区上野公園"></div>
<script src="https://cdn.geolonia.com/embed/v6/embed?geolonia-api-key=YOUR-API-KEY"></script>
<script src="https://cdn.geolonia.com/embed/v6/plugins/address.js"></script>
```

The plugin reads the address with [`@geolonia/normalize-japanese-addresses`](https://github.com/geolonia/normalize-japanese-addresses) (about 22 KB gzipped, bundled into the plugin). The library fetches the address data of the prefecture and city (and of the town, for a street address) from `https://japanese-addresses-v2.geoloniamaps.com` and matches the rest in the browser, so only the names of the prefecture, city and town appear in the request URLs. The plugin also fetches the areas it paints from `https://cdn.geolonia.com` (see **Areas** below). If your page sets a Content Security Policy, allow both hosts in `connect-src`.

How it behaves:

- **Areas**: the plugin paints the area the address was read down to, and fits the map to it:

  | Read down to | Area | Data |
  | --- | --- | --- |
  | Prefecture | the prefecture | [geolonia/japanese-admins](https://github.com/geolonia/japanese-admins) (国土数値情報 行政区域データ) |
  | City | the city | the same |
  | Town | the town (町丁・字) | [geolonia/e-stat-boundary-2020](https://github.com/geolonia/e-stat-boundary-2020) (e-Stat 令和2年国勢調査 小地域境界データ) |

  The town area is the one with the same name as the town in that city, or, when no area has that name, the one that contains the position. While an area is painted, the map's attribution shows the credit of its data. When a town area cannot be found or loaded, the city area is painted instead; when no area file can be loaded, nothing is painted. In both cases the map still moves, and the marker is placed as usual.
- **Color**: `data-address-color` sets the color of the painted area, for both the fill (at 15% opacity) and the outline. Any color MapLibre GL JS reads works, for example `#E4402F`, `rgb(228, 64, 47)` or `tomato`. The default is `#1e6ec8`. Changing the attribute later recolors the painted area without looking the address up again. A value that is not a color, or one MapLibre GL JS cannot read (such as `lab()` or `color-mix()`), is ignored with `[Geolonia] data-address-color: ...` logged by `console.warn` (once per value), and the default color is used.
- **View**: the map jumps to the address without animation, and fits the painted area of the level the address was read down to. Otherwise (for example, a town whose own area was not found, so the city area is painted), it uses a zoom that fits how precisely the address was read: prefecture 9, city 12, town or block 15, street address 18. A street address is shown at zoom 18 inside its town area. `data-zoom` wins when it is set to a number. Bearing and pitch are kept.
- **Changing `data-address`**: setting a new value moves the map and the area with an animation. Setting an empty value removes the marker and the area. It also zooms out to the whole of Japan, but only if an address has moved the map before; a map whose address was never found stays where it is.
- **First paint**: the map picture is hidden while the address is being looked up, so, with the usual load order, the default view does not flash. If the plugin is loaded late (for example with `async`), the default view may be drawn for a moment before it is hidden. It is shown again on success and on failure.
- **Marker and popup**: a marker is placed only when the address was read down to a town or finer; for a prefecture or a city, the painted area shows the place instead. The marker and popup work the same as with `data-lat` / `data-lng`. When the position is the town's representative point and it lies outside the painted town area (the two come from different sources and can disagree, for example along rivers), the marker is placed inside the area instead. `data-marker`, `data-marker-color`, `data-custom-marker`, `data-custom-marker-offset`, `data-open-popup`, and the HTML inside the container (the popup body) all work.
- **Both `data-lat`/`data-lng` and `data-address`**: when both `data-lat` and `data-lng` are set, the coordinates win and `data-address` is ignored. If only one of them is set, the address is used.
- **Failure**: when the address is not found or the address data does not answer within 10 seconds, the map stays at its default view with no marker, and `[Geolonia] data-address: ...` is logged with `console.error`. The result is also written to the container as `data-address-status`: `ok`, `not-found` or `error`. When a later value of `data-address` fails, the area and marker of the previous address stay as they were.
- **Load order**: the plugin has to be registered before `DOMContentLoaded`. A plain `<script>` or `defer` works. With `async`, a map that has already been created does not run the plugin. In a browser without WebGL 2, load `embed` with a plain `<script>` (see [Browsers without WebGL 2](#browsers-without-webgl-2)); with `defer`, `[Geolonia] plugins/address.js must be loaded after embed.` is logged and `data-address` is ignored.
- **Not combined with `data-geojson`, `data-mask` or `data-simple-vector`**: those fit the view to their own extent, and whichever finishes later decides the view.

You can see more examples at [https://geolonia.github.io/embed/](https://geolonia.github.io/embed/).

# Contributing

## Development

### Requirements

- node.js >= 22.22.2 (the floor required by `jsdom` 30; `.tool-versions` pins the latest 22.x)

### How to build

This project uses [pnpm](https://pnpm.io/). The version is pinned in two places, which must be kept
in sync: the `packageManager` field of `package.json` (used by
[Corepack](https://nodejs.org/api/corepack.html) and by `pnpm/action-setup` in CI) and
`.tool-versions` (used by [asdf](https://asdf-vm.com/) and [mise](https://mise.jdx.dev/)).
`pnpm-workspace.yaml` sets `pmOnFail: ignore`, so pnpm itself will not correct a mismatch; the
`build` workflow compares the two pins instead and fails if they disagree.

```shell
$ git clone git@github.com:geolonia/embed.git
$ cd embed
$ pnpm install
$ pnpm start # run dev server
$ pnpm test # run tests
$ pnpm run e2e # run e2e tests (run `pnpm run build` first to include the production-bundle test)
$ pnpm run build # build production bundle
```

Then you can see `http://localhost:3000/`.

## Dependency updates

Dependencies are updated by Dependabot, configured in `.github/dependabot.yml`. Minor and patch
updates arrive as one grouped weekly PR. Major version updates are ignored for now — there is a
backlog of them and each needs its own plan — but security updates still arrive for any version,
major included, because an `ignore` on `version-update:semver-major` only scopes version updates.

`pnpm-workspace.yaml` sets `pmOnFail: ignore`, and that line is load-bearing: without it pnpm 12
writes `pnpm-lock.yaml` as two YAML documents, GitHub's dependency-graph parser reads only the
first one (which holds nothing but pnpm itself), and no npm package ever reaches the graph — so no
Dependabot alert is raised. See `pnpm-workspace.yaml` and
[dependabot-core#15904](https://github.com/dependabot/dependabot-core/issues/15904). Keep the
lockfile a single YAML document.

To check by hand:

```shell
$ pnpm audit            # vulnerabilities
$ pnpm outdated         # available updates
$ pnpm why maplibre-gl  # who pulls a package in
```

## Run Bundle analyzer

```shell
$ pnpm run analyze
```

## Snapshot testing

### preparation

```shell
$ cp .envrc.sample .envrc
$ vi .envrc
$ pnpm run build
$ docker build . -t geolonia/embed
```
