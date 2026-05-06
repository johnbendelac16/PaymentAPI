import { fromMinorUnits } from '../utils/money';

export class AppError extends Error {
  constructor(
    public readonly code: string,
    public readonly message: string,
    public readonly statusCode: number,
    public readonly details?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export function walletNotFound(id: string): AppError {
  return new AppError('wallet_not_found', 'Wallet not found', 404, { wallet_id: id });
}

export function merchantNotFound(id: string): AppError {
  return new AppError('merchant_not_found', 'Merchant not found', 404, { merchant_id: id });
}

export function transactionNotFound(id: string): AppError {
  return new AppError('transaction_not_found', 'Transaction not found', 404, { transaction_id: id });
}

export function walletInactive(id: string): AppError {
  return new AppError('wallet_inactive', 'Wallet is not active', 422, { wallet_id: id });
}

export function merchantInactive(id: string): AppError {
  return new AppError('merchant_inactive', 'Merchant is not active', 422, { merchant_id: id });
}

export function insufficientFunds(walletId: string, available: number, requested: number): AppError {
  return new AppError(
    'insufficient_funds',
    'Wallet does not have enough available balance',
    409,
    {
      wallet_id: walletId,
      available_balance: fromMinorUnits(available),
      requested_amount: fromMinorUnits(requested),
    }
  );
}

export function invalidRefund(reason: string): AppError {
  return new AppError('invalid_refund', reason, 422);
}

export function validationError(message: string, details?: Record<string, unknown>): AppError {
  return new AppError('validation_error', message, 400, details);
}

export function authorizationNotFound(id: string): AppError {
  return new AppError('authorization_not_found', 'Authorization transaction not found', 404, { transaction_id: id });
}

export function authorizationExpired(id: string, expiredAt: Date): AppError {
  return new AppError('authorization_expired', 'Authorization has expired', 422, {
    transaction_id: id,
    expired_at: expiredAt.toISOString(),
  });
}

export function authorizationNotCapturable(status: string): AppError {
  return new AppError('authorization_not_capturable', `Authorization cannot be captured (status: ${status})`, 422);
}
