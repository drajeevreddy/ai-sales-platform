"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Plus } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ApiError, api } from "@/lib/api";
import type { AvailabilitySlot, LeadCard, MeetingDto, Paginated } from "@/lib/types";
import { formatDateOnly, formatTime, titleCase } from "@/lib/utils";

function startOfWeek(date: Date): Date {
  const copy = new Date(date);
  const day = (copy.getDay() + 6) % 7; // Monday
  copy.setDate(copy.getDate() - day);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function addDays(date: Date, days: number): Date {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}

export default function CalendarPage() {
  const queryClient = useQueryClient();
  const [weekStart, setWeekStart] = React.useState(() => startOfWeek(new Date()));
  const [weekOffset, setWeekOffset] = React.useState(0);
  const [createOpen, setCreateOpen] = React.useState(false);

  React.useEffect(() => {
    const base = startOfWeek(new Date());
    base.setDate(base.getDate() + weekOffset * 7);
    setWeekStart(base);
  }, [weekOffset]);

  const from = weekStart.toISOString();
  const to = addDays(weekStart, 7).toISOString();

  const availability = useQuery<{ slots: AvailabilitySlot[] }>({
    queryKey: ["availability", from],
    queryFn: () => api.get<{ slots: AvailabilitySlot[] }>("/calendar/availability", { from, to }),
  });

  const meetings = useQuery<Paginated<MeetingDto>>({
    queryKey: ["meetings", from],
    queryFn: () => api.get<Paginated<MeetingDto>>("/meetings", { from, to }),
  });

  const leads = useQuery<Paginated<LeadCard>>({
    queryKey: ["leads", "for-meeting-picker"],
    queryFn: () => api.get<Paginated<LeadCard>>("/leads", { page: 1, pageSize: 100, sort: "created_desc" }),
  });

  const days = React.useMemo(
    () => Array.from({ length: 7 }).map((_, index) => addDays(weekStart, index)),
    [weekStart],
  );

  function slotsForDay(day: Date): AvailabilitySlot[] {
    const dayStart = new Date(day);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(dayStart);
    dayEnd.setDate(dayEnd.getDate() + 1);
    return (availability.data?.slots ?? []).filter((slot) => {
      const start = new Date(slot.startAt);
      return start >= dayStart && start < dayEnd;
    });
  }

  function meetingsForDay(day: Date): MeetingDto[] {
    const dayStart = new Date(day);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(dayStart);
    dayEnd.setDate(dayEnd.getDate() + 1);
    return (meetings.data?.items ?? []).filter((meeting) => {
      const start = new Date(meeting.startAt);
      return start >= dayStart && start < dayEnd;
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Calendar"
        description="Booked meetings and available slots. Availability comes from your connected calendar provider."
        actions={
          <>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setWeekOffset(weekOffset - 1)}>
                Previous week
              </Button>
              <Button variant="outline" size="sm" onClick={() => setWeekOffset(0)}>
                This week
              </Button>
              <Button variant="outline" size="sm" onClick={() => setWeekOffset(weekOffset + 1)}>
                Next week
              </Button>
            </div>
            <Button onClick={() => setCreateOpen(true)}>
              <Plus aria-hidden="true" /> Book meeting
            </Button>
          </>
        }
      />

      {availability.isError ? (
        <ErrorState
          error={availability.error}
          retry={() => {
            void availability.refetch();
          }}
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
          {days.map((day) => {
            const slots = slotsForDay(day);
            const booked = meetingsForDay(day);
            return (
              <Card key={day.toISOString()} className="min-h-40">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">
                    {day.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-1.5 text-xs">
                  {availability.isPending ? (
                    <Skeleton className="h-5 w-full" />
                  ) : booked.length > 0 || slots.length > 0 ? (
                    <>
                      {booked.map((meeting) => (
                        <div
                          key={meeting.id}
                          className="rounded bg-primary/10 px-2 py-1 font-medium text-primary"
                        >
                          {formatTime(meeting.startAt)} {meeting.title}
                        </div>
                      ))}
                      {slots.slice(0, 4).map((slot) => (
                        <div
                          key={`${slot.startAt}-${slot.endAt}`}
                          className="rounded border px-2 py-1 text-muted-foreground"
                        >
                          Free {formatTime(slot.startAt)}–{formatTime(slot.endAt)}
                        </div>
                      ))}
                      {slots.length > 4 ? (
                        <p className="text-muted-foreground">
                          +{slots.length - 4} more slots
                        </p>
                      ) : null}
                    </>
                  ) : (
                    <p className="text-muted-foreground">No availability</p>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <CalendarDays className="size-4" aria-hidden="true" /> Upcoming meetings
          </CardTitle>
        </CardHeader>
        <CardContent>
          {meetings.isPending ? (
            <Skeleton className="h-16 w-full" />
          ) : meetings.isError ? (
            <p className="text-sm text-destructive">Could not load meetings.</p>
          ) : (meetings.data?.items ?? []).length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">
              No meetings in this week.
            </p>
          ) : (
            <ul className="space-y-2">
              {(meetings.data?.items ?? []).map((meeting) => (
                <li
                  key={meeting.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm"
                >
                  <div>
                    <p className="font-medium">{meeting.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatDateOnly(meeting.startAt)} · {formatTime(meeting.startAt)}–
                      {formatTime(meeting.endAt)}
                      {meeting.status ? ` · ${titleCase(meeting.status)}` : ""}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <BookMeetingDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        defaultStart={addDays(weekStart, 1).toISOString()}
        leads={leads.data?.items ?? []}
        onSuccess={() => {
          void queryClient.invalidateQueries({ queryKey: ["meetings"] });
        }}
      />
    </div>
  );
}

function BookMeetingDialog({
  open,
  onOpenChange,
  defaultStart,
  leads,
  onSuccess,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultStart: string;
  leads: LeadCard[];
  onSuccess: () => void;
}) {
  const [title, setTitle] = React.useState("");
  const [leadId, setLeadId] = React.useState("");
  const [startAt, setStartAt] = React.useState("");
  const [endAt, setEndAt] = React.useState("");

  React.useEffect(() => {
    if (open) {
      const start = new Date(defaultStart);
      start.setDate(start.getDate() + 1);
      start.setHours(10, 0, 0, 0);
      const end = new Date(start);
      end.setMinutes(end.getMinutes() + 30);
      // Local datetime input values
      const pad = (n: number): string => String(n).padStart(2, "0");
      const fmt = (d: Date): string =>
        `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
      setStartAt(fmt(start));
      setEndAt(fmt(end));
      setTitle("");
      setLeadId("");
    }
  }, [open, defaultStart]);

  const create = useMutation({
    mutationFn: () =>
      api.post<{ meeting: MeetingDto }>(
        "/meetings",
        {
          title: title.trim(),
          startAt: new Date(startAt).toISOString(),
          endAt: new Date(endAt).toISOString(),
          leadId: leadId || undefined,
        },
      ),
    onSuccess: (result) => {
      toast.success("Meeting booked", {
        description: result.meeting
          ? `“${result.meeting.title}” created in the connected provider.`
          : undefined,
      });
      onOpenChange(false);
      onSuccess();
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Booking failed");
    },
  });

  const invalid =
    title.trim().length === 0 ||
    startAt.length === 0 ||
    endAt.length === 0 ||
    new Date(startAt).getTime() >= new Date(endAt).getTime();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Book a meeting</DialogTitle>
          <DialogDescription>
            The event is created in the connected calendar provider (sandbox by
            default).
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <Field label="Title" htmlFor="meeting-title">
            <Input
              id="meeting-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Discovery call — Acme Ltd"
            />
          </Field>
          <Field label="Lead (optional)" htmlFor="meeting-lead">
            <Select
              id="meeting-lead"
              value={leadId}
              onChange={(event) => setLeadId(event.target.value)}
            >
              <option value="">No lead</option>
              {leads.map((lead) => (
                <option key={lead.id} value={lead.id}>
                  {lead.companyName}
                </option>
              ))}
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Starts" htmlFor="meeting-start">
              <Input
                id="meeting-start"
                type="datetime-local"
                value={startAt}
                onChange={(event) => setStartAt(event.target.value)}
              />
            </Field>
            <Field label="Ends" htmlFor="meeting-end">
              <Input
                id="meeting-end"
                type="datetime-local"
                value={endAt}
                onChange={(event) => setEndAt(event.target.value)}
              />
            </Field>
          </div>
          {startAt.length > 0 && endAt.length > 0 && invalid ? (
            <p role="alert" className="text-xs text-destructive">
              The end time must be after the start time.
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={create.isPending}>
            Cancel
          </Button>
          <Button
            onClick={() => create.mutate()}
            disabled={create.isPending || invalid}
            title={invalid ? "Fill title and a valid time range" : undefined}
          >
            {create.isPending ? "Booking…" : "Book meeting"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
