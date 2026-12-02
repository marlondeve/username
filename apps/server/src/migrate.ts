import { GameDatabase } from './db.js';

async function runMigration() {
  const db = new GameDatabase();
  console.log(`[db:migrate] Running PostgreSQL migrations on engine: ${db.sql.engineName}...`);
  await db.migrate();
  await db.close();
  console.log('[db:migrate] Migrations completed successfully.');
}

runMigration().catch((err) => {
  console.error('[db:migrate] Migration failed:', err);
  process.exit(1);
});
