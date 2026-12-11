const configs = require('../webpack.config')
const embedCdnConfig = configs.find((c) => c.name === 'embed-cdn')
const embedWebgl1Config = configs.find((c) => c.name === 'embed-webgl1')
const addressPluginConfig = configs.find((c) => c.name === 'plugin-address')

// docs/ (dev サーバーの配信元) へ出力する。CDN と同じく、`embed` は WebGL2 の有無で
// v6 と `embed-webgl1.js` (v5) を切り替える入口。プラグインは `plugins/address.js`。
// embed-core は dev サーバーでは使わない。
const dev = {
  mode: 'development',
  devtool: 'inline-source-map',
}

module.exports = [
  {
    ...embedCdnConfig,
    ...dev,
    dependencies: undefined,
    output: {
      ...embedCdnConfig.output,
      path: __dirname,
      filename: 'embed',
      clean: false,
    },
    devServer: {
      static: {
        directory: __dirname
      },
      open: true,
      port: 3000,
    },
  },
  {
    ...embedWebgl1Config,
    ...dev,
    dependencies: undefined,
    output: {
      ...embedWebgl1Config.output,
      path: __dirname,
      clean: false,
    },
  },
  {
    ...addressPluginConfig,
    ...dev,
    // 本番ビルドでは embed の後に走らせる依存。dev サーバーでは embed と並べるだけでよい。
    dependencies: undefined,
    output: {
      ...addressPluginConfig.output,
      path: __dirname,
      clean: false,
    },
  },
]
