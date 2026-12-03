import pino from 'pino';
import { SERVER_VERSION, startServer } from './net/server.js';

const logger = pino({ level: process.env.LOG_LEVEL ?? 'info' });
const port = Number(process.env.PORT ?? 3001);
const cors = process.env.CORS_ORIGINS ? process.env.CORS_ORIGINS.split(',') : '*';

const server = await startServer({
  port,
  corsOrigins: cors,
  roomTtlMs: Number(process.env.ROOM_TTL_MIN ?? 30) * 60_000,
  log: (event, data) => logger.info({ event, ...data }),
});
logger.info({ port: server.port, version: SERVER_VERSION }, 'FRONTO server listening');

const shutdown = async () => {
  logger.info('shutting down');
  await server.close();
  process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
