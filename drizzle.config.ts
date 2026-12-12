/// <reference types="node" />
import { defineConfig } from 'drizzle-kit'

/*
 * Configuration for drizzle-kit (`pnpm db:generate`, `pnpm db:migrate`, `pnpm db:studio`).
 */

const shared = {
  dialect: 'postgresql',
  schema: './server/db/schema.ts',
  out: './server/db/migrations',
  casing: 'snake_case',
} as const

// Migrations prefer Neon's direct connection; the pooled one works too
const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL

// On Vercel the PGlite fallback would migrate a throwaway database and let the deployment pass
if (!url && process.env.VERCEL) {
  throw new Error(
    'DATABASE_URL is not set for this Vercel deployment, so there is no database to migrate',
  )
}

export default url
  ? defineConfig({ ...shared, dbCredentials: { url } })
  : // The embedded database the dev server uses when DATABASE_URL is unset
    defineConfig({ ...shared, driver: 'pglite', dbCredentials: { url: './.data/pglite' } })
