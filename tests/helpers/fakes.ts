import type { Clock } from '../../src/shared/clock.js';
import type { EmailMessage, EmailService } from '../../src/modules/notifications/email.service.js';

/** A clock that only moves when the test says so. */
export function fakeClock(start = '2026-01-01T00:00:00.000Z') {
  let current = new Date(start);
  const clock: Clock = { now: () => new Date(current) };
  return {
    clock,
    advance(ms: number): void {
      current = new Date(current.getTime() + ms);
    },
    iso: (): string => current.toISOString(),
  };
}

/**
 * Records every send. `behavior` decides per message: return nothing to succeed,
 * an Error to fail, or 'hang' to never settle (for timeout tests).
 */
export class FakeEmailService implements EmailService {
  readonly sent: EmailMessage[] = [];
  calls = 0;

  constructor(
    private behavior: (msg: EmailMessage) => Error | 'hang' | undefined = () => undefined,
  ) {}

  setBehavior(behavior: (msg: EmailMessage) => Error | 'hang' | undefined): void {
    this.behavior = behavior;
  }

  send(message: EmailMessage): Promise<void> {
    this.calls += 1;
    const outcome = this.behavior(message);
    if (outcome === 'hang') return new Promise<void>(() => undefined);
    if (outcome instanceof Error) return Promise.reject(outcome);
    this.sent.push(message);
    return Promise.resolve();
  }
}
