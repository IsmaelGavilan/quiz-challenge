import '../config/env.js';
import { prisma } from '../plugins/prisma.js';

const allowed = [
  'DRAFT',
  'REGISTRATION_OPEN',
  'QUALIFYING_ACTIVE',
  'QUALIFYING_CLOSED',
  'FINAL_ACTIVE',
  'COMPLETED',
] as const;

const status = process.argv[2];
if (!status || !allowed.includes(status as (typeof allowed)[number])) {
  console.error(`Uso: npm run event:status -- ${allowed.join('|')}`);
  process.exit(1);
}

const event = await prisma.event.update({
  where: { id: 'event-demo-2026' },
  data: { status: status as (typeof allowed)[number] },
});

console.log(`${event.name}: ${event.status}`);
await prisma.$disconnect();
