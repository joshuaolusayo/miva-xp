/**
 * Outbound notification provider contract (spec section 88: "Email/SMS/Push
 * can be added later"). Each provider owns a single channel; the registry
 * (resolveNotificationProviders) picks the implementation from env config so
 * swapping `mock` for `smtp` (or a future Twilio/resend) never touches the
 * NotificationsService.
 */
export interface OutboundMessage {
  to: string;
  subject?: string;
  body: string;
}

export interface NotificationProvider {
  /** 'EMAIL' | 'SMS' — which channel this provider serves. */
  readonly channel: 'EMAIL' | 'SMS';
  /** Stable provider name recorded on the Notification row (e.g. 'smtp'). */
  readonly name: string;
  /** Send the message. Throws on failure — the caller marks the row FAILED. */
  send(message: OutboundMessage): Promise<void>;
}
