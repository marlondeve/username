import { GameDatabase } from './db.js';
import { createIsolatedDemoSession } from './demo.js';

async function seedDemo() {
  const db = new GameDatabase();
  await db.migrate();
  const demoSession = createIsolatedDemoSession();
  await db.deleteSession(demoSession.id);
  await db.saveSession(demoSession);
  await db.close();
  console.log(`[db:demo] Demo session seeded: ID=${demoSession.id} joinCode=${demoSession.joinCode}`);
}

seedDemo().catch((err) => {
  console.error('[db:demo] Failed to seed demo session:', err);
  process.exit(1);
});
