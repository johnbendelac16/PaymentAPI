import request from 'supertest';
import app from '../../app';
import { runMigrations, cleanDb } from '../helpers';

beforeAll(async () => { await runMigrations(); });
beforeEach(async () => { await cleanDb(); });

describe('POST /api/wallets', () => {
  it('creates a wallet with initial balance', async () => {
    const res = await request(app).post('/api/wallets').send({ owner_id: 'emp-001', currency: 'ILS', initial_balance: '50.00' });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ owner_id: 'emp-001', currency: 'ILS', balance: '50.00', status: 'active' });
  });

  it('creates a wallet with zero balance when initial_balance omitted', async () => {
    const res = await request(app).post('/api/wallets').send({ owner_id: 'emp-001', currency: 'ILS' });
    expect(res.status).toBe(201);
    expect(res.body.data.balance).toBe('0.00');
  });

  it('returns 400 for invalid currency', async () => {
    const res = await request(app).post('/api/wallets').send({ owner_id: 'emp-001', currency: 'xx' });
    expect(res.status).toBe(400);
  });
});

describe('GET /api/wallets/:id', () => {
  it('returns wallet with balance', async () => {
    const { body: { data: wallet } } = await request(app).post('/api/wallets').send({ owner_id: 'emp-001', currency: 'ILS', initial_balance: '200.00' });
    const res = await request(app).get(`/api/wallets/${wallet.id}`);
    expect(res.status).toBe(200);
    expect(res.body.data.balance).toBe('200.00');
  });

  it('returns 404 for unknown wallet', async () => {
    const res = await request(app).get('/api/wallets/00000000-0000-0000-0000-000000000000');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('wallet_not_found');
  });
});

describe('PATCH /api/wallets/:id/status', () => {
  it('deactivates a wallet', async () => {
    const { body: { data: wallet } } = await request(app).post('/api/wallets').send({ owner_id: 'emp-001', currency: 'ILS' });
    const res = await request(app).patch(`/api/wallets/${wallet.id}/status`).send({ status: 'inactive' });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('inactive');
  });
});
