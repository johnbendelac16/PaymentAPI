-- Expand transaction type and status enums to support authorize/capture/void flow
DO $$
BEGIN
  ALTER TABLE transactions DROP CONSTRAINT IF EXISTS transactions_type_valid;
  ALTER TABLE transactions ADD CONSTRAINT transactions_type_valid
    CHECK (type IN ('charge', 'refund', 'authorize', 'capture', 'void'));

  ALTER TABLE transactions DROP CONSTRAINT IF EXISTS transactions_status_valid;
  ALTER TABLE transactions ADD CONSTRAINT transactions_status_valid
    CHECK (status IN ('completed', 'declined', 'authorized', 'captured', 'voided', 'expired'));
END$$;

ALTER TABLE transactions ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_transactions_expires_at
  ON transactions (expires_at)
  WHERE status = 'authorized';
