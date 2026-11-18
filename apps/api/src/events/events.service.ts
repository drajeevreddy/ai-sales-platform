import { Injectable, Logger, OnModuleDestroy } from "@nestjs/common";
import { Observable, Subject } from "rxjs";

export interface LiveEvent {
  /** Owning tenant — subscribers only ever receive their own org's events. */
  orgId: string;
  type: string;
  payload: Record<string, unknown>;
  at: string;
}

/**
 * In-process publish/subscribe bus for real-time UI updates (Server-Sent
 * Events). Deliberately single-node: when the API is scaled horizontally this
 * must be replaced with Postgres LISTEN/NOTIFY or Redis pub/sub (documented in
 * docs/architecture.md). Nothing durable depends on it — events only prompt the
 * client to re-fetch authoritative REST data.
 */
@Injectable()
export class EventsService implements OnModuleDestroy {
  private readonly logger = new Logger(EventsService.name);
  private readonly bus = new Subject<LiveEvent>();
  private listeners = 0;

  publish(orgId: string, type: string, payload: Record<string, unknown> = {}): void {
    if (this.listeners === 0) return; // no subscribers: skip all work
    this.bus.next({ orgId, type, payload, at: new Date().toISOString() });
  }

  streamFor(orgId: string): Observable<LiveEvent> {
    return new Observable<LiveEvent>((subscriber) => {
      this.listeners += 1;
      const sub = this.bus.subscribe((event) => {
        if (event.orgId === orgId) subscriber.next(event);
      });
      return () => {
        this.listeners = Math.max(0, this.listeners - 1);
        sub.unsubscribe();
      };
    });
  }

  /** Diagnostics for the metrics endpoint / tests. */
  get subscriberCount(): number {
    return this.listeners;
  }

  onModuleDestroy(): void {
    this.bus.complete();
    this.logger.log("Event bus closed");
  }
}
