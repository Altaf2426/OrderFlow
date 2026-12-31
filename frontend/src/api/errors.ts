import axios from 'axios';

export interface FieldIssue { field: string; message: string }

/** The one error type the UI ever deals with. Built from the backend's ApiError body (see API_CONTRACT.md). */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fieldErrors: FieldIssue[];
  readonly details?: Record<string, unknown>;

  constructor(init: { status: number; code: string; message: string; fieldErrors?: FieldIssue[]; details?: Record<string, unknown> }) {
    super(init.message);
    this.name = 'ApiError';
    this.status = init.status;
    this.code = init.code;
    this.fieldErrors = init.fieldErrors ?? [];
    this.details = init.details;
  }

  get isNetwork(): boolean { return this.code === 'NETWORK_ERROR' || this.code === 'TIMEOUT'; }
  get isUnauthorized(): boolean { return this.status === 401; }
  get isForbidden(): boolean { return this.status === 403; }
  get isNotFound(): boolean { return this.status === 404; }
  get isServer(): boolean { return this.status >= 500; }
}

const GENERIC_SERVER = 'Something went wrong on our side. Please try again in a moment.';
const NETWORK = 'We can’t reach the server. Check your connection and try again.';
const MALFORMED = 'The server sent a response we couldn’t understand. Please try again.';
const TIMEOUT = 'The server took too long to respond. Please try again.';

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Turns anything thrown by Axios (or elsewhere) into an ApiError. Never leaks server internals for 5xx. */
export function normalizeError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;

  if (axios.isAxiosError(error)) {
    if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
      return new ApiError({ status: 0, code: 'TIMEOUT', message: TIMEOUT });
    }
    if (!error.response) {
      return new ApiError({ status: 0, code: 'NETWORK_ERROR', message: NETWORK });
    }
    const { status, data } = error.response;
    if (status >= 500) {
      return new ApiError({ status, code: isRecord(data) && typeof data.code === 'string' ? data.code : 'SERVER_ERROR', message: GENERIC_SERVER });
    }
    if (isRecord(data) && typeof data.code === 'string' && typeof data.message === 'string') {
      const fieldErrors = Array.isArray(data.fieldErrors)
        ? data.fieldErrors.filter((f): f is FieldIssue => isRecord(f) && typeof f.field === 'string' && typeof f.message === 'string')
        : [];
      return new ApiError({
        status, code: data.code, message: data.message, fieldErrors,
        details: isRecord(data.details) ? data.details : undefined,
      });
    }
    return new ApiError({ status, code: 'MALFORMED_RESPONSE', message: MALFORMED });
  }

  return new ApiError({ status: 0, code: 'UNKNOWN', message: 'Something unexpected happened. Please try again.' });
}

/** Friendly message for any caught value. */
export function errorMessage(error: unknown): string {
  return normalizeError(error).message;
}

/** Items listed in an INSUFFICIENT_STOCK / PRODUCT_UNAVAILABLE checkout error. */
export interface StockProblem { productId: number; name: string; requested: number; available: number; reason: string }

export function stockProblems(error: ApiError): StockProblem[] {
  const items = error.details?.items;
  if (!Array.isArray(items)) return [];
  return items.filter((i): i is StockProblem => isRecord(i) && typeof i.name === 'string');
}
