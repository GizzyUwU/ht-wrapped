// Vercel entrypoint: one web-standard function for the whole Elysia API.
// vercel.json rewrites every /api/* request here, and the request keeps its
// original URL, so the Elysia app routes it exactly like it does locally.
import app from '../server/index';

export default {
  async fetch(request: Request): Promise<Response> {
    return app.fetch(request);
  },
};
