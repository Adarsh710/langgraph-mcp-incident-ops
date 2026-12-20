import express, { Request, Response, NextFunction, Express } from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { createIncident, getIncidentById } from '../db/incidents.js';
import z from 'zod';
import { AlertPayloadSchema } from '@incident-ops/shared-schemas';

export function createApp(): Express {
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

  app.use('/api/incidents', apiLimiter);

  app.get('/health', (_req: Request, res: Response) => {
    res.status(200).json({ status: 'ok' });
  });

  app.get('/api/incidents/:id', async (req: Request, res: Response) => {
    const incidentId = req.params.id as string;
    if (!z.uuid().validate(incidentId)) {
      res.status(400).json({ error: 'Invalid incident ID' });
      return;
    }

    const incident = await getIncidentById(incidentId);
    if (incident) {
      res.status(200).json({ incident });
      return;
    }

    res.status(404).json({ error: 'Incident not found' });
  });

  app.post('/api/incidents', async (req: Request, res: Response) => {
    const parsedBody = AlertPayloadSchema.safeParse(req.body);
    if (parsedBody.error) {
      res.status(400).json({ error: parsedBody.error.issues });
      return;
    }
    if (parsedBody.success) {
      const incident = await createIncident(parsedBody.data);
      res.status(201).json({ incident });
      return;
    }
  });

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
