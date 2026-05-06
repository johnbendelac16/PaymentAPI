import { PoolClient } from 'pg';
import { pool } from '../db/pool';
import { LedgerEntry } from '../types';

export async function create(params: {
  walletId: string;
  transactionId: string;
  type: 'charge' | 'refund';
  amountMinor: number;
  currency: string;
}, client: PoolClient): Promise<LedgerEntry> {
  const { rows } = await client.query<LedgerEntry>(
    `INSERT INTO ledger_entries (wallet_id, transaction_id, type, amount_minor, currency)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    [params.walletId, params.transactionId, params.type, params.amountMinor, params.currency]
  );
  return rows[0];
}

export async function findByWalletId(walletId: string, limit: number, offset: number): Promise<LedgerEntry[]> {
  const { rows } = await pool.query<LedgerEntry>(
    `SELECT * FROM ledger_entries WHERE wallet_id = $1 ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
    [walletId, limit, offset]
  );
  return rows;
}

export async function findByTransactionId(transactionId: string): Promise<LedgerEntry[]> {
  const { rows } = await pool.query<LedgerEntry>(
    `SELECT * FROM ledger_entries WHERE transaction_id = $1 ORDER BY created_at DESC`,
    [transactionId]
  );
  return rows;
}
