/**
 * Moves focus to the first invalid field after a failed submit (BUG-07 / BUG-02).
 * Looks for `[aria-invalid="true"]` controls, or a `[data-field-error]` wrapper, after React has painted the errors.
 */
export function focusFirstError(root?: HTMLElement | null) {
  if (typeof window === "undefined") return;
  requestAnimationFrame(() => {
    const scope: ParentNode = root ?? document;
    const el = scope.querySelector<HTMLElement>('[aria-invalid="true"], [data-field-error="true"]');
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    const target = el.matches("input, textarea, select, button")
      ? el
      : el.querySelector<HTMLElement>("input:not([disabled]), textarea, select, button:not([disabled])");
    target?.focus({ preventScroll: true });
  });
}
