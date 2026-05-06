import app from '../../app';
import { runMigrations, cleanDb, createMerchant, createWallet, charge } from '../helpers';
import request from 'supertest';

beforeAll(async () => { await runMigrations(); });
beforeEach(async () => { await cleanDb(); });

describe('Concurrency', () => {
  it('only one of two simultaneous 80 ILS charges succeeds on a 100 ILS wallet', async () => {
    const merchant = await createMerchant();
    const wallet = await createWallet('emp-001', 'ILS', '100.00');

    const [res1, res2] = await Promise.all([
      charge(wallet.id, merchant.id, '80.00'),
      charge(wallet.id, merchant.id, '80.00'),
    ]);

    const statuses = [res1.body.data.status, res2.body.data.status].sort();
    expect(statuses).toEqual(['completed', 'declined']);

    const walletRes = await request(app).get(`/api/wallets/${wallet.id}`);
    expect(walletRes.body.data.balance).toBe('20.00');
  });

  it('wallet is never overdrawn under concurrent partial charges', async () => {
    const merchant = await createMerchant();
    const wallet = await createWallet('emp-001', 'ILS', '100.00');

    const results = await Promise.all(
      Array.from({ length: 5 }, () => charge(wallet.id, merchant.id, '40.00'))
    );

    const completed = results.filter(r => r.body.data.status === 'completed');
    const walletRes = await request(app).get(`/api/wallets/${wallet.id}`);
    const balance = parseFloat(walletRes.body.data.balance);

    // At most 2 charges of 40 can complete on 100 ILS (2 * 40 = 80 <= 100, 3 * 40 = 120 > 100)
    expect(completed.length).toBeLessThanOrEqual(2);
    expect(balance).toBeGreaterThanOrEqual(0);
    expect(balance).toBe(100 - completed.length * 40);
  });
});
