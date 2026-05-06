import request from 'supertest';
import app from '../../app';
import { runMigrations, cleanDb } from '../helpers';

beforeAll(async () => { await runMigrations(); });
beforeEach(async () => { await cleanDb(); });

describe('POST /api/merchants', () => {
  it('creates a merchant and returns 201', async () => {
    const res = await request(app).post('/api/merchants').send({ name: 'Acme' });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ name: 'Acme', status: 'active' });
    expect(res.body.data.id).toBeDefined();
  });

  it('returns 400 when name is missing', async () => {
    const res = await request(app).post('/api/merchants').send({});
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('validation_error');
  });
});

describe('GET /api/merchants/:id', () => {
  it('returns the merchant', async () => {
    const created = await request(app).post('/api/merchants').send({ name: 'Acme' });
    const res = await request(app).get(`/api/merchants/${created.body.data.id}`);
    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe('Acme');
  });

  it('returns 404 for unknown id', async () => {
    const res = await request(app).get('/api/merchants/00000000-0000-0000-0000-000000000000');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('merchant_not_found');
  });

  it('returns 400 for invalid UUID', async () => {
    const res = await request(app).get('/api/merchants/not-a-uuid');
    expect(res.status).toBe(400);
  });
});

describe('GET /api/merchants', () => {
  it('returns a list of merchants', async () => {
    await request(app).post('/api/merchants').send({ name: 'A' });
    await request(app).post('/api/merchants').send({ name: 'B' });
    const res = await request(app).get('/api/merchants');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
  });
});

describe('PATCH /api/merchants/:id/status', () => {
  it('deactivates a merchant', async () => {
    const { body: { data: merchant } } = await request(app).post('/api/merchants').send({ name: 'Acme' });
    const res = await request(app).patch(`/api/merchants/${merchant.id}/status`).send({ status: 'inactive' });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('inactive');
  });

  it('returns 400 for invalid status value', async () => {
    const { body: { data: merchant } } = await request(app).post('/api/merchants').send({ name: 'Acme' });
    const res = await request(app).patch(`/api/merchants/${merchant.id}/status`).send({ status: 'suspended' });
    expect(res.status).toBe(400);
  });
});
