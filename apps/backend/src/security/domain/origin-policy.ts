export interface OriginPolicy {
  /** Accepted `Host` header values, defending against DNS rebinding. */
  readonly hosts: ReadonlySet<string>;
  /** Accepted `Origin` header values (the UI origins). */
  readonly origins: ReadonlySet<string>;
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * `Host` must be known. `Origin`, when present, must be a UI origin; a mutating request
 * must carry one (docs/api/conventions.md section 1).
 */
export function originAllowed(
  policy: OriginPolicy,
  req: { method: string; host: string | undefined; origin: string | undefined },
): boolean {
  if (req.host === undefined || !policy.hosts.has(req.host)) return false;
  if (req.origin === undefined) return SAFE_METHODS.has(req.method.toUpperCase());
  return policy.origins.has(req.origin);
}
