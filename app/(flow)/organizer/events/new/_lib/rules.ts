import type { TicketRule, TicketType } from "@/lib/types";

export const CONDITION_LABEL: Record<TicketRule["condition"], string> = {
  "sells-out": "sells out",
  limit: "reaches its buy limit",
};

/** "Available after Door Price sells out" */
export function ruleSentence(rule: Pick<TicketRule, "dependsOnId" | "condition">, tickets: TicketType[]) {
  const dep = tickets.find((t) => t.id === rule.dependsOnId)?.name ?? "another ticket";
  return `Available after ${dep} ${CONDITION_LABEL[rule.condition]}`;
}

/** True when following `dependsOnId` from `ticketId` would loop back (A waits on B, B waits on A). */
export function createsCycle(rules: TicketRule[], ticketId: string, dependsOnId: string) {
  const seen = new Set<string>();
  let cur: string | undefined = dependsOnId;
  while (cur && !seen.has(cur)) {
    if (cur === ticketId) return true;
    seen.add(cur);
    cur = rules.find((r) => r.ticketId === cur)?.dependsOnId;
  }
  return false;
}
