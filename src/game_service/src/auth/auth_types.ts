import type { Request } from 'express';

export interface auth_user {
  user_id: string;
  nickname: string;
}

export interface jwt_payload {
  sub: string;
  nickname: string;
}

export type authed_request = Request & { auth_user?: auth_user };
