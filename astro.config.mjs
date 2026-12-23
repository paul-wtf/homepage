import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://paul.wtf',
  output: 'static',
  trailingSlash: 'never',
  build: {
    assets: '_astro',
    inlineStylesheets: 'auto'
  },
  compressHTML: true,
  vite: {
    server: {
      proxy: { '/api': { target: process.env.API_PROXY || 'https://paul.wtf', changeOrigin: true } }
    },
    // Vite takes over the proxy of the dev server otherwise, and the tests run against the preview.
    preview: { proxy: {} }
  },
  i18n: {
    locales: ['de', 'en'],
    defaultLocale: 'de'
  },
  integrations: [
    sitemap({
      filter: (page) => !/\/404\/?$/.test(page),
      i18n: { defaultLocale: 'de', locales: { de: 'de', en: 'en' } }
    })
  ]
});
