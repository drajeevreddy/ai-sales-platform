"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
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

const loginSchema = z.object({
  email: z.string().min(1, "Email is required").email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

type LoginForm = z.infer<typeof loginSchema>;

interface LoginResponse {
  user?: unknown;
  accessToken?: string;
  mfaRequired?: boolean;
  challengeToken?: string;
}

function LoginForm() {
  const router = useRouter();
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [challenge, setChallenge] = React.useState<string | null>(null);
  const [code, setCode] = React.useState("");
  const [verifying, setVerifying] = React.useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    setValue,
  } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  async function signIn(values: LoginForm): Promise<void> {
    setServerError(null);
    try {
      const result = await api.post<LoginResponse>("/auth/login", values);
      if (result.mfaRequired && result.challengeToken) {
        setChallenge(result.challengeToken);
        setCode("");
        return;
      }
      toast.success("Signed in");
      router.replace("/dashboard");
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.statusCode === 401
            ? "Invalid email or password."
            : error.message
          : "Could not sign in. Please try again.";
      setServerError(message);
    }
  }

  async function verifyMfa(): Promise<void> {
    if (!challenge) return;
    setServerError(null);
    setVerifying(true);
    try {
      await api.post("/auth/mfa/login", { challengeToken: challenge, code: code.trim() });
      toast.success("Signed in");
      router.replace("/dashboard");
    } catch (error) {
      setServerError(
        error instanceof ApiError ? error.message : "Could not verify the code. Try again.",
      );
    } finally {
      setVerifying(false);
    }
  }

  async function onSubmit(values: LoginForm): Promise<void> {
    await signIn(values);
  }

  async function demoLogin(): Promise<void> {
    const values = { email: "demo@aisales.test", password: "Demo!Passphrase42" };
    setValue("email", values.email);
    setValue("password", values.password);
    await signIn(values);
  }

  if (challenge) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Two-factor verification</CardTitle>
          <CardDescription>
            Enter the 6-digit code from your authenticator app, or a recovery code.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {serverError ? (
            <p
              role="alert"
              className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {serverError}
            </p>
          ) : null}
          <Field label="Authentication code" htmlFor="mfa-code">
            <Input
              id="mfa-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              autoComplete="one-time-code"
              inputMode="numeric"
              placeholder="123456"
              autoFocus
            />
          </Field>
        </CardContent>
        <CardFooter className="mt-4 flex-col gap-3">
          <Button
            type="button"
            className="w-full"
            disabled={verifying || code.trim().length < 6}
            onClick={() => void verifyMfa()}
          >
            {verifying ? (
              <>
                <Loader2 className="animate-spin" aria-hidden="true" /> Verifying…
              </>
            ) : (
              "Verify and sign in"
            )}
          </Button>
          <button
            type="button"
            className="text-sm text-muted-foreground hover:text-foreground"
            onClick={() => {
              setChallenge(null);
              setCode("");
              setServerError(null);
            }}
          >
            Back to sign in
          </button>
        </CardFooter>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Sign in</CardTitle>
        <CardDescription>Use your account email and password.</CardDescription>
      </CardHeader>
      <form onSubmit={handleSubmit(onSubmit)} noValidate>
        <CardContent className="space-y-4">
          {serverError ? (
            <p
              role="alert"
              className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {serverError}
            </p>
          ) : null}
          <button
            type="button"
            onClick={demoLogin}
            disabled={isSubmitting}
            title="Signs in to the pre-seeded demo organisation. Its data is clearly labelled as DEMO DATA."
            className="flex w-full items-center justify-center gap-2 rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-sm font-medium text-primary transition-colors hover:bg-primary/10 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            Use the demo account
            <span className="text-xs text-muted-foreground">(pre-seeded demo data)</span>
          </button>
          <div className="flex items-center gap-3" role="separator" aria-label="or">
            <span className="h-px flex-1 bg-border" />
            <span className="text-xs text-muted-foreground">or sign in with your account</span>
            <span className="h-px flex-1 bg-border" />
          </div>
          <Field label="Email" htmlFor="login-email" error={errors.email?.message}>
            <Input
              id="login-email"
              type="email"
              autoComplete="email"
              placeholder="you@company.com"
              aria-invalid={errors.email ? true : undefined}
              {...register("email")}
            />
          </Field>
          <Field
            label="Password"
            htmlFor="login-password"
            error={errors.password?.message}
          >
            <Input
              id="login-password"
              type="password"
              autoComplete="current-password"
              aria-invalid={errors.password ? true : undefined}
              {...register("password")}
            />
          </Field>
        </CardContent>
        <CardFooter className="mt-4 flex-col gap-3">
          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting ? (
              <>
                <Loader2 className="animate-spin" aria-hidden="true" /> Signing in…
              </>
            ) : (
              "Sign in"
            )}
          </Button>
          <p className="text-sm text-muted-foreground">
            No account?{" "}
            <Link href="/register" className="font-medium text-primary hover:underline">
              Create one
            </Link>
          </p>
          <p className="text-sm">
            <Link
              href="/forgot-password"
              className="text-muted-foreground hover:text-foreground hover:underline"
            >
              Forgot your password?
            </Link>
          </p>
        </CardFooter>
      </form>
    </Card>
  );
}

export default function LoginPage() {
  return (
    <React.Suspense fallback={<Card className="h-72" aria-busy="true" />}>
      <LoginNotice />
      <LoginForm />
    </React.Suspense>
  );
}

function LoginNotice() {
  const [reason, setReason] = React.useState<string | null>(null);
  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const value = params.get("reason");
    setReason(value);
  }, []);
  if (reason !== "unauthenticated") return null;
  return (
    <p
      role="status"
      className="mb-4 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200"
    >
      Your session has expired or you are signed out. Please sign in again.
    </p>
  );
}
