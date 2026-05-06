import * as walletRepo from '../repositories/walletRepository';
import { toMinorUnits, fromMinorUnits } from '../utils/money';
import { walletNotFound, validationError } from '../errors/AppError';
import { Wallet } from '../types';

function serialize(w: Wallet) {
  return {
    id: w.id,
    owner_id: w.owner_id,
    currency: w.currency,
    balance: fromMinorUnits(w.balance_minor),
    status: w.status,
    created_at: w.created_at,
    updated_at: w.updated_at,
  };
}

export async function createWallet(ownerId: string, currency: string, initialBalance?: string) {
  if (!ownerId) throw validationError('owner_id is required');
  if (!currency || !/^[A-Z]{3}$/.test(currency)) throw validationError('currency must be a 3-letter ISO code');
  if (initialBalance !== undefined && initialBalance !== null) {
    if (!/^\d+(\.\d{1,2})?$/.test(initialBalance)) throw validationError('initial_balance must be a non-negative number with at most 2 decimal places');
  }
  const balanceMinor = initialBalance ? toMinorUnits(initialBalance) : 0;
  const wallet = await walletRepo.create({ ownerId, currency, initialBalanceMinor: balanceMinor });
  return serialize(wallet);
}

export async function getWallet(id: string) {
  const wallet = await walletRepo.findById(id);
  if (!wallet) throw walletNotFound(id);
  return serialize(wallet);
}

export async function listWallets(limit = 20, offset = 0) {
  const wallets = await walletRepo.findAll(limit, offset);
  return wallets.map(serialize);
}

export async function setWalletStatus(id: string, status: 'active' | 'inactive') {
  const wallet = await walletRepo.updateStatus(id, status);
  if (!wallet) throw walletNotFound(id);
  return serialize(wallet);
}
