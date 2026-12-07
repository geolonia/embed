const configs = require('../webpack.config')
const embedConfig = configs.find((c) => c.name === 'embed')
const addressPluginConfig = configs.find((c) => c.name === 'plugin-address')

// docs/ (dev サーバーの配信元) へ出力する。embed は `embed`、プラグインは
// `plugins/address.js`。embed-core は dev サーバーでは使わない。
const dev = {
  mode: 'development',
  devtool: 'inline-source-map',
}

module.exports = [
  {
    ...embedConfig,
    ...dev,
    output: {
      ...embedConfig.output,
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
