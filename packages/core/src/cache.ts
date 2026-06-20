import type { SignalReport } from "./types";

export interface Cache {
  get(key: string): Promise<SignalReport | null>;
  set(key: string, value: SignalReport, ttlSeconds: number): Promise<void>;
}

/** Default cache: stores nothing, always misses. Engine runs identically without a cache. */
export class NoopCache implements Cache {
  get(_key: string): Promise<SignalReport | null> {
    return Promise.resolve(null);
  }

  set(_key: string, _value: SignalReport, _ttlSeconds: number): Promise<void> {
    return Promise.resolve();
  }
}
