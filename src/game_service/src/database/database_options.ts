import pg from 'pg';
import type { DataSourceOptions } from 'typeorm';
import { attempt_entity } from '../attempts/attempt_entity.js';
import { move_entity } from '../attempts/move_entity.js';
import { challenge_entity } from '../challenges/challenge_entity.js';
import { app_user_entity } from '../users/app_user_entity.js';
import { initial_schema_1796083200000 } from './migrations/initial_schema_1796083200000.js';
import { social_layer_1796169600000 } from './migrations/social_layer_1796169600000.js';
import { themed_dailies_1796256000000 } from './migrations/themed_dailies_1796256000000.js';
import { arena_1796342400000 } from './migrations/arena_1796342400000.js';
import { arena_integrity_1796428800000 } from './migrations/arena_integrity_1796428800000.js';
import { outbox_event_entity } from '../outbox/outbox_event_entity.js';

// Keep postgres DATE values as plain 'YYYY-MM-DD' strings (no timezone shifting).
pg.types.setTypeParser(1082, (value: string) => value);

export const ALL_ENTITIES = [app_user_entity, challenge_entity, attempt_entity, move_entity, outbox_event_entity];
export const ALL_MIGRATIONS = [initial_schema_1796083200000, social_layer_1796169600000, themed_dailies_1796256000000, arena_1796342400000,
  arena_integrity_1796428800000];

export function build_database_options(game_db_url: string, run_migrations: boolean): DataSourceOptions {
  return {
    type: 'postgres',
    url: game_db_url,
    entities: ALL_ENTITIES,
    migrations: ALL_MIGRATIONS,
    migrationsRun: run_migrations,
    migrationsTableName: 'typeorm_migration',
    synchronize: false,
    logging: ['error', 'migration'],
    extra: { max: 10, connectionTimeoutMillis: 5000 },
  };
}
