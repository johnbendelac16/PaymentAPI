import { Pool } from 'pg';
import fs from 'fs';
import path from 'path';

export default async function globalSetup() {
  const pool = new Pool({
    connectionString: 'postgres://johnbendelac@localhost:5432/payplus_test',
  });
  const migrationsDir = path.join(__dirname, '../db/migrations');
  const files = fs.readdirSync(migrationsDir).filter(f => f.endsWith('.sql')).sort();
  for (const file of files) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf-8');
    await pool.query(sql);
  }
  await pool.end();
}
