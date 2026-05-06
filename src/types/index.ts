export interface Wallet {
  id: string;
  owner_id: string;
  currency: string;
  balance_minor: number;
  version: number;
  status: 'active' | 'inactive';
  created_at: Date;
  updated_at: Date;
}

export interface Merchant {
  id: string;
  name: string;
  status: 'active' | 'inactive';
  created_at: Date;
  updated_at: Date;
}

export interface Transaction {
  id: string;
  wallet_id: string;
  merchant_id: string;
  type: 'charge' | 'refund' | 'authorize' | 'capture' | 'void';
  amount_minor: number;
  currency: string;
  status: 'completed' | 'declined' | 'authorized' | 'captured' | 'voided' | 'expired';
  decline_reason: string | null;
  original_transaction_id: string | null;
  client_request_id: string | null;
  expires_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface LedgerEntry {
  id: string;
  wallet_id: string;
  transaction_id: string;
  type: 'charge' | 'refund';
  amount_minor: number;
  currency: string;
  created_at: Date;
}
