import Link from "next/link";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-muted/40 p-4">
      <Link
        href="/login"
        className="mb-6 text-lg font-semibold tracking-tight text-foreground"
      >
        AI Sales Platform
      </Link>
      <div className="w-full max-w-md">{children}</div>
      <p className="mt-6 text-center text-xs text-muted-foreground">
        Multi-tenant AI Sales Automation · Lead Generation · Outreach · Sales
        Calling · CRM Integration
      </p>
    </div>
  );
}
