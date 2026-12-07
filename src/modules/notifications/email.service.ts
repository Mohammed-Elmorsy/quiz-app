import type { Logger } from '../../shared/logger.js';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  /** Lets a real provider drop duplicates if a send is repeated after a crash. */
  idempotencyKey: string;
}

export interface EmailService {
  send(message: EmailMessage): Promise<void>;
}

export interface MockEmailServiceOptions {
  logger: Logger;
  /** 0–1 probability that a send fails, to demonstrate retries. */
  failureRate?: number;
  random?: () => number;
}

/** Does not send anything: logs the email, and fails at random when configured to. */
export class MockEmailService implements EmailService {
  private readonly logger: Logger;
  private readonly failureRate: number;
  private readonly random: () => number;

  constructor({ logger, failureRate = 0, random = Math.random }: MockEmailServiceOptions) {
    this.logger = logger;
    this.failureRate = failureRate;
    this.random = random;
  }

  send(message: EmailMessage): Promise<void> {
    if (this.random() < this.failureRate) {
      return Promise.reject(new Error('Mock email service: simulated delivery failure'));
    }
    this.logger.info('[mock email] sent', {
      to: message.to,
      subject: message.subject,
      idempotencyKey: message.idempotencyKey,
      text: message.text,
    });
    return Promise.resolve();
  }
}
