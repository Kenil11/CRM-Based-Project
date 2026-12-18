import { EventEmitter } from 'node:events'
export const collaborationEvents = new EventEmitter()
collaborationEvents.setMaxListeners(100)
