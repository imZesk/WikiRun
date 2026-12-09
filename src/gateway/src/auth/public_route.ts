import { applyDecorators, SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_ROUTE = 'is_public_route';

/** Marks a route as public: the JWT pre-check guard lets it through without a token. */
export const public_route = () => SetMetadata(IS_PUBLIC_ROUTE, true);

export const IS_OPTIONAL_AUTH = 'is_optional_auth';

/**
 * Public route that personalises its answer when a valid token is sent (e.g. is_following on a profile).
 * A missing, invalid or expired token is treated as an anonymous call, never as a 401.
 */
export const optional_auth_route = () => applyDecorators(SetMetadata(IS_PUBLIC_ROUTE, true), SetMetadata(IS_OPTIONAL_AUTH, true));
