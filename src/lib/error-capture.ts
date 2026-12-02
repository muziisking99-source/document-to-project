// Captures the original Error out-of-band so server.ts can recover the stack
// when h3 has already swallowed the throw into a generic 500 Response.

let lastCapturedError: { error: unknown; at: number } | undefined;
const TTL_MS = 5_000;

function record(error: unknown) {
  lastCapturedError = { error, at: Date.now() };
}

// h3's HTTPError serializes to {"status":500,"unhandled":true,"message":"HTTPError"} —
// no stack, no cause — so a plain console.error(error) reaches the log pipeline with
// the failure detail stripped. Expand Error-like args into a string that keeps the
// message, stack, and the full cause chain.
const CAUSE_DEPTH_LIMIT = 5;
const DESCRIPTION_LENGTH_LIMIT = 8_000;

const ABORT_TEXT =
  /aborted|abortIncoming|ECONNRESET|ECONNABORTED|connection was closed|The operation was aborted/i;

export function describeError(error: unknown): string {
  const parts: string[] = [];
  let current: unknown = error;
  for (let depth = 0; depth < CAUSE_DEPTH_LIMIT && current != null; depth++) {
    if (!(current instanceof Error)) {
      parts.push(typeof current === "string" ? current : safeStringify(current));
      break;
    }
    const label = depth === 0 ? "" : "caused by: ";
    const status = describeStatus(current);
    parts.push(`${label}${current.stack ?? `${current.name}: ${current.message}`}${status}`);
    current = current.cause;
  }
  return parts.join("\n").slice(0, DESCRIPTION_LENGTH_LIMIT);
}

function describeStatus(error: Error): string {
  const { status, statusCode } = error as { status?: unknown; statusCode?: unknown };
  const value = status ?? statusCode;
  return typeof value === "number" ? ` (status ${value})` : "";
}

function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

function isErrorLike(value: unknown): value is Error {
  return value instanceof Error;
}

function readErrorField(value: object, key: "name" | "message" | "stack" | "code"): string | undefined {
  const raw = (value as Record<string, unknown>)[key];
  return typeof raw === "string" ? raw : undefined;
}

/**
 * Client closed the connection while Start/h3 was still handling the request.
 * TanStack logs these as unhandled 500s (github.com/TanStack/router/issues/8521);
 * they are not app failures — silence them so the Vite terminal stays usable.
 */
export function isClientAbortError(value: unknown): boolean {
  let current: unknown = value;
  for (let depth = 0; depth < CAUSE_DEPTH_LIMIT && current != null; depth++) {
    if (typeof current === "string") {
      return ABORT_TEXT.test(current);
    }
    if (current && typeof current === "object") {
      const name = readErrorField(current, "name");
      const message = readErrorField(current, "message");
      const stack = readErrorField(current, "stack");
      const code = readErrorField(current, "code");
      if (
        name === "AbortError" ||
        code === "ECONNRESET" ||
        code === "ECONNABORTED" ||
        (message != null && ABORT_TEXT.test(message)) ||
        (stack != null && ABORT_TEXT.test(stack))
      ) {
        return true;
      }
      current = (current as { cause?: unknown }).cause;
      continue;
    }
    break;
  }
  return false;
}

function argsLookLikeClientAbort(args: unknown[]): boolean {
  if (args.some((arg) => isClientAbortError(arg))) return true;
  // Some layers already stringified the error; join keeps multi-arg logs covered.
  try {
    return ABORT_TEXT.test(args.map((arg) => (typeof arg === "string" ? arg : describeError(arg))).join("\n"));
  } catch {
    return false;
  }
}

// Wrap console.error so errors logged by any layer — including h3's internal
// unhandled-error logging, which this file cannot hook directly — are both
// recorded for consumeLastCapturedError and expanded before serialization.
const originalConsoleError = console.error.bind(console);
console.error = (...args: unknown[]) => {
  if (argsLookLikeClientAbort(args)) return;
  const expanded = args.map((arg) => {
    if (!isErrorLike(arg)) return arg;
    record(arg);
    return describeError(arg);
  });
  originalConsoleError(...expanded);
};

if (typeof globalThis.addEventListener === "function") {
  globalThis.addEventListener("error", (event) => record((event as ErrorEvent).error ?? event));
  globalThis.addEventListener("unhandledrejection", (event) =>
    record((event as PromiseRejectionEvent).reason),
  );
}

export function consumeLastCapturedError(): unknown {
  if (!lastCapturedError) return undefined;
  if (Date.now() - lastCapturedError.at > TTL_MS) {
    lastCapturedError = undefined;
    return undefined;
  }
  const { error } = lastCapturedError;
  lastCapturedError = undefined;
  return error;
}
