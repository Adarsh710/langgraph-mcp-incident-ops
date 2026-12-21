import { Request, Response } from 'express';
import z from 'zod';
import { createIncident, getIncidentById } from '../db/incidents.js';
import { AlertPayloadSchema } from '@incident-ops/shared-schemas';
import { initSSE, sendSSE } from './sse.js';
import { createTraceCallbacks } from '../services/incidentService.js';
import { AppDependencies } from '../interfaces/common.js';

export default function IncidentController(deps: AppDependencies) {
  async function getIncident(req: Request, res: Response) {
    console.log('Getting incident');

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
  }

  async function createNewIncident(req: Request, res: Response) {
    const parsedBody = AlertPayloadSchema.safeParse(req.body);
    if (parsedBody.error) {
      res.status(400).json({ error: parsedBody.error.issues });
      return;
    }
    if (parsedBody.success) {
      const incident = await createIncident(parsedBody.data);
      deps.alertStore.set(incident.id, parsedBody.data);
      res.status(201).json({ incident });
      return;
    }
  }

  async function getIncidentStream(req: Request, res: Response) {
    const incidentId = req.params.id as string;
    if (!z.uuid().validate(incidentId)) {
      res.status(400).json({ error: 'Invalid incident ID' });
      return;
    }
    const incident = await getIncidentById(incidentId);
    const alert = deps.alertStore.get(incidentId);

    if (!incident || !alert) {
      res.status(404).json({ error: 'Incident not found' });
      return;
    }

    const abortController = new AbortController();

    const { heartbeat } = initSSE(res);

    res.on('close', () => {
      if (!res.writableFinished) abortController.abort();
    });

    try {
      const stream = await deps.runtime.graph.stream(
        { incidentId, alert, environment: 'production' },
        {
          configurable: { thread_id: incidentId },
          streamMode: ['updates', 'debug'],
          callbacks: [createTraceCallbacks(res)],
          signal: abortController.signal,
        },
      );

      for await (const [mode, chunk] of stream) {
        if (mode === 'debug' && chunk && typeof chunk === 'object') {
          const eventType = 'type' in chunk ? String(chunk.type) : 'unknown';
          const inner =
            'payload' in chunk && chunk.payload && typeof chunk.payload === 'object'
              ? (chunk.payload as Record<string, unknown>)
              : undefined;
          const name = inner && typeof inner['name'] === 'string' ? inner['name'] : undefined;

          if (eventType === 'task' && name) {
            sendSSE(res, 'node_started', { node: name });
          } else if (eventType === 'checkpoint') {
            sendSSE(res, 'checkpoint_saved', { incidentId });
          }
          continue;
        }

        if (mode === 'updates' && chunk && typeof chunk === 'object') {
          for (const [nodeName, update] of Object.entries(chunk)) {
            if (nodeName === '__interrupt__') {
              const value = Array.isArray(update)
                ? (update[0] as { value?: unknown } | undefined)?.value
                : update;
              sendSSE(res, 'interrupted', { value: value ?? null });
              continue;
            }

            const payload: Record<string, unknown> = { node: nodeName };
            if (update && typeof update === 'object') {
              const rec = update as Record<string, unknown>;
              if (rec['status'] !== undefined) payload['status'] = rec['status'];
              if (rec['stepCount'] !== undefined) payload['stepCount'] = rec['stepCount'];
              if (rec['tokensUsed'] !== undefined) payload['tokensUsed'] = rec['tokensUsed'];
              if (Array.isArray(rec['retrievedRunbooks'])) {
                payload['runbooks'] = rec['retrievedRunbooks'].length;
              }
              if (rec['diagnosis'] !== undefined) payload['diagnosis'] = rec['diagnosis'];
              if (rec['validationError'] !== undefined) {
                payload['validationError'] = rec['validationError'];
              }
              if (rec['remediationResult'] !== undefined) {
                payload['remediationResult'] = rec['remediationResult'];
              }
              if (rec['error'] !== undefined) payload['error'] = rec['error'];
            }

            sendSSE(res, 'node_completed', payload);
          }
        }
      }

      if (!abortController.signal.aborted) {
        const snapshot = await deps.runtime.graph.getState({
          configurable: { thread_id: incidentId },
        });
        const pendingInterrupt = snapshot.tasks.flatMap((task) => task.interrupts)[0];
        sendSSE(res, 'run_complete', {
          status: snapshot.values.status,
          stepCount: snapshot.values.stepCount,
          tokensUsed: snapshot.values.tokensUsed,
          retrievedRunbooks: snapshot.values.retrievedRunbooks,
          diagnosis: snapshot.values.diagnosis,
          remediationResult: snapshot.values.remediationResult,
          error: snapshot.values.error,
          pendingInterrupt: pendingInterrupt?.value ?? null,
        });
      }
    } catch (error) {
      if (abortController.signal.aborted) {
        console.log(`Client disconnected for incident ${incidentId}`);
        return;
      }
      console.error('SSE stream error:', error);
      sendSSE(res, 'error', { message: 'Stream failed' });
    } finally {
      clearInterval(heartbeat);
      if (!res.writableEnded) res.end();
    }
  }

  return {
    getIncident,
    createNewIncident,
    getIncidentStream,
  };
}
