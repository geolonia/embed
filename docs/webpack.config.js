const fs = require('fs')
const path = require('path')
const configs = require('../webpack.config')
const embedConfig = configs.find((c) => c.name === 'embed')
const addressPluginConfig = configs.find((c) => c.name === 'plugin-address')

// docs/ (dev サーバーの配信元) へ出力する。embed は `embed`、プラグインは
// `plugins/address.js`。embed-core は dev サーバーでは使わない。
// data-address の PoC 用: 手元の japanese-admins の docs/ を /japanese-admins で配信する。
// 置き場所は JAPANESE_ADMINS_DIR で変えられる。無ければ配信しない。
const adminsDir = process.env.JAPANESE_ADMINS_DIR ||
  path.resolve(__dirname, '../../japanese-admins/docs')
// 同じく、手元の e-stat-boundary-2020 の docs/ を /e-stat-boundary-2020 で配信する（E_STAT_BOUNDARY_DIR で変えられる）
const eStatDir = process.env.E_STAT_BOUNDARY_DIR ||
  path.resolve(__dirname, '../../e-stat-boundary-2020/docs')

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
      static: [
        { directory: __dirname },
        ...(fs.existsSync(adminsDir)
          ? [{ directory: adminsDir, publicPath: '/japanese-admins', watch: false }]
          : []),
        ...(fs.existsSync(eStatDir)
          ? [{ directory: eStatDir, publicPath: '/e-stat-boundary-2020', watch: false }]
          : []),
      ],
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
