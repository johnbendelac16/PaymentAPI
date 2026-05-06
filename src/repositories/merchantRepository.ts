import { pool } from '../db/pool';
import { Merchant } from '../types';

export async function findById(id: string): Promise<Merchant | null> {
  const { rows } = await pool.query<Merchant>(
    'SELECT * FROM merchants WHERE id = $1',
    [id]
  );
  return rows[0] ?? null;
}

export async function findAll(limit: number, offset: number): Promise<Merchant[]> {
  const { rows } = await pool.query<Merchant>(
    'SELECT * FROM merchants ORDER BY created_at DESC LIMIT $1 OFFSET $2',
    [limit, offset]
  );
  return rows;
}

export async function create(name: string): Promise<Merchant> {
  const { rows } = await pool.query<Merchant>(
    `INSERT INTO merchants (name) VALUES ($1) RETURNING *`,
    [name]
  );
  return rows[0];
}

export async function updateStatus(id: string, status: 'active' | 'inactive'): Promise<Merchant | null> {
  const { rows } = await pool.query<Merchant>(
    `UPDATE merchants SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
    [status, id]
  );
  return rows[0] ?? null;
}
