/**
 * Shared test DB helper. Pattern: services and seedIfNeeded take an OPTIONAL `db` param
 * (default = the `@/db` singleton). Tests do `const db = await makeTestDb()` and pass it in,
 * e.g. `new CaptureService(db)` or `seedIfNeeded(db)`. jest.setup.ts stubs `@/db` globally
 * only because the SQLite singleton crashes at import under jest; using the default throws.
 */
import { Database } from '@nozbe/watermelondb';
import LokiJSAdapter from '@nozbe/watermelondb/adapters/lokijs';
import { schema } from '@/db/schema';
import { migrations } from '@/db/migrations';
import * as models from '@/db/models';
import { seedIfNeeded } from '@/db/seed';

export async function makeTestDb(seed = true): Promise<Database> {
  const adapter = new LokiJSAdapter({
    schema, migrations, useWebWorker: false, useIncrementalIndexedDB: false,
  });
  const db = new Database({ adapter, modelClasses: Object.values(models) });
  if (seed) await seedIfNeeded(db);
  return db;
}
