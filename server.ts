// Vercel's Elysia preset: the entry file must default-export the Elysia app.
// Never call app.listen() on Vercel - server/index.ts only listens when run
// outside Vercel (locally or on a long-running host).
import { Elysia } from 'elysia';
import app from './server/index';

if (!(app instanceof Elysia)) {
  throw new Error('Expected ./server/index to default-export an Elysia app');
}

export default app;
