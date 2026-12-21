import { cn } from "@/lib/utils";
import { IconCheck } from "./icons";

const STEPS = ["Tickets", "Information", "Payment", "Confirmation"] as const;

/** Figma Cart / Additional Information 4-step progress bar. `current` is 0-based. */
export function CheckoutSteps({ current, skipInfo, className }: { current: number; skipInfo?: boolean; className?: string }) {
  const steps = skipInfo ? STEPS.filter((s) => s !== "Information") : STEPS;
  const at = skipInfo && current > 1 ? current - 1 : current;
  return (
    <ol className={cn("flex w-full max-w-[760px] items-center", className)} aria-label="Checkout progress">
      {steps.map((label, i) => {
        const done = i < at;
        const active = i === at;
        return (
          <li key={label} className={cn("flex items-center", i < steps.length - 1 && "flex-1")} aria-current={active ? "step" : undefined}>
            <span className="flex flex-col items-center gap-2">
              <span
                className={cn(
                  "grid h-9 w-9 place-items-center rounded-full text-sm font-semibold transition",
                  done && "bg-accent text-white",
                  active && "bg-accent-gradient text-white shadow-[0_6px_18px_rgba(255,106,0,0.35)]",
                  !done && !active && "bg-surface text-dim",
                )}
              >
                {done ? <IconCheck size={15} /> : i + 1}
              </span>
              <span className={cn("whitespace-nowrap text-xs", active || done ? "text-text" : "text-dim")}>{label}</span>
            </span>
            {i < steps.length - 1 && <span className={cn("mx-2 mb-6 h-[2px] flex-1 rounded-full", done ? "bg-accent" : "bg-surface-3")} />}
          </li>
        );
      })}
    </ol>
  );
}
