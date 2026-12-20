import { AlertPayload, Incident, IncidentSchema } from '@incident-ops/shared-schemas';
import { incidents } from './incidents-table.js';
import { db } from './index.js';
import { eq } from 'drizzle-orm';

export async function createIncident(alert: AlertPayload): Promise<Incident> {
  const [incident] = await db
    .insert(incidents)
    .values([
      {
        title: alert.title,
        serviceName: alert.serviceName,
        severity: alert.severity,
        status: 'TRIGGERED',
      },
    ])
    .returning();

  const parsedIncident = IncidentSchema.parse(incident);

  return parsedIncident;
}

export async function getIncidentById(id: string): Promise<Incident | null> {
  const [incident] = await db.select().from(incidents).where(eq(incidents.id, id));
  if (!incident) return null;
  const parsedIncident = IncidentSchema.parse(incident);

  return parsedIncident;
}
