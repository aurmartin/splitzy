import { randomUUID } from "expo-crypto";

export const generateId = () => {
  return randomUUID();
};

export const time = <T>(name: string, fn: () => T): T => {
  const startTime = performance.now();
  const result = fn();
  const endTime = performance.now();
  console.log(`${name} took ${(endTime - startTime).toFixed(2)}ms`);
  return result;
};

export const asyncTime = async <T>(name: string, fn: () => Promise<T>): Promise<T> => {
  const startTime = performance.now();
  const result = await fn();
  const endTime = performance.now();
  console.log(`${name} took ${(endTime - startTime).toFixed(2)}ms`);
  return result;
};

type LogLevel = "debug" | "info" | "warn" | "error";

const doLog = (level: LogLevel, module: string, ...args: unknown[]) => {
  const timestamp = new Date().toISOString();
  console[level](`${timestamp} ${module}:`, ...args);
};

export const createLogger = (module: string) => {
  return {
    debug: (...args: unknown[]) => doLog("debug", module, ...args),
    info: (...args: unknown[]) => doLog("info", module, ...args),
    warn: (...args: unknown[]) => doLog("warn", module, ...args),
    error: (...args: unknown[]) => doLog("error", module, ...args),
  };
};

export const delay = async (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type RetryOptions<T> = {
  retries: number;
  shouldRetry: (result: T) => boolean;
  delayMs?: (attempt: number) => number;
  onRetry?: (result: T, attempt: number) => void;
};

// Retries on the result rather than on a thrown error, since Supabase returns its errors.
export const retry = async <T>(
  fn: () => Promise<T>,
  { retries, shouldRetry, delayMs = (attempt) => 500 * attempt, onRetry }: RetryOptions<T>,
): Promise<T> => {
  let result = await fn();

  for (let attempt = 1; attempt <= retries && shouldRetry(result); attempt++) {
    onRetry?.(result, attempt);
    await delay(delayMs(attempt));
    result = await fn();
  }

  return result;
};
