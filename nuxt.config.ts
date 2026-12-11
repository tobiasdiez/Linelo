// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  app: {
    head: {
      htmlAttrs: { lang: 'en' },
      title: 'Linelo',
    },
  },
  compatibilityDate: '2025-07-15',
  css: ['~/assets/css/main.css'],
  devtools: { enabled: true },
  modules: ['@nuxt/ui'],
  // Pages and API answers carry mail and calendars: the browser keeps no copy, so Back after signing out shows nothing.
  // Static assets under `/_nuxt` keep their own caching.
  routeRules: {
    '/': { headers: { 'cache-control': 'private, no-store' } },
    '/sign-in': { headers: { 'cache-control': 'private, no-store' } },
    '/calendar': { headers: { 'cache-control': 'private, no-store' } },
    '/api/**': { headers: { 'cache-control': 'private, no-store' } },
  },
  typescript: {
    // Type-check the Storybook setup against the app (for `#components`)
    tsConfig: {
      include: ['../.storybook/**/*'],
    },
    // `modules/database.ts` reaches the schema, whose column types import shared types
    nodeTsConfig: {
      compilerOptions: {
        paths: { '#shared': ['../shared'], '#shared/*': ['../shared/*'] },
      },
    },
    // Type-check the plain unit tests against the shared code they cover
    sharedTsConfig: {
      include: ['../test/unit/**/*'],
    },
  },
  ui: {
    // The design system is light-only for the moment
    colorMode: false,
  },
  // A new migration restarts the dev server, which applies it (server/plugins/migrate.ts)
  watch: [/server\/db\/migrations\//],
})
