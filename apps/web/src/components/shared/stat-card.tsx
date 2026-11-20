import * as React from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/**
 * Metric card that renders exclusively from API data — no fabricated numbers.
 * Pass `loading` to show a skeleton while the metric loads.
 */
export function StatCard({
  label,
  value,
  hint,
  loading = false,
  className,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  loading?: boolean;
  className?: string;
}) {
  return (
    <Card className={className} data-stat-card="">
      <CardContent className="p-5">
        <p data-stat-label="" className="text-[12.5px] font-medium text-muted-foreground">
          {label}
        </p>
        {loading ? (
          <Skeleton className="mt-2.5 h-8 w-24" />
        ) : (
          <p data-stat-value="" className="mt-1.5 text-[1.65rem] font-semibold leading-none tabular-nums">
            {value}
          </p>
        )}
        {hint && !loading ? (
          <p className="mt-2.5 text-xs text-muted-foreground">{hint}</p>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function StatCardGrid({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4",
        className,
      )}
    >
      {children}
    </div>
  );
}
