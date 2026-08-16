import { Logger } from '@nestjs/common';
import { NotificationProvider } from './notification-provider.interface';
import { MockEmailProvider } from './mock-email.provider';
import { MockSmsProvider } from './mock-sms.provider';
import { SmtpEmailProvider } from './smtp-email.provider';

export interface NotificationProviders {
  /** Real outbound email provider, or null to stay in-app (mock) only. */
  email: NotificationProvider | null;
  /** Real outbound SMS provider, or null to stay in-app (mock) only. */
  sms: NotificationProvider | null;
}

const logger = new Logger('NotificationProviders');

/**
 * Resolves providers from env config (backend/.env.example documents the
 * options). `mock` (the default) is deliberately not wired into automated
 * dispatch — the spec ships in-app only — but always exists as a fallback for
 * `POST /notifications/test`. Configure a real provider and CRITICAL alerts
 * start going out by email/SMS with no code change.
 */
export function resolveNotificationProviders(): NotificationProviders {
  const emailMode = (process.env.EMAIL_PROVIDER ?? 'mock').toLowerCase();
  let email: NotificationProvider | null = null;
  switch (emailMode) {
    case 'mock':
      break;
    case 'smtp':
      try {
        email = new SmtpEmailProvider();
      } catch (err) {
        logger.error(`SMTP provider failed to initialise — falling back to in-app only: ${err instanceof Error ? err.message : err}`);
      }
      break;
    default:
      logger.warn(`Unknown EMAIL_PROVIDER '${emailMode}' — falling back to in-app only (mock).`);
  }

  const smsMode = (process.env.SMS_PROVIDER ?? 'mock').toLowerCase();
  let sms: NotificationProvider | null = null;
  switch (smsMode) {
    case 'mock':
      break;
    case 'twilio':
      logger.warn('SMS_PROVIDER=twilio is not implemented yet — falling back to in-app only (mock).');
      break;
    default:
      logger.warn(`Unknown SMS_PROVIDER '${smsMode}' — falling back to in-app only (mock).`);
  }

  return { email, sms };
}

/** Mock instances — used by the self-test endpoint when no real provider is configured. */
export function mockProviders(): { email: NotificationProvider; sms: NotificationProvider } {
  return { email: new MockEmailProvider(), sms: new MockSmsProvider() };
}
