import { Request, Response, NextFunction } from 'express';
import { AppError } from './AppError';
import { logger } from '../logger';

export function errorMiddleware(
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        status: err.statusCode,
        ...(err.details ? { details: err.details } : {}),
      },
    });
    return;
  }

  // Postgres: invalid UUID syntax
  if ((err as any).code === '22P02') {
    res.status(400).json({
      error: { code: 'invalid_id_format', message: 'Invalid ID format', status: 400 },
    });
    return;
  }

  logger.error({ err }, 'Unexpected error');
  res.status(500).json({
    error: {
      code: 'internal_error',
      message: 'An unexpected error occurred',
      status: 500,
    },
  });
}
