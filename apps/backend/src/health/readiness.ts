export const READINESS_CHECKS = Symbol('READINESS_CHECKS');

/** A check throws when its dependency is not ready. Later packages register more (DB, Ollama, ...). */
export interface ReadinessCheck {
  readonly name: string;
  run(): Promise<void>;
}
