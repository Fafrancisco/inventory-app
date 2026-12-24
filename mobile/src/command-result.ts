/** A server business rejection on the first attempt rolled back that attempt.
 * After an earlier ambiguous failure, only a successful idempotent retry proves the outcome. */
export function isDefinitiveFirstRejection(retry: boolean, code: string | undefined): boolean {
  return !retry && code === 'P0001';
}
