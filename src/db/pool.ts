import pg, { Pool } from 'pg';
import dotenv from 'dotenv';
dotenv.config();

// pg returns BIGINT (INT8) as strings by default — parse them as JS numbers.
// Wallet amounts in minor units (agorot) will never exceed Number.MAX_SAFE_INTEGER.
pg.types.setTypeParser(pg.types.builtins.INT8, (val: string) => parseInt(val, 10));

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});
