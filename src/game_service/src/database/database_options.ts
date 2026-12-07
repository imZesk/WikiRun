import pg from 'pg';
import type { DataSourceOptions } from 'typeorm';

// Keep postgres DATE values as plain 'YYYY-MM-DD' strings (no timezone shifting).
pg.types.setTypeParser(1082, (value: string) => value);

// entities and migrations are registered here as the modules land
export const ALL_ENTITIES: DataSourceOptions['entities'] = [];
export const ALL_MIGRATIONS: DataSourceOptions['migrations'] = [];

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
