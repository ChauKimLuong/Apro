export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public errors: Record<string, string> = {},
    public code?: string,
    public retryAfter?: number,
  ) {
    super(message);
  }
}

export function uncertainOutcome(error: unknown) {
  return !(error instanceof ApiError) || error.status >= 500;
}
