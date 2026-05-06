import { pool } from '../db/pool';
import { logger } from '../logger';
import * as walletRepo from '../repositories/walletRepository';
import * as merchantRepo from '../repositories/merchantRepository';
import * as transactionRepo from '../repositories/transactionRepository';
import * as ledgerRepo from '../repositories/ledgerRepository';
import { toMinorUnits, fromMinorUnits } from '../utils/money';
import {
  AppError,
  walletNotFound,
  merchantNotFound,
  transactionNotFound,
  walletInactive,
  merchantInactive,
  invalidRefund,
  validationError,
  authorizationNotFound,
  authorizationExpired,
  authorizationNotCapturable,
} from '../errors/AppError';

const MAX_RETRIES = 3;
const CONFLICT_ERROR = new AppError('conflict', 'Could not complete transaction due to high concurrency, please retry', 409);

const jitter = () => new Promise(r => setTimeout(r, Math.random() * 50));

const AUTHORIZATION_TTL_HOURS = 24;
import { Transaction } from '../types';

function serialize(t: Transaction) {
  return {
    id: t.id,
    wallet_id: t.wallet_id,
    merchant_id: t.merchant_id,
    type: t.type,
    amount: fromMinorUnits(t.amount_minor),
    currency: t.currency,
    status: t.status,
    decline_reason: t.decline_reason,
    original_transaction_id: t.original_transaction_id,
    client_request_id: t.client_request_id,
    expires_at: t.expires_at ?? null,
    created_at: t.created_at,
    updated_at: t.updated_at,
  };
}

export async function charge(params: {
  walletId: string;
  merchantId: string;
  amount: string;
  currency: string;
  clientRequestId?: string;
}) {
  const { walletId, merchantId, amount, currency, clientRequestId } = params;

  if (!walletId) throw validationError('wallet_id is required');
  if (!merchantId) throw validationError('merchant_id is required');
  if (!amount || isNaN(parseFloat(amount)) || parseFloat(amount) <= 0) throw validationError('amount must be a positive number');
  if (!/^\d+(\.\d{1,2})?$/.test(amount)) throw validationError('amount must have at most 2 decimal places');
  if (!currency || !/^[A-Z]{3}$/.test(currency)) throw validationError('currency must be a 3-letter ISO code');

  // Idempotency: return early if already processed
  if (clientRequestId) {
    const existing = await transactionRepo.findByClientRequestId(clientRequestId);
    if (existing) return serialize(existing);
  }

  const [merchant, amountMinor] = await Promise.all([
    merchantRepo.findById(merchantId),
    Promise.resolve(toMinorUnits(amount)),
  ]);

  if (!merchant) throw merchantNotFound(merchantId);
  if (merchant.status !== 'active') throw merchantInactive(merchantId);

  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    const wallet = await walletRepo.findById(walletId);
    if (!wallet) throw walletNotFound(walletId);
    if (wallet.status !== 'active') throw walletInactive(walletId);
    if (wallet.currency !== currency) throw validationError(`wallet currency is ${wallet.currency}, got ${currency}`);

    if (wallet.balance_minor < amountMinor) {
      // Declined — no wallet update needed, no version conflict possible
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const tx = await transactionRepo.create({
          walletId, merchantId, type: 'charge', amountMinor, currency,
          status: 'declined', declineReason: 'insufficient_funds', clientRequestId,
        }, client);
        await client.query('COMMIT');
        logger.warn({ transactionId: tx.id, walletId, amountMinor }, 'charge.declined insufficient_funds');
        return serialize(tx);
      } catch (err: any) {
        await client.query('ROLLBACK');
        if (err.code === '23505' && clientRequestId) {
          const existing = await transactionRepo.findByClientRequestId(clientRequestId);
          if (existing) return serialize(existing);
        }
        throw err;
      } finally {
        client.release();
      }
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const updated = await walletRepo.decrementBalanceOptimistic(walletId, amountMinor, wallet.version, client);
      if (!updated) {
        await client.query('ROLLBACK');
        logger.warn({ walletId, attempt }, 'charge.retry version_conflict');
        await jitter();
        continue;
      }

      const tx = await transactionRepo.create({
        walletId, merchantId, type: 'charge', amountMinor, currency,
        status: 'completed', clientRequestId,
      }, client);
      await ledgerRepo.create({ walletId, transactionId: tx.id, type: 'charge', amountMinor, currency }, client);
      await client.query('COMMIT');
      logger.info({ transactionId: tx.id, walletId, merchantId, amountMinor }, 'charge.completed');
      return serialize(tx);
    } catch (err: any) {
      await client.query('ROLLBACK');
      if (err.code === '23505' && clientRequestId) {
        const existing = await transactionRepo.findByClientRequestId(clientRequestId);
        if (existing) return serialize(existing);
      }
      throw err;
    } finally {
      client.release();
    }
  }
  throw CONFLICT_ERROR;
}

export async function refund(params: {
  originalTransactionId: string;
  amount?: string;
  clientRequestId?: string;
}) {
  const { originalTransactionId, clientRequestId } = params;

  if (!originalTransactionId) throw validationError('original_transaction_id is required');

  // Idempotency
  if (clientRequestId) {
    const existing = await transactionRepo.findByClientRequestId(clientRequestId);
    if (existing) return serialize(existing);
  }

  const originalTx = await transactionRepo.findById(originalTransactionId);
  if (!originalTx) throw transactionNotFound(originalTransactionId);
  if (originalTx.type !== 'charge') throw invalidRefund('Can only refund charge transactions');
  if (originalTx.status !== 'completed') throw invalidRefund('Can only refund completed transactions');

  if (params.amount && !/^\d+(\.\d{1,2})?$/.test(params.amount)) throw validationError('amount must have at most 2 decimal places');
  const amountMinor = params.amount ? toMinorUnits(params.amount) : originalTx.amount_minor;
  if (amountMinor <= 0) throw validationError('Refund amount must be positive');

  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    const wallet = await walletRepo.findById(originalTx.wallet_id);
    if (!wallet) throw walletNotFound(originalTx.wallet_id);

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // Sum check inside the transaction so concurrent refunds see each other's committed rows
      const alreadyRefunded = await transactionRepo.sumRefundsByOriginalId(originalTransactionId, client);
      const remaining = originalTx.amount_minor - alreadyRefunded;
      if (amountMinor > remaining) {
        await client.query('ROLLBACK');
        throw invalidRefund(
          `Refund amount ${fromMinorUnits(amountMinor)} exceeds remaining refundable amount ${fromMinorUnits(remaining)}`
        );
      }

      const updated = await walletRepo.incrementBalanceOptimistic(originalTx.wallet_id, amountMinor, wallet.version, client);
      if (!updated) {
        await client.query('ROLLBACK');
        logger.warn({ walletId: originalTx.wallet_id, attempt }, 'refund.retry version_conflict');
        await jitter();
        continue;
      }

      const tx = await transactionRepo.create({
        walletId: originalTx.wallet_id,
        merchantId: originalTx.merchant_id,
        type: 'refund',
        amountMinor,
        currency: originalTx.currency,
        status: 'completed',
        originalTransactionId,
        clientRequestId,
      }, client);
      await ledgerRepo.create({
        walletId: originalTx.wallet_id,
        transactionId: tx.id,
        type: 'refund',
        amountMinor,
        currency: originalTx.currency,
      }, client);
      await client.query('COMMIT');
      logger.info({ transactionId: tx.id, originalTransactionId, amountMinor }, 'refund.completed');
      return serialize(tx);
    } catch (err: any) {
      await client.query('ROLLBACK');
      if (err instanceof AppError) throw err;
      if (err.code === '23505' && clientRequestId) {
        const existing = await transactionRepo.findByClientRequestId(clientRequestId);
        if (existing) return serialize(existing);
      }
      throw err;
    } finally {
      client.release();
    }
  }
  throw CONFLICT_ERROR;
}

export async function authorize(params: {
  walletId: string;
  merchantId: string;
  amount: string;
  currency: string;
  clientRequestId?: string;
}) {
  const { walletId, merchantId, amount, currency, clientRequestId } = params;

  if (!walletId) throw validationError('wallet_id is required');
  if (!merchantId) throw validationError('merchant_id is required');
  if (!amount || isNaN(parseFloat(amount)) || parseFloat(amount) <= 0) throw validationError('amount must be a positive number');
  if (!/^\d+(\.\d{1,2})?$/.test(amount)) throw validationError('amount must have at most 2 decimal places');
  if (!currency || !/^[A-Z]{3}$/.test(currency)) throw validationError('currency must be a 3-letter ISO code');

  if (clientRequestId) {
    const existing = await transactionRepo.findByClientRequestId(clientRequestId);
    if (existing) return serialize(existing);
  }

  const merchant = await merchantRepo.findById(merchantId);
  if (!merchant) throw merchantNotFound(merchantId);
  if (merchant.status !== 'active') throw merchantInactive(merchantId);

  const amountMinor = toMinorUnits(amount);
  const expiresAt = new Date(Date.now() + AUTHORIZATION_TTL_HOURS * 60 * 60 * 1000);

  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    const wallet = await walletRepo.findById(walletId);
    if (!wallet) throw walletNotFound(walletId);
    if (wallet.status !== 'active') throw walletInactive(walletId);
    if (wallet.currency !== currency) throw validationError(`wallet currency is ${wallet.currency}, got ${currency}`);

    if (wallet.balance_minor < amountMinor) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const tx = await transactionRepo.create({
          walletId, merchantId, type: 'authorize', amountMinor, currency,
          status: 'declined', declineReason: 'insufficient_funds', clientRequestId,
        }, client);
        await client.query('COMMIT');
        logger.warn({ transactionId: tx.id, walletId, amountMinor }, 'authorize.declined insufficient_funds');
        return serialize(tx);
      } catch (err: any) {
        await client.query('ROLLBACK');
        if (err.code === '23505' && clientRequestId) {
          const existing = await transactionRepo.findByClientRequestId(clientRequestId);
          if (existing) return serialize(existing);
        }
        throw err;
      } finally {
        client.release();
      }
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const updated = await walletRepo.decrementBalanceOptimistic(walletId, amountMinor, wallet.version, client);
      if (!updated) {
        await client.query('ROLLBACK');
        logger.warn({ walletId, attempt }, 'authorize.retry version_conflict');
        await jitter();
        continue;
      }

      const tx = await transactionRepo.create({
        walletId, merchantId, type: 'authorize', amountMinor, currency,
        status: 'authorized', clientRequestId, expiresAt,
      }, client);
      await client.query('COMMIT');
      logger.info({ transactionId: tx.id, walletId, merchantId, amountMinor, expiresAt }, 'authorize.authorized');
      return serialize(tx);
    } catch (err: any) {
      await client.query('ROLLBACK');
      if (err.code === '23505' && clientRequestId) {
        const existing = await transactionRepo.findByClientRequestId(clientRequestId);
        if (existing) return serialize(existing);
      }
      throw err;
    } finally {
      client.release();
    }
  }
  throw CONFLICT_ERROR;
}

export async function capture(params: {
  authorizeTransactionId: string;
  clientRequestId?: string;
}) {
  const { authorizeTransactionId, clientRequestId } = params;

  if (!authorizeTransactionId) throw validationError('authorize_transaction_id is required');

  if (clientRequestId) {
    const existing = await transactionRepo.findByClientRequestId(clientRequestId);
    if (existing) return serialize(existing);
  }

  const authTx = await transactionRepo.findById(authorizeTransactionId);
  if (!authTx || authTx.type !== 'authorize') throw authorizationNotFound(authorizeTransactionId);
  if (authTx.status !== 'authorized') throw authorizationNotCapturable(authTx.status);

  // Capture does not change the wallet balance (already reserved at authorize time).
  // Use updateStatusConditional to prevent double-capture races without version retry.
  if (authTx.expires_at && authTx.expires_at < new Date()) {
    // Expired — release funds with optimistic retry, then surface the error
    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      const wallet = await walletRepo.findById(authTx.wallet_id);
      if (!wallet) throw walletNotFound(authTx.wallet_id);
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const statusUpdated = await transactionRepo.updateStatusConditional(authTx.id, 'expired', 'authorized', client);
        if (!statusUpdated) { await client.query('ROLLBACK'); break; }
        const creditUpdated = await walletRepo.incrementBalanceOptimistic(authTx.wallet_id, authTx.amount_minor, wallet.version, client);
        if (!creditUpdated) { await client.query('ROLLBACK'); await jitter(); continue; }
        await client.query('COMMIT');
        break;
      } catch (err: any) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }
    throw authorizationExpired(authTx.id, authTx.expires_at);
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const statusUpdated = await transactionRepo.updateStatusConditional(authTx.id, 'captured', 'authorized', client);
    if (!statusUpdated) {
      await client.query('ROLLBACK');
      throw authorizationNotCapturable('already captured or voided');
    }
    const tx = await transactionRepo.create({
      walletId: authTx.wallet_id,
      merchantId: authTx.merchant_id,
      type: 'capture',
      amountMinor: authTx.amount_minor,
      currency: authTx.currency,
      status: 'completed',
      originalTransactionId: authTx.id,
      clientRequestId,
    }, client);
    await ledgerRepo.create({
      walletId: authTx.wallet_id,
      transactionId: tx.id,
      type: 'charge',
      amountMinor: authTx.amount_minor,
      currency: authTx.currency,
    }, client);
    await client.query('COMMIT');
    logger.info({ transactionId: tx.id, authorizeTransactionId, amountMinor: authTx.amount_minor }, 'capture.completed');
    return serialize(tx);
  } catch (err: any) {
    await client.query('ROLLBACK');
    if (err instanceof AppError) throw err;
    if (err.code === '23505' && clientRequestId) {
      const existing = await transactionRepo.findByClientRequestId(clientRequestId);
      if (existing) return serialize(existing);
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function voidAuthorization(params: {
  authorizeTransactionId: string;
  clientRequestId?: string;
}) {
  const { authorizeTransactionId, clientRequestId } = params;

  if (!authorizeTransactionId) throw validationError('authorize_transaction_id is required');

  if (clientRequestId) {
    const existing = await transactionRepo.findByClientRequestId(clientRequestId);
    if (existing) return serialize(existing);
  }

  const authTx = await transactionRepo.findById(authorizeTransactionId);
  if (!authTx || authTx.type !== 'authorize') throw authorizationNotFound(authorizeTransactionId);
  if (authTx.status !== 'authorized') throw authorizationNotCapturable(authTx.status);

  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    const wallet = await walletRepo.findById(authTx.wallet_id);
    if (!wallet) throw walletNotFound(authTx.wallet_id);

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const statusUpdated = await transactionRepo.updateStatusConditional(authTx.id, 'voided', 'authorized', client);
      if (!statusUpdated) {
        await client.query('ROLLBACK');
        throw authorizationNotCapturable('already captured or voided');
      }
      const creditUpdated = await walletRepo.incrementBalanceOptimistic(authTx.wallet_id, authTx.amount_minor, wallet.version, client);
      if (!creditUpdated) {
        await client.query('ROLLBACK');
        logger.warn({ walletId: authTx.wallet_id, attempt }, 'void.retry version_conflict');
        await jitter();
        continue;
      }

      const tx = await transactionRepo.create({
        walletId: authTx.wallet_id,
        merchantId: authTx.merchant_id,
        type: 'void',
        amountMinor: authTx.amount_minor,
        currency: authTx.currency,
        status: 'completed',
        originalTransactionId: authTx.id,
        clientRequestId,
      }, client);
      await client.query('COMMIT');
      logger.info({ transactionId: tx.id, authorizeTransactionId, amountMinor: authTx.amount_minor }, 'void.completed');
      return serialize(tx);
    } catch (err: any) {
      await client.query('ROLLBACK');
      if (err instanceof AppError) throw err;
      if (err.code === '23505' && clientRequestId) {
        const existing = await transactionRepo.findByClientRequestId(clientRequestId);
        if (existing) return serialize(existing);
      }
      throw err;
    } finally {
      client.release();
    }
  }
  throw CONFLICT_ERROR;
}

export async function getTransaction(id: string) {
  const tx = await transactionRepo.findById(id);
  if (!tx) throw transactionNotFound(id);
  return serialize(tx);
}

export async function listTransactions(params: {
  walletId?: string;
  merchantId?: string;
  status?: string;
  limit?: number;
  offset?: number;
}) {
  const txs = await transactionRepo.findAll({
    ...params,
    limit: params.limit ?? 20,
    offset: params.offset ?? 0,
  });
  return txs.map(serialize);
}
