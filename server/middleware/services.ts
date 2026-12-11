import { defineEventHandler } from 'h3'
import services from '../utils/services'

/** Gives every request the services the routes use. */
export default defineEventHandler(event => {
  event.context.services = services
})
