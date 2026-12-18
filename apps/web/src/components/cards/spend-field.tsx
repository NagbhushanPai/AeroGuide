"use client";

import type { SpendRequirement } from "@/lib/api/client";
import { formatSpendThreshold } from "@/lib/checker";

type Props = {
  requirement: SpendRequirement | undefined;
  id: string;
  name: string;
  value: string;
  error: string | null;
  describedBy: string;
  onChange: (value: string) => void;
};

export function SpendField({ requirement, id, name, value, error, describedBy, onChange }: Props) {
  if (!requirement) {
    return (
      <p className="self-center text-xs text-muted-foreground">
        Spend requirement isn&apos;t checked for this card yet.
      </p>
    );
  }

  return (
    <div>
      <label htmlFor={id} className="block text-xs text-muted-foreground">
        Spend so far ({"\u20b9"}; {requirement.window_description}; requirement{" "}
        {formatSpendThreshold(requirement)})<span className="sr-only"> on {name}</span>
      </label>
      <input
        id={id}
        inputMode="numeric"
        autoComplete="off"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={[describedBy, error ? `${id}-error` : null].filter(Boolean).join(" ")}
        placeholder="Not sure"
        className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-base outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive sm:text-sm"
      />
      {error ? (
        <span id={`${id}-error`} className="mt-1 block text-xs text-destructive">
          {error}
        </span>
      ) : null}
    </div>
  );
}
