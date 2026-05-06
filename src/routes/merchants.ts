import { Router, Request, Response, NextFunction } from 'express';
import * as merchantService from '../services/merchantService';
import { validationError } from '../errors/AppError';

const router = Router();

router.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const merchant = await merchantService.createMerchant(req.body.name);
    res.status(201).json({ data: merchant });
  } catch (err) { next(err); }
});

router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const limit = Math.min(parseInt(req.query.limit as string) || 20, 100);
    const offset = parseInt(req.query.offset as string) || 0;
    const merchants = await merchantService.listMerchants(limit, offset);
    res.json({ data: merchants });
  } catch (err) { next(err); }
});

router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const merchant = await merchantService.getMerchant(req.params.id);
    res.json({ data: merchant });
  } catch (err) { next(err); }
});

router.patch('/:id/status', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { status } = req.body;
    if (status !== 'active' && status !== 'inactive') {
      throw validationError('status must be "active" or "inactive"');
    }
    const merchant = await merchantService.setMerchantStatus(req.params.id, status);
    res.json({ data: merchant });
  } catch (err) { next(err); }
});

export default router;
