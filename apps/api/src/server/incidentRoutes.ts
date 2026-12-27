import { Router } from 'express';
import IncidentController from './incidentController.js';
import { AppDependencies } from '../interfaces/common.js';

export function IncidentRouter(deps: AppDependencies) {
  const router = Router();
  const incidentController = IncidentController(deps);

  console.log('Initialized routes');

  router.get('/:id', incidentController.getIncident);
  router.get('/:id/stream', incidentController.getIncidentStream);
  router.post('/:id/decision', incidentController.submitDecision);
  router.post('/', incidentController.createNewIncident);

  return router;
}
