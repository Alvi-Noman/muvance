import { createApp } from './app';
import { env } from './config/env';
import { closeDb, connectDb } from './db/client';
import { seedDevOwner } from './db/seed-dev';
import { logger } from './lib/logger';
import { accounts } from './modules/auth/account';
import { mailService } from './modules/mail/mail.service';
import { chatAlerts } from './modules/chat/alerts';
import { chatCalls } from './modules/chat/calls';
import { hub } from './modules/chat/hub';
import { callRecordingsService } from './modules/meet/call-recordings.service';
import { monitoringService } from './modules/monitoring/monitoring.service';
import { followUpsService } from '@/modules/followups/followups.service';
import { todoService } from './modules/todo/todo.service';
import { academyService } from './modules/academy/academy.service';
import { recordingsService } from './modules/recordings/recordings.service';

async function main() {
  await connectDb();
  if (env.MONGODB_URI === 'memory') await seedDevOwner();
  // Admin users and mailboxes become Muvance accounts (once; safe on every start).
  await accounts
    .migrate()
    .catch((error: unknown) => logger.error({ err: error }, 'Could not set up Muvance accounts'));
  await mailService
    .sync()
    .catch((error: unknown) => logger.warn({ err: error }, 'Could not write mail server accounts'));
  const server = createApp().listen(env.PORT, () => {
    logger.info(`API listening on http://localhost:${env.PORT}`);
  });

  // Hourly housekeeping for session recordings (storage cap, abandoned visits).
  const cleanUp = () =>
    void recordingsService
      .cleanUp()
      .catch((error: unknown) => logger.warn({ err: error }, 'Recording clean-up failed'));
  setTimeout(cleanUp, 60_000).unref();
  setInterval(cleanUp, 60 * 60_000).unref();

  // Daily: delete call recordings past their retention period.
  const cleanUpCalls = () =>
    void callRecordingsService
      .cleanUp()
      .catch((error: unknown) => logger.warn({ err: error }, 'Call recording clean-up failed'));
  setTimeout(cleanUpCalls, 2 * 60_000).unref();
  setInterval(cleanUpCalls, 24 * 60 * 60_000).unref();

  // Every minute: stop recordings of calls that have gone quiet.
  setInterval(
    () =>
      void callRecordingsService
        .stopIdle()
        .catch((error: unknown) => logger.warn({ err: error }, 'Idle recording check failed')),
    60_000,
  ).unref();

  // Every 5 minutes: work activity alerts, and the daily report after work hours.
  setInterval(() => void monitoringService.run(), 5 * 60_000).unref();

  // Every minute: email clients about chat messages they haven't read.
  setInterval(
    () =>
      void chatAlerts
        .run()
        .catch((error: unknown) => logger.warn({ err: error }, 'Chat email alerts failed')),
    60_000,
  ).unref();
  // Every minute: phone reminders for follow-ups that just came due.
  setInterval(() => void followUpsService.sendDueReminders(), 60_000).unref();
  // Every 20 seconds: alerts for to-do tasks whose time came (for apps that are closed).
  setInterval(() => void todoService.sendDueReminders(), 20_000).unref();
  // Daily: forget deleted to-do boards and tasks after 30 days.
  setInterval(
    () =>
      void todoService
        .purgeDeleted()
        .catch((error: unknown) => logger.warn({ err: error }, 'To-do clean-up failed')),
    24 * 60 * 60_000,
  ).unref();
  // Every 10 seconds: end chat calls nobody answered, or everyone has left.
  setInterval(
    () =>
      void chatCalls
        .sweep()
        .catch((error: unknown) => logger.warn({ err: error }, 'Chat call check failed')),
    10_000,
  ).unref();
  // Hourly: delete chat files that were attached but never sent.
  setInterval(
    () =>
      void chatAlerts
        .cleanUpFiles()
        .catch((error: unknown) => logger.warn({ err: error }, 'Chat file clean-up failed')),
    60 * 60_000,
  ).unref();
  // Hourly: delete Academy uploads that no course uses.
  setInterval(
    () =>
      void academyService
        .cleanUpFiles()
        .catch((error: unknown) => logger.warn({ err: error }, 'Academy file clean-up failed')),
    60 * 60_000,
  ).unref();

  const shutdown = (signal: string) => {
    logger.info(`${signal} received, shutting down`);
    // Open chat connections would otherwise keep the server from closing.
    hub.closeAll();
    server.close(() => {
      void closeDb().finally(() => process.exit(0));
    });
    // Don't hang forever on open connections.
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((error) => {
  logger.fatal(error, 'API failed to start');
  process.exit(1);
});
