import { Database } from '@nozbe/watermelondb';
import SQLiteAdapter from '@nozbe/watermelondb/adapters/sqlite';
import { schema } from './schema';
import { migrations } from './migrations';
import * as models from './models';

export const adapter = new SQLiteAdapter({ schema, migrations, dbName: 'kosh', jsi: true });
export const database = new Database({ adapter, modelClasses: Object.values(models) });
