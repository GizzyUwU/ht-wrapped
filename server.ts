// Vercel's Bun runtime preset detects the Bun.serve() call that Elysia's
// listen() makes during startup and routes requests through this entrypoint.
import './server/index';
