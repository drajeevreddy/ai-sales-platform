"use client";

import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";

/** Confirmation dialog for destructive or consequential actions. */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Confirm",
  destructive = false,
  onConfirm,
  loading = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  loading?: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={loading}
          >
            Cancel
          </Button>
          <Button
            variant={destructive ? "destructive" : "default"}
            onClick={onConfirm}
            disabled={loading}
          >
            {loading ? "Working…" : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Approve / reject dialog with a required comment, for the approvals inbox. */
export function DecideDialog({
  open,
  onOpenChange,
  decision,
  onDecide,
  loading = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  decision: "APPROVED" | "REJECTED";
  onDecide: (comment: string) => void;
  loading?: boolean;
}) {
  const [comment, setComment] = React.useState("");
  React.useEffect(() => {
    if (!open) setComment("");
  }, [open]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            {decision === "APPROVED" ? "Approve action" : "Reject action"}
          </DialogTitle>
          <DialogDescription>
            Your decision is recorded with your identity, a timestamp, and the
            comment below.
          </DialogDescription>
        </DialogHeader>
        <Field
          label={decision === "APPROVED" ? "Approval comment" : "Rejection reason"}
          htmlFor="decision-comment"
          hint={
            decision === "APPROVED"
              ? "Optional, but recommended for the audit trail."
              : undefined
          }
        >
          <Textarea
            id="decision-comment"
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            rows={3}
            placeholder="Add context for the audit log…"
          />
        </Field>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={loading}
          >
            Cancel
          </Button>
          <Button
            variant={decision === "APPROVED" ? "default" : "destructive"}
            onClick={() => onDecide(comment)}
            disabled={loading}
          >
            {loading ? "Saving…" : decision === "APPROVED" ? "Approve" : "Reject"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
