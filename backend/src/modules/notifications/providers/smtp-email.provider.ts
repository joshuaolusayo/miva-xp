import { Logger } from '@nestjs/common';
import nodemailer from 'nodemailer';
import { NotificationProvider, OutboundMessage } from './notification-provider.interface';

const logger = new Logger('NotificationProvider[email]');

/**
 * Real SMTP email provider (set EMAIL_PROVIDER=smtp). SMTP_HOST is required;
 * auth + TLS are optional (many providers accept STARTTLS with a user/pass on
 * port 587, or implicit TLS on 465). The transporter is built lazily on first
 * construction — a config error here fails the boot path loudly rather than
 * silently dropping emails.
 */
export class SmtpEmailProvider implements NotificationProvider {
  readonly channel = 'EMAIL' as const;
  readonly name = 'smtp';

  private readonly transporter: nodemailer.Transporter;

  constructor() {
    const host = process.env.SMTP_HOST;
    if (!host) {
      throw new Error('SMTP_HOST is required when EMAIL_PROVIDER=smtp.');
    }
    const port = Number(process.env.SMTP_PORT ?? 587);
    this.transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS ?? '' } : undefined,
    });
  }

  async send(message: OutboundMessage): Promise<void> {
    await this.transporter.sendMail({
      from: process.env.SMTP_FROM ?? 'MIVA CBT <no-reply@example.com>',
      to: message.to,
      subject: message.subject ?? 'MIVA CBT notification',
      text: message.body,
    });
    logger.log(`sent email to ${message.to} via smtp`);
  }
}
