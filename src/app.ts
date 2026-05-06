import express from 'express';
import pinoHttp from 'pino-http';
import merchantRoutes from './routes/merchants';
import walletRoutes from './routes/wallets';
import transactionRoutes from './routes/transactions';
import { errorMiddleware } from './errors/errorMiddleware';
import { logger } from './logger';
import { pool } from './db/pool';

const app = express();

app.use(express.json());
app.use(pinoHttp({ logger }));

app.get('/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', db: 'ok', uptime: process.uptime() });
  } catch {
    res.status(503).json({ status: 'error', db: 'unreachable', uptime: process.uptime() });
  }
});

app.use('/api/merchants', merchantRoutes);
app.use('/api/wallets', walletRoutes);
app.use('/api/transactions', transactionRoutes);

app.use(errorMiddleware);

export default app;
