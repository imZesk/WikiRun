import { CanActivate, ExecutionContext, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { APP_CONFIG, type app_config } from '../common/app_config.js';
import { IS_OPTIONAL_AUTH, IS_PUBLIC_ROUTE } from './public_route.js';

/** Claims issued by game_service (HS256). */
export interface jwt_claims {
  sub: string;
  nickname?: string;
  iat?: number;
  exp?: number;
}

export function extract_bearer_token(req: Request): string | null {
  const header = req.headers.authorization;
  if (typeof header !== 'string') return null;
  const [scheme, token] = header.trim().split(/\s+/, 2);
  if (!scheme || scheme.toLowerCase() !== 'bearer' || !token) return null;
  return token;
}

/**
 * Early JWT check on protected routes: verifies signature + expiry with the shared JWT_SECRET
 * and rejects with 401 before any traffic reaches game_service. game_service still performs
 * its own authorization (ownership etc.); this is defence in depth and load shedding.
 */
@Injectable()
export class jwt_precheck_guard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt_service: JwtService,
    @Inject(APP_CONFIG) private readonly config: app_config,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const is_public = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_ROUTE, [
      context.getHandler(),
      context.getClass(),
    ]);
    const req = context.switchToHttp().getRequest<Request & { jwt_claims?: jwt_claims }>();
    // never trust identity set by anyone but this guard
    delete req.jwt_claims;
    if (is_public) {
      const optional = this.reflector.getAllAndOverride<boolean>(IS_OPTIONAL_AUTH, [context.getHandler(), context.getClass()]);
      const token = optional ? extract_bearer_token(req) : null;
      if (token) {
        try {
          req.jwt_claims = await this.verify(token);
        } catch {
          // optional auth: a bad or expired token just means "anonymous"
        }
      }
      return true;
    }

    const token = extract_bearer_token(req);
    if (!token) throw new UnauthorizedException('Missing bearer token');
    req.jwt_claims = await this.verify(token);
    return true;
  }

  private async verify(token: string): Promise<jwt_claims> {
    try {
      const claims = await this.jwt_service.verifyAsync<jwt_claims & object>(token, {
        secret: this.config.jwt_secret,
        algorithms: ['HS256'],
      });
      if (!claims || typeof claims.sub !== 'string' || claims.sub === '') {
        throw new UnauthorizedException('Invalid token subject');
      }
      return claims;
    } catch (error) {
      if (error instanceof UnauthorizedException) throw error;
      const name = (error as { name?: string }).name;
      throw new UnauthorizedException(name === 'TokenExpiredError' ? 'Token expired' : 'Invalid token');
    }
  }
}
