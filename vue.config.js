const { defineConfig } = require('@vue/cli-service')
module.exports = defineConfig({
  transpileDependencies: true,

  // Don't publish .map files: they hand the full original source to anyone.
  productionSourceMap: false,

  pwa: {
    name: 'Task Manager',
    themeColor: '#67B0E8'
  },

  pluginOptions: {
    vuetify: {
			// https://github.com/vuetifyjs/vuetify-loader/tree/next/packages/vuetify-loader
		}
  },
  
  // Browser tab title (otherwise it defaults to the package name)
  chainWebpack: (config) => {
    config.plugin('html').tap((args) => {
      args[0].title = 'Task Manager'
      return args
    })
  },

  devServer: {
    host: 'localhost',
    port: 8081,     // <- lock the dev server here
  },

})
