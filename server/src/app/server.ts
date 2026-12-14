import { buildApp } from './buildApp.js';
import { env } from '../config/env.js';
import { getCurrentEvent } from '../modules/events/eventService.js';
import { ensureFinalRules, ensureQualifyingGroups } from '../modules/game/qualifyingGroups.js';
import { attachRealtime } from '../modules/realtime/socketServer.js';
import { reconcileActiveFinals } from '../modules/final/finalService.js';

const app = await buildApp();
const currentEventId = (await getCurrentEvent()).id;
await ensureQualifyingGroups(currentEventId);
await ensureFinalRules(currentEventId);

try {
  await app.ready();
  attachRealtime(app);
  const reconciler = setInterval(() => {
    void reconcileActiveFinals().catch((error: unknown) => {
      app.log.error({ err: error }, 'No se pudo reconciliar la final');
    });
  }, 250);
  reconciler.unref();
  app.addHook('onClose', async () => clearInterval(reconciler));
  await app.listen({ port: env.PORT, host: '127.0.0.1' });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
