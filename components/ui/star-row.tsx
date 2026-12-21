import { cn } from "@/lib/utils";
import { IconStar } from "./icons";

/** Row of 5 stars with half-star support (orange filled, grey empty). */
export function StarRow({ value, size = 18, className, gap = "gap-1" }: { value: number; size?: number; className?: string; gap?: string }) {
  return (
    <span className={cn("inline-flex items-center", gap, className)}>
      {[1, 2, 3, 4, 5].map((i) => {
        const fill = Math.max(0, Math.min(1, value - (i - 1)));
        return (
          <span key={i} className="relative inline-block" style={{ width: size, height: size }}>
            <IconStar size={size} className="absolute inset-0 text-[#8d8d8d]" />
            {fill > 0 && (
              <span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${fill * 100}%` }}>
                <IconStar size={size} className="text-[#f7931e]" />
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}
