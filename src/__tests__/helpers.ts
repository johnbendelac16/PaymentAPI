import request from 'supertest';
import app from '../app';
import { pool } from '../db/pool';
import fs from 'fs';
import path from 'path';

export async function runMigrations() {
  const dir = path.join(__dirname, '../db/migrations');
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort();
  for (const file of files) {
    const sql = fs.readFileSync(path.join(dir, file), 'utf-8');
    await pool.query(sql);
  }
}

export async function cleanDb() {
  await pool.query('TRUNCATE ledger_entries, transactions, wallets, merchants CASCADE');
}

export async function createMerchant(name = 'Test Merchant') {
  const res = await request(app)
    .post('/api/merchants')
    .send({ name });
  return res.body.data;
}

export async function createWallet(
  ownerId = 'emp-001',
  currency = 'ILS',
  initialBalance = '100.00'
) {
  const res = await request(app)
    .post('/api/wallets')
    .send({ owner_id: ownerId, currency, initial_balance: initialBalance });
  return res.body.data;
}

export async function charge(walletId: string, merchantId: string, amount: string, clientRequestId?: string) {
  return request(app)
    .post('/api/transactions/charge')
    .send({ wallet_id: walletId, merchant_id: merchantId, amount, currency: 'ILS', client_request_id: clientRequestId });
}

export async function refund(originalTransactionId: string, amount?: string, clientRequestId?: string) {
  return request(app)
    .post('/api/transactions/refund')
    .send({ original_transaction_id: originalTransactionId, amount, client_request_id: clientRequestId });
}

export { pool };
