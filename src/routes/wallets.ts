import { Router, Request, Response, NextFunction } from 'express';
import * as walletService from '../services/walletService';
import * as ledgerRepo from '../repositories/ledgerRepository';
import { validationError } from '../errors/AppError';
import { fromMinorUnits } from '../utils/money';

const router = Router();

router.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const wallet = await walletService.createWallet(
      req.body.owner_id,
      req.body.currency,
      req.body.initial_balance
    );
    res.status(201).json({ data: wallet });
  } catch (err) { next(err); }
});

router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const limit = Math.min(parseInt(req.query.limit as string) || 20, 100);
    const offset = parseInt(req.query.offset as string) || 0;
    const wallets = await walletService.listWallets(limit, offset);
    res.json({ data: wallets });
  } catch (err) { next(err); }
});

router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const wallet = await walletService.getWallet(req.params.id);
    res.json({ data: wallet });
  } catch (err) { next(err); }
});

router.patch('/:id/status', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { status } = req.body;
    if (status !== 'active' && status !== 'inactive') {
      throw validationError('status must be "active" or "inactive"');
    }
    const wallet = await walletService.setWalletStatus(req.params.id, status);
    res.json({ data: wallet });
  } catch (err) { next(err); }
});

router.get('/:id/ledger-entries', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const limit = Math.min(parseInt(req.query.limit as string) || 20, 100);
    const offset = parseInt(req.query.offset as string) || 0;
    const entries = await ledgerRepo.findByWalletId(req.params.id, limit, offset);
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
