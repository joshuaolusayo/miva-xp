import { Logger } from '@nestjs/common';
import { NotificationProvider, OutboundMessage } from './notification-provider.interface';

/**
 * Log-only SMS provider — the default. SMS dispatch to a centre's contact
 * phone is wired end-to-end (see NotificationsService) but, like
 * MockEmailProvider, records rather than really sends until a real provider
 * (Twilio/Termii/etc.) is registered in resolveNotificationProviders.
 */
export class MockSmsProvider implements NotificationProvider {
  readonly channel = 'SMS' as const;
  readonly name = 'mock-sms';

  private readonly logger = new Logger('NotificationProvider[sms]');

  async send(message: OutboundMessage): Promise<void> {
    this.logger.log(`[mock-sms] to=${message.to}`);
    this.logger.log(message.body);
  }
}
