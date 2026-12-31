import type { FieldPath, FieldValues, UseFormSetError } from 'react-hook-form';
import type { ApiError } from '../api/errors';

/** Maps backend fieldErrors onto form inputs. Returns true if at least one error was placed on a field. */
export function applyServerErrors<T extends FieldValues>(error: ApiError, setError: UseFormSetError<T>, fields: FieldPath<T>[]): boolean {
  let applied = false;
  for (const issue of error.fieldErrors) {
    const match = fields.find((f) => f === issue.field);
    if (match) { setError(match, { type: 'server', message: issue.message }); applied = true; }
  }
  return applied;
}
