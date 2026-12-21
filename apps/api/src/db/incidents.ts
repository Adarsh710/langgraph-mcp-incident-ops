import {
  AlertPayload,
  Incident,
  IncidentSchema,
  AlertPayloadSchema,
} from '@incident-ops/shared-schemas';
import { alerts, incidents } from './incidents-table.js';
import { db } from './index.js';
import { eq } from 'drizzle-orm';

export async function createIncident(alert: AlertPayload): Promise<Incident> {
  const incident = await db.transaction(async (tx) => {
    const [incident] = await tx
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

    if (!incident) throw new Error('Failed to create incident');

    await tx.insert(alerts).values([
      {
        ...alert,
        incidentId: incident.id,
      },
    ]);

    return incident;
  });

  const parsedIncident = IncidentSchema.parse(incident);

  return parsedIncident;
}

export async function getIncidentById(id: string): Promise<Incident | null> {
  const [incident] = await db.select().from(incidents).where(eq(incidents.id, id));
  if (!incident) return null;
  const parsedIncident = IncidentSchema.parse(incident);

  return parsedIncident;
}

export async function getAlertByIncidentId(incidentId: string): Promise<AlertPayload | null> {
  const [alert] = await db.select().from(alerts).where(eq(alerts.incidentId, incidentId));
  if (!alert) return null;
  return AlertPayloadSchema.parse({
    serviceName: alert.serviceName,
    title: alert.title,
    severity: alert.severity,
    description: alert.description,
    ...(alert.metricDetails ? { metricDetails: alert.metricDetails } : {}),
    ...(alert.timestamp ? { timestamp: alert.timestamp } : {}),
  });
}
