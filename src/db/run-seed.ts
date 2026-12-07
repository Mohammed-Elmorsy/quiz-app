import { loadConfig } from '../config.js';
import { consoleLogger as logger } from '../shared/logger.js';
import { openDatabase } from './connection.js';
import { seedDatabase } from './seed.js';

const db = openDatabase(loadConfig().DATABASE_PATH);
const added = seedDatabase(db);
logger.info('Seed complete', added);
db.close();
