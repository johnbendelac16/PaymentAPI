import * as merchantRepo from '../repositories/merchantRepository';
import { merchantNotFound, validationError } from '../errors/AppError';
import { Merchant } from '../types';

function serialize(m: Merchant) {
  return {
    id: m.id,
    name: m.name,
    status: m.status,
    created_at: m.created_at,
    updated_at: m.updated_at,
  };
}

export async function createMerchant(name: string) {
  if (!name?.trim()) throw validationError('name is required');
  const merchant = await merchantRepo.create(name.trim());
  return serialize(merchant);
}

export async function getMerchant(id: string) {
  const merchant = await merchantRepo.findById(id);
  if (!merchant) throw merchantNotFound(id);
  return serialize(merchant);
}

export async function listMerchants(limit = 20, offset = 0) {
  const merchants = await merchantRepo.findAll(limit, offset);
  return merchants.map(serialize);
}

export async function setMerchantStatus(id: string, status: 'active' | 'inactive') {
  const merchant = await merchantRepo.updateStatus(id, status);
  if (!merchant) throw merchantNotFound(id);
  return serialize(merchant);
}
