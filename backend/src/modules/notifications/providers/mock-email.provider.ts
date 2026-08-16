import { Logger } from '@nestjs/common';
import { NotificationProvider, OutboundMessage } from './notification-provider.interface';

/**
 * Log-only email provider — the default. Proves the plumbing works end-to-end
 * (recipient resolution, dispatch, status recording) without a real SMTP
 * server, and backs `POST /notifications/test` out of the box. Set
 * EMAIL_PROVIDER=smtp to switch to real delivery.
 */
export class MockEmailProvider implements NotificationProvider {
  readonly channel = 'EMAIL' as const;
  readonly name = 'mock-email';

  private readonly logger = new Logger('NotificationProvider[email]');

  async send(message: OutboundMessage): Promise<void> {
    this.logger.log(`[mock-email] to=${message.to} subject=${message.subject ?? '(none)'}`);
    this.logger.log(message.body);
  }
}
