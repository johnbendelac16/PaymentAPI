import { PoolClient } from 'pg';
import { pool } from '../db/pool';
import { Transaction } from '../types';

export async function findById(id: string): Promise<Transaction | null> {
  const { rows } = await pool.query<Transaction>(
    'SELECT * FROM transactions WHERE id = $1',
    [id]
  );
  return rows[0] ?? null;
}

export async function sumRefundsByOriginalId(originalTransactionId: string, client: PoolClient): Promise<number> {
  const { rows } = await client.query<{ total: number }>(
    `SELECT COALESCE(SUM(amount_minor), 0) AS total
     FROM transactions
     WHERE original_transaction_id = $1 AND type = 'refund' AND status = 'completed'`,
    [originalTransactionId]
  );
  return rows[0].total;
}

export async function findByClientRequestId(clientRequestId: string): Promise<Transaction | null> {
  const { rows } = await pool.query<Transaction>(
    'SELECT * FROM transactions WHERE client_request_id = $1',
    [clientRequestId]
  );
  return rows[0] ?? null;
}

export async function findAll(params: {
  walletId?: string;
  merchantId?: string;
  status?: string;
  limit: number;
  offset: number;
}): Promise<Transaction[]> {
  const conditions: string[] = [];
  const values: unknown[] = [];
  let i = 1;

  if (params.walletId) { conditions.push(`wallet_id = $${i++}`); values.push(params.walletId); }
  if (params.merchantId) { conditions.push(`merchant_id = $${i++}`); values.push(params.merchantId); }
  if (params.status) { conditions.push(`status = $${i++}`); values.push(params.status); }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  values.push(params.limit, params.offset);

  const { rows } = await pool.query<Transaction>(
    `SELECT * FROM transactions ${where} ORDER BY created_at DESC LIMIT $${i++} OFFSET $${i}`,
    values
  );
  return rows;
}

export async function updateStatus(
  id: string,
  status: Transaction['status'],
  client: PoolClient
): Promise<void> {
  await client.query(
    `UPDATE transactions SET status = $1, updated_at = NOW() WHERE id = $2`,
    [status, id]
  );
}

// Returns false if the authorization was already captured/voided by a concurrent request.
export async function updateStatusConditional(
  id: string,
  newStatus: Transaction['status'],
  expectedStatus: Transaction['status'],
  client: PoolClient
): Promise<boolean> {
  const { rowCount } = await client.query(
    `UPDATE transactions SET status = $1, updated_at = NOW() WHERE id = $2 AND status = $3`,
    [newStatus, id, expectedStatus]
  );
  return (rowCount ?? 0) > 0;
}

export async function create(params: {
  walletId: string;
  merchantId: string;
  type: Transaction['type'];
  amountMinor: number;
  currency: string;
  status: Transaction['status'];
  declineReason?: string;
  originalTransactionId?: string;
  clientRequestId?: string;
  expiresAt?: Date;
}, client: PoolClient): Promise<Transaction> {
  const { rows } = await client.query<Transaction>(
    `INSERT INTO transactions
       (wallet_id, merchant_id, type, amount_minor, currency, status, decline_reason, original_transaction_id, client_request_id, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING *`,
    [
      params.walletId,
      params.merchantId,
      params.type,
      params.amountMinor,
      params.currency,
      params.status,
      params.declineReason ?? null,
      params.originalTransactionId ?? null,
      params.clientRequestId ?? null,
      params.expiresAt ?? null,
    ]
  );
  return rows[0];
}
