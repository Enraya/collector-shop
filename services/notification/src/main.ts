import { brokerConfigFromEnv, createEventBus } from '@collector/messaging';
import { pino } from 'pino';

import { buildApp, startConsumer } from './app.js';

const logger = pino({ level: process.env.LOG_LEVEL ?? 'info', base: { service: 'notification' } });
const bus = await createEventBus(brokerConfigFromEnv(process.env, 'notification'), logger);
const { app, watchlist, store } = buildApp({ logger });
await startConsumer(bus, watchlist, store);

async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, 'Arrêt du service');
  await app.close();
  await bus.close();
  process.exit(0);
}
process.once('SIGTERM', (signal) => void shutdown(signal));
process.once('SIGINT', (signal) => void shutdown(signal));

await app.listen({ host: process.env.HOST ?? '0.0.0.0', port: Number(process.env.PORT ?? 3000) });
