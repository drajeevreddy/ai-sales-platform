"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Loader2 } from "lucide-react";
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

const registerSchema = z
  .object({
    name: z.string().min(1, "Name is required").max(120, "Name is too long"),
    email: z.string().min(1, "Email is required").email("Enter a valid email address"),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .max(128, "Password is too long"),
    confirmPassword: z.string().min(1, "Please confirm your password"),
    organisationName: z
      .string()
      .max(120, "Name is too long")
      .optional()
      .or(z.literal("")),
  })
  .refine((values) => values.password === values.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match",
  });

type RegisterForm = z.infer<typeof registerSchema>;

export default function RegisterPage() {
  const router = useRouter();
  const [serverError, setServerError] = React.useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterForm>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      name: "",
      email: "",
      password: "",
      confirmPassword: "",
      organisationName: "",
    },
  });

  async function onSubmit(values: RegisterForm): Promise<void> {
    setServerError(null);
    try {
      await api.post("/auth/register", {
        name: values.name,
        email: values.email,
        password: values.password,
        // Omit when blank; the API then creates the user without an organisation.
        ...(values.organisationName
          ? { organisationName: values.organisationName }
          : {}),
      });
      toast.success("Account created", {
        description: values.organisationName
          ? `Organisation “${values.organisationName}” is ready. Finish setup next.`
          : "Finish setup next to create your organisation.",
      });
      router.replace("/onboarding");
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.statusCode === 409
            ? "An account with this email already exists. Try signing in."
            : error.message
          : "Could not create your account. Please try again.";
      setServerError(message);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Create your account</CardTitle>
        <CardDescription>
          Optionally create your first organisation with the account.
        </CardDescription>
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
          <Field label="Your name" htmlFor="reg-name" error={errors.name?.message}>
            <Input
              id="reg-name"
              autoComplete="name"
              aria-invalid={errors.name ? true : undefined}
              {...register("name")}
            />
          </Field>
          <Field label="Work email" htmlFor="reg-email" error={errors.email?.message}>
            <Input
              id="reg-email"
              type="email"
              autoComplete="email"
              placeholder="you@company.com"
              aria-invalid={errors.email ? true : undefined}
              {...register("email")}
            />
          </Field>
          <Field
            label="Password"
            htmlFor="reg-password"
            error={errors.password?.message}
            hint="At least 8 characters."
          >
            <Input
              id="reg-password"
              type="password"
              autoComplete="new-password"
              aria-invalid={errors.password ? true : undefined}
              {...register("password")}
            />
          </Field>
          <Field
            label="Confirm password"
            htmlFor="reg-confirm"
            error={errors.confirmPassword?.message}
          >
            <Input
              id="reg-confirm"
              type="password"
              autoComplete="new-password"
              aria-invalid={errors.confirmPassword ? true : undefined}
              {...register("confirmPassword")}
            />
          </Field>
          <Field
            label="Organisation name (optional)"
            htmlFor="reg-org"
            error={errors.organisationName?.message}
            hint="Leave blank to join an organisation via an invitation later."
          >
            <Input
              id="reg-org"
              placeholder="Acme Ltd"
              aria-invalid={errors.organisationName ? true : undefined}
              {...register("organisationName")}
            />
          </Field>
        </CardContent>
        <CardFooter className="mt-4 flex-col gap-3">
          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting ? (
              <>
                <Loader2 className="animate-spin" aria-hidden="true" /> Creating
                account…
              </>
            ) : (
              "Create account"
            )}
          </Button>
          <p className="text-sm text-muted-foreground">
            Already have an account?{" "}
            <Link href="/login" className="font-medium text-primary hover:underline">
              Sign in
            </Link>
          </p>
        </CardFooter>
      </form>
    </Card>
  );
}
