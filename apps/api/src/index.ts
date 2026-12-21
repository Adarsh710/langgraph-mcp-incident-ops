import { AlertPayload } from '@incident-ops/shared-schemas';
import { initAgentRuntime } from './agent/runtime.js';
import { pool } from './db/index.js';
import { createApp } from './server/app.js';

const runtime = await initAgentRuntime();
const alertStore = new Map<string, AlertPayload>();

const app = createApp({ runtime, alertStore });

const PORT = process.env.PORT || 3000;

const server = app.listen(PORT, () => {
  console.log(`Server is running at ${PORT}`);
});

let isShuttingDown = false;

async function shutdown(signal: string) {
  if (isShuttingDown) return;
  isShuttingDown = true;

  console.log(`\nReceived ${signal}. Starting graceful shutdown...`);

  // Force-exit fallback if active connections hang beyond 10 seconds
  const forceExitTimer = setTimeout(() => {
    console.error('Could not close connections in time, forcefully shutting down');
    process.exit(1);
  }, 10_000);
  forceExitTimer.unref();

  try {
    // Stop accepting new HTTP connections and wait for in-flight requests to finish
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    console.log('HTTP server closed.');

    await runtime?.close();

    // Drain and close all idle/active database connections
    await pool.end();
    console.log('Database pool closed.');

    process.exit(0);
  } catch (err) {
    console.error('Error during graceful shutdown:', err);
    process.exit(1);
  }
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
