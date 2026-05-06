import request from 'supertest';
import app from '../../app';
import { runMigrations, cleanDb, createMerchant, createWallet, charge, refund } from '../helpers';

beforeAll(async () => { await runMigrations(); });
beforeEach(async () => { await cleanDb(); });

describe('Charge', () => {
  it('completes and deducts balance', async () => {
    const merchant = await createMerchant();
    const wallet = await createWallet('emp-001', 'ILS', '100.00');
    const res = await charge(wallet.id, merchant.id, '80.00');
    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe('completed');

    const walletRes = await request(app).get(`/api/wallets/${wallet.id}`);
    expect(walletRes.body.data.balance).toBe('20.00');
  });

  it('declines when balance is insufficient', async () => {
    const merchant = await createMerchant();
    const wallet = await createWallet('emp-001', 'ILS', '50.00');
    const res = await charge(wallet.id, merchant.id, '80.00');
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('declined');
    expect(res.body.data.decline_reason).toBe('insufficient_funds');

    const walletRes = await request(app).get(`/api/wallets/${wallet.id}`);
    expect(walletRes.body.data.balance).toBe('50.00');
  });

  it('is idempotent with client_request_id', async () => {
    const merchant = await createMerchant();
    const wallet = await createWallet('emp-001', 'ILS', '100.00');
    const res1 = await charge(wallet.id, merchant.id, '80.00', 'req-abc');
    const res2 = await charge(wallet.id, merchant.id, '80.00', 'req-abc');
    expect(res1.body.data.id).toBe(res2.body.data.id);

    const walletRes = await request(app).get(`/api/wallets/${wallet.id}`);
    expect(walletRes.body.data.balance).toBe('20.00');
  });

  it('rejects charge on inactive wallet', async () => {
    const merchant = await createMerchant();
    const wallet = await createWallet();
    await request(app).patch(`/api/wallets/${wallet.id}/status`).send({ status: 'inactive' });
    const res = await charge(wallet.id, merchant.id, '10.00');
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('wallet_inactive');
  });

  it('rejects charge from inactive merchant', async () => {
    const merchant = await createMerchant();
    const wallet = await createWallet();
    await request(app).patch(`/api/merchants/${merchant.id}/status`).send({ status: 'inactive' });
    const res = await charge(wallet.id, merchant.id, '10.00');
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('merchant_inactive');
  });

  it('creates a ledger entry for a completed charge', async () => {
    const merchant = await createMerchant();
    const wallet = await createWallet();
    const res = await charge(wallet.id, merchant.id, '40.00');
    const ledger = await request(app).get(`/api/transactions/${res.body.data.id}/ledger-entries`);
    expect(ledger.body.data).toHaveLength(1);
    expect(ledger.body.data[0]).toMatchObject({ type: 'charge', amount: '40.00' });
  });

  it('does not create a ledger entry for a declined charge', async () => {
    const merchant = await createMerchant();
    const wallet = await createWallet('emp-001', 'ILS', '10.00');
    const res = await charge(wallet.id, merchant.id, '80.00');
    expect(res.body.data.status).toBe('declined');
    const ledger = await request(app).get(`/api/transactions/${res.body.data.id}/ledger-entries`);
    expect(ledger.body.data).toHaveLength(0);
  });
});

describe('Refund', () => {
  it('full refund credits the wallet', async () => {
    const merchant = await createMerchant();
    const wallet = await createWallet('emp-001', 'ILS', '100.00');
    const chargeRes = await charge(wallet.id, merchant.id, '80.00');
    const refundRes = await refund(chargeRes.body.data.id);
    expect(refundRes.status).toBe(201);
    expect(refundRes.body.data.status).toBe('completed');
    expect(refundRes.body.data.type).toBe('refund');

    const walletRes = await request(app).get(`/api/wallets/${wallet.id}`);
    expect(walletRes.body.data.balance).toBe('100.00');
  });

  it('partial refund credits correct amount', async () => {
    const merchant = await createMerchant();
    const wallet = await createWallet('emp-001', 'ILS', '100.00');
    const chargeRes = await charge(wallet.id, merchant.id, '80.00');
    await refund(chargeRes.body.data.id, '30.00');

    const walletRes = await request(app).get(`/api/wallets/${wallet.id}`);
    expect(walletRes.body.data.balance).toBe('50.00');
  });

  it('rejects refund exceeding original charge', async () => {
    const merchant = await createMerchant();
    const wallet = await createWallet('emp-001', 'ILS', '100.00');
    const chargeRes = await charge(wallet.id, merchant.id, '80.00');
    const refundRes = await refund(chargeRes.body.data.id, '90.00');
    expect(refundRes.status).toBe(422);
    expect(refundRes.body.error.code).toBe('invalid_refund');
  });

  it('rejects cumulative refunds exceeding charge', async () => {
    const merchant = await createMerchant();
    const wallet = await createWallet('emp-001', 'ILS', '100.00');
    const chargeRes = await charge(wallet.id, merchant.id, '80.00');
    await refund(chargeRes.body.data.id, '50.00');
    const secondRefund = await refund(chargeRes.body.data.id, '40.00');
    expect(secondRefund.status).toBe(422);
    expect(secondRefund.body.error.code).toBe('invalid_refund');
  });

  it('rejects refund of a declined charge', async () => {
    const merchant = await createMerchant();
    const wallet = await createWallet('emp-001', 'ILS', '10.00');
    const declinedCharge = await charge(wallet.id, merchant.id, '80.00');
    expect(declinedCharge.body.data.status).toBe('declined');
    const refundRes = await refund(declinedCharge.body.data.id);
    expect(refundRes.status).toBe(422);
  });

  it('is idempotent with client_request_id', async () => {
    const merchant = await createMerchant();
    const wallet = await createWallet('emp-001', 'ILS', '100.00');
    const chargeRes = await charge(wallet.id, merchant.id, '80.00');
    const r1 = await refund(chargeRes.body.data.id, '30.00', 'refund-001');
    const r2 = await refund(chargeRes.body.data.id, '30.00', 'refund-001');
    expect(r1.body.data.id).toBe(r2.body.data.id);

    const walletRes = await request(app).get(`/api/wallets/${wallet.id}`);
    expect(walletRes.body.data.balance).toBe('50.00');
  });

  it('creates a ledger entry for a refund', async () => {
    const merchant = await createMerchant();
    const wallet = await createWallet('emp-001', 'ILS', '100.00');
    const chargeRes = await charge(wallet.id, merchant.id, '80.00');
    const refundRes = await refund(chargeRes.body.data.id, '30.00');
    const ledger = await request(app).get(`/api/transactions/${refundRes.body.data.id}/ledger-entries`);
    expect(ledger.body.data).toHaveLength(1);
    expect(ledger.body.data[0]).toMatchObject({ type: 'refund', amount: '30.00' });
  });
});

describe('Ledger', () => {
  it('wallet ledger shows all entries in order', async () => {
    const merchant = await createMerchant();
    const wallet = await createWallet('emp-001', 'ILS', '100.00');
    const chargeRes = await charge(wallet.id, merchant.id, '80.00');
    await refund(chargeRes.body.data.id, '30.00');
    const ledger = await request(app).get(`/api/wallets/${wallet.id}/ledger-entries`);
    expect(ledger.body.data).toHaveLength(2);
    const types = ledger.body.data.map((e: any) => e.type);
    expect(types).toContain('charge');
    expect(types).toContain('refund');
  });
});
