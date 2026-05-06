import { PoolClient } from 'pg';
import { pool } from '../db/pool';
import { Wallet } from '../types';

export async function findById(id: string): Promise<Wallet | null> {
  const { rows } = await pool.query<Wallet>(
    'SELECT * FROM wallets WHERE id = $1',
    [id]
  );
  return rows[0] ?? null;
}

export async function findByIdForUpdate(id: string, client: PoolClient): Promise<Wallet | null> {
  const { rows } = await client.query<Wallet>(
    'SELECT * FROM wallets WHERE id = $1 FOR UPDATE',
    [id]
  );
  return rows[0] ?? null;
}

export async function findAll(limit: number, offset: number): Promise<Wallet[]> {
  const { rows } = await pool.query<Wallet>(
    'SELECT * FROM wallets ORDER BY created_at DESC LIMIT $1 OFFSET $2',
    [limit, offset]
  );
  return rows;
}

export async function create(params: {
  ownerId: string;
  currency: string;
  initialBalanceMinor?: number;
}): Promise<Wallet> {
  const { rows } = await pool.query<Wallet>(
    `INSERT INTO wallets (owner_id, currency, balance_minor)
     VALUES ($1, $2, $3)
     RETURNING *`,
    [params.ownerId, params.currency, params.initialBalanceMinor ?? 0]
  );
  return rows[0];
}

export async function updateStatus(id: string, status: 'active' | 'inactive'): Promise<Wallet | null> {
  const { rows } = await pool.query<Wallet>(
    `UPDATE wallets SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
    [status, id]
  );
  return rows[0] ?? null;
}

export async function decrementBalance(id: string, amountMinor: number, client: PoolClient): Promise<void> {
  await client.query(
    `UPDATE wallets SET balance_minor = balance_minor - $1, updated_at = NOW() WHERE id = $2`,
    [amountMinor, id]
  );
}

export async function incrementBalance(id: string, amountMinor: number, client: PoolClient): Promise<void> {
  await client.query(
    `UPDATE wallets SET balance_minor = balance_minor + $1, updated_at = NOW() WHERE id = $2`,
    [amountMinor, id]
  );
}

// Returns true if the update succeeded (version matched), false if another transaction got there first.
export async function decrementBalanceOptimistic(
  id: string,
  amountMinor: number,
  version: number,
  client: PoolClient
): Promise<boolean> {
  const { rowCount } = await client.query(
    `UPDATE wallets
     SET balance_minor = balance_minor - $1, version = version + 1, updated_at = NOW()
     WHERE id = $2 AND version = $3`,
    [amountMinor, id, version]
  );
  return (rowCount ?? 0) > 0;
}

export async function incrementBalanceOptimistic(
  id: string,
  amountMinor: number,
  version: number,
  client: PoolClient
): Promise<boolean> {
  const { rowCount } = await client.query(
    `UPDATE wallets
     SET balance_minor = balance_minor + $1, version = version + 1, updated_at = NOW()
     WHERE id = $2 AND version = $3`,
    [amountMinor, id, version]
  );
  return (rowCount ?? 0) > 0;
}
