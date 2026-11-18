import { Test } from "@nestjs/testing";
import { EventsService } from "./events.service";

describe("EventsService", () => {
  let service: EventsService;

  beforeEach(() => {
    service = new EventsService();
  });

  afterEach(() => {
    service.onModuleDestroy();
  });

  it("delivers events only to subscribers of the same organisation", (done) => {
    const received: string[] = [];
    const subA = service.streamFor("org-a").subscribe((e) => received.push(`${e.orgId}:${e.type}`));

    service.publish("org-b", "notification.created", { id: "1" });
    service.publish("org-a", "notification.created", { id: "2" });

    setTimeout(() => {
      expect(received).toEqual(["org-a:notification.created"]);
      subA.unsubscribe();
      done();
    }, 10);
  });

  it("skips work when nothing is subscribed", () => {
    expect(service.subscriberCount).toBe(0);
    service.publish("org-a", "noop");
    expect(service.subscriberCount).toBe(0);
  });

  it("tracks subscriber lifecycle", () => {
    const sub = service.streamFor("org-a").subscribe(() => undefined);
    expect(service.subscriberCount).toBe(1);
    sub.unsubscribe();
    expect(service.subscriberCount).toBe(0);
  });

  it("stamps every event with a timestamp", (done) => {
    const sub = service.streamFor("org-a").subscribe((event) => {
      expect(Number.isNaN(Date.parse(event.at))).toBe(false);
      sub.unsubscribe();
      done();
    });
    service.publish("org-a", "workflow.updated", {});
  });
});
