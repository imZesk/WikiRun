import { LoggerService } from '@nestjs/common';

// Structured logging: one JSON object per line on stdout/stderr.
const LEVEL_ORDER: Record<string, number> = { debug: 10, verbose: 10, info: 20, log: 20, warn: 30, error: 40, fatal: 50 };

export class json_logger implements LoggerService {
  private readonly min_level: number;

  constructor(level = 'info', private readonly service_name = 'game_service') {
    this.min_level = LEVEL_ORDER[level] ?? 20;
  }

  private write(level: string, message: unknown, context?: string, extra?: Record<string, unknown>): void {
    if ((LEVEL_ORDER[level] ?? 20) < this.min_level) return;
    const entry: Record<string, unknown> = {
      time: new Date().toISOString(),
      level,
      service: this.service_name,
      context,
      ...(typeof message === 'object' && message !== null ? (message as Record<string, unknown>) : { message }),
      ...extra,
    };
    const line = JSON.stringify(entry);
    if (level === 'error' || level === 'fatal' || level === 'warn') process.stderr.write(line + '\n');
    else process.stdout.write(line + '\n');
  }

  // Nest LoggerService signature: (message, ...optionalParams) where the last param is the context.
  private split(params: unknown[]): { context?: string; rest: unknown[] } {
    if (params.length && typeof params[params.length - 1] === 'string') {
      return { context: params[params.length - 1] as string, rest: params.slice(0, -1) };
    }
    return { rest: params };
  }

  log(message: unknown, ...params: unknown[]): void {
    const { context } = this.split(params);
    this.write('info', message, context);
  }
  error(message: unknown, ...params: unknown[]): void {
    const { context, rest } = this.split(params);
    this.write('error', message, context, rest.length && rest[0] ? { stack: rest[0] } : undefined);
  }
  warn(message: unknown, ...params: unknown[]): void {
    const { context } = this.split(params);
    this.write('warn', message, context);
  }
  debug(message: unknown, ...params: unknown[]): void {
    const { context } = this.split(params);
    this.write('debug', message, context);
  }
  verbose(message: unknown, ...params: unknown[]): void {
    const { context } = this.split(params);
    this.write('verbose', message, context);
  }
  fatal(message: unknown, ...params: unknown[]): void {
    const { context } = this.split(params);
    this.write('fatal', message, context);
  }
}
