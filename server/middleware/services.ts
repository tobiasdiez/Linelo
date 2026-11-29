import { defineEventHandler } from 'h3'
import services from '../utils/services'

/** Gives every request the services the API handlers use (`server/utils/define-api-handler.ts`). */
export default defineEventHandler(event => {
  event.context.services = services
})
