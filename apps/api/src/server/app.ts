import express, { Request, Response, NextFunction, Express } from 'express';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import { IncidentRouter } from './incidentRoutes.js';
import { AppDependencies } from '../interfaces/common.js';

export function createApp(deps: AppDependencies): Express {
  const app = express();
  app.use(
    cors({
      origin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
    }),
  );

  app.use(express.json({ limit: '100kb' }));

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000, // 1 minutes
    limit: 20, // Limit each IP to 20 requests per window
    standardHeaders: 'draft-7', // Return rate limit info in the `RateLimit-*` headers
    legacyHeaders: false, // Disable the `X-RateLimit-*` headers
    message: { error: 'Too many requests, please try again later.' },
  });

  app.get('/health', (_req: Request, res: Response) => {
    res.status(200).json({ status: 'ok' });
  });

  app.use('/api/incidents', apiLimiter, IncidentRouter(deps));

  app.use(errorHandler);

  return app;
}

const errorHandler = (err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err.stack);
  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({ error: 'Invalid JSON payload' });
    return;
  }
  res.status(500).json({ error: 'Something went wrong!' });
};
