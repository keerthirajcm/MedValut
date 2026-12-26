export class HttpError extends Error {
  readonly status: number;
  readonly details?: unknown;

  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.details = details;
  }
}

export function assertCondition(
  condition: unknown,
  status: number,
  message: string
): asserts condition {
  if (!condition) {
    throw new HttpError(status, message);
  }
}
