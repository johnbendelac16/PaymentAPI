import { Router, Request, Response, NextFunction } from 'express';
import * as transactionService from '../services/transactionService';
import * as ledgerRepo from '../repositories/ledgerRepository';
import { fromMinorUnits } from '../utils/money';

const router = Router();

router.post('/charge', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const tx = await transactionService.charge({
      walletId: req.body.wallet_id,
      merchantId: req.body.merchant_id,
      amount: req.body.amount,
      currency: req.body.currency,
      clientRequestId: req.body.client_request_id,
    });
    const statusCode = tx.status === 'completed' ? 201 : 200;
    res.status(statusCode).json({ data: tx });
  } catch (err) { next(err); }
});

router.post('/refund', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const tx = await transactionService.refund({
      originalTransactionId: req.body.original_transaction_id,
      amount: req.body.amount,
      clientRequestId: req.body.client_request_id,
    });
    res.status(201).json({ data: tx });
  } catch (err) { next(err); }
});

router.post('/authorize', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const tx = await transactionService.authorize({
      walletId: req.body.wallet_id,
      merchantId: req.body.merchant_id,
      amount: req.body.amount,
      currency: req.body.currency,
      clientRequestId: req.body.client_request_id,
    });
    const statusCode = tx.status === 'authorized' ? 201 : 200;
    res.status(statusCode).json({ data: tx });
  } catch (err) { next(err); }
});

router.post('/capture', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const tx = await transactionService.capture({
      authorizeTransactionId: req.body.authorize_transaction_id,
      clientRequestId: req.body.client_request_id,
    });
    res.status(201).json({ data: tx });
  } catch (err) { next(err); }
});

router.post('/void', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const tx = await transactionService.voidAuthorization({
      authorizeTransactionId: req.body.authorize_transaction_id,
      clientRequestId: req.body.client_request_id,
    });
    res.status(201).json({ data: tx });
  } catch (err) { next(err); }
});

router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const txs = await transactionService.listTransactions({
      walletId: req.query.wallet_id as string,
      merchantId: req.query.merchant_id as string,
      status: req.query.status as string,
      limit: Math.min(parseInt(req.query.limit as string) || 20, 100),
      offset: parseInt(req.query.offset as string) || 0,
    });
    res.json({ data: txs });
  } catch (err) { next(err); }
});

router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const tx = await transactionService.getTransaction(req.params.id);
    res.json({ data: tx });
  } catch (err) { next(err); }
});

router.get('/:id/ledger-entries', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const entries = await ledgerRepo.findByTransactionId(req.params.id);
    res.json({
      data: entries.map(e => ({
        ...e,
        amount: fromMinorUnits(e.amount_minor),
        amount_minor: undefined,
      })),
    });
  } catch (err) { next(err); }
});

export default router;
