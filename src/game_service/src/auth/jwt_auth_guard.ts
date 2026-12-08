import { CanActivate, ExecutionContext, Injectable, UnauthorizedException, createParamDecorator } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { auth_user, authed_request, jwt_payload } from './auth_types.js';

function extract_bearer(req: authed_request): string | null {
  const header = req.headers.authorization;
  if (!header) return null;
  const [scheme, token] = header.split(' ');
  return scheme?.toLowerCase() === 'bearer' && token ? token : null;
}

async function verify(jwt: JwtService, token: string): Promise<auth_user> {
  const payload = await jwt.verifyAsync<jwt_payload>(token, { algorithms: ['HS256'] });
  if (!payload?.sub || !payload?.nickname) throw new Error('malformed token');
  return { user_id: payload.sub, nickname: payload.nickname };
}

// Requires a valid HS256 bearer token.
@Injectable()
export class jwt_auth_guard implements CanActivate {
  constructor(private readonly jwt: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<authed_request>();
    const token = extract_bearer(req);
    if (!token) throw new UnauthorizedException('missing bearer token');
    try {
      req.auth_user = await verify(this.jwt, token);
      return true;
    } catch {
      throw new UnauthorizedException('invalid or expired token');
    }
  }
}

// Attaches the user when a valid token is present; never rejects.
@Injectable()
export class optional_jwt_auth_guard implements CanActivate {
  constructor(private readonly jwt: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<authed_request>();
    const token = extract_bearer(req);
    if (token) {
      try {
        req.auth_user = await verify(this.jwt, token);
      } catch {
        req.auth_user = undefined;
      }
    }
    return true;
  }
}

export const current_user = createParamDecorator((_data: unknown, context: ExecutionContext): auth_user | undefined => {
  return context.switchToHttp().getRequest<authed_request>().auth_user;
});
