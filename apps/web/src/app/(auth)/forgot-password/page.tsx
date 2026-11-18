"use client";

import * as React from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ApiError, api } from "@/lib/api";

interface ResetRequestResponse {
  accepted: boolean;
  sandboxToken?: string;
  expiresInMinutes?: number;
}

export default function ForgotPasswordPage() {
  const [email, setEmail] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [sent, setSent] = React.useState<ResetRequestResponse | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  async function submit(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      setSent(await api.post<ResetRequestResponse>("/auth/password-reset/request", { email }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not send the reset request.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Reset your password</CardTitle>
        <CardDescription>
          Enter the email for your account and we will start a password reset.
        </CardDescription>
      </CardHeader>
      {sent ? (
        <CardContent className="space-y-4">
          <p role="status" className="text-sm">
            If an account exists for <strong>{email}</strong>, a reset link has been created.
            It expires in {sent.expiresInMinutes ?? 30} minutes.
          </p>
          {sent.sandboxToken ? (
            <div className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
              <p className="font-medium">Sandbox mode — email delivery is not configured</p>
              <p>
                No email provider is connected, so the reset link is shown here instead. In
                production this link is emailed and never returned by the API.
              </p>
              <Link
                className="font-medium underline"
                href={`/reset-password?token=${encodeURIComponent(sent.sandboxToken)}`}
              >
                Continue to set a new password
              </Link>
            </div>
          ) : null}
        </CardContent>
      ) : (
        <form onSubmit={(e) => void submit(e)} noValidate>
          <CardContent className="space-y-4">
            {error ? (
              <p
                role="alert"
                className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
              >
                {error}
              </p>
            ) : null}
            <Field label="Email" htmlFor="reset-email">
              <Input
                id="reset-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
              />
            </Field>
          </CardContent>
          <CardFooter className="mt-4">
            <Button type="submit" className="w-full" disabled={submitting || !email}>
              {submitting ? (
                <>
                  <Loader2 className="animate-spin" aria-hidden="true" /> Sending…
                </>
              ) : (
                "Send reset link"
              )}
            </Button>
          </CardFooter>
        </form>
      )}
      <CardFooter className="justify-center pt-0">
        <Link href="/login" className="text-sm text-muted-foreground hover:text-foreground hover:underline">
          Back to sign in
        </Link>
      </CardFooter>
    </Card>
  );
}
