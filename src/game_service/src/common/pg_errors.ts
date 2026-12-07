// PostgreSQL SQLSTATE helpers.
export const PG_UNIQUE_VIOLATION = '23505';

export function is_unique_violation(err: unknown, constraint?: string): boolean {
  const e = err as { code?: string; driverError?: { code?: string; constraint?: string }; constraint?: string };
  const code = e?.code ?? e?.driverError?.code;
  if (code !== PG_UNIQUE_VIOLATION) return false;
  if (!constraint) return true;
  return (e?.constraint ?? e?.driverError?.constraint) === constraint;
}

export const PG_FOREIGN_KEY_VIOLATION = '23503';

export function is_foreign_key_violation(err: unknown): boolean {
  const e = err as { code?: string; driverError?: { code?: string } };
  return (e?.code ?? e?.driverError?.code) === PG_FOREIGN_KEY_VIOLATION;
}
