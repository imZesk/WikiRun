// DataSource for the TypeORM CLI (npm run migration:run after npm run build).
import { DataSource } from 'typeorm';
import { load_app_config } from '../config/app_config.js';
import { build_database_options } from './database_options.js';

const config = load_app_config();
export default new DataSource(build_database_options(config.game_db_url, false));
