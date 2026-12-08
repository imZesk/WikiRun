import { ConflictException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { DataSource, Repository } from 'typeorm';
import { is_unique_violation } from '../common/pg_errors.js';
import { APP_CONFIG, type app_config } from '../config/app_config.js';
import { app_user_entity } from '../users/app_user_entity.js';
import { build_user_registered_event, insert_outbox_event } from '../outbox/outbox_events.js';
import { outbox_dispatcher } from '../outbox/outbox_dispatcher.js';
import type { auth_response_dto, credentials_dto, me_response_dto, register_dto } from './dto/auth_dtos.js';

// A fixed hash compared against when the nickname does not exist, so login timing
// does not reveal which nicknames are registered.
const DUMMY_HASH = bcrypt.hashSync('dummy_password_never_matches', 10);

@Injectable()
export class auth_service {
  constructor(
    @InjectRepository(app_user_entity) private readonly users: Repository<app_user_entity>,
    private readonly jwt: JwtService,
    @Inject(APP_CONFIG) private readonly config: app_config,
    @InjectDataSource() private readonly data_source: DataSource,
    private readonly outbox: outbox_dispatcher,
  ) {}

  // The account and its user_registered event commit together (transactional outbox).
  async register(input: register_dto): Promise<auth_response_dto> {
    const existing = await this.users.findOne({ where: { nickname: input.nickname } });
    if (existing) throw new ConflictException('nickname is already taken');
    const created_at = new Date();
    const user: app_user_entity = {
      user_id: randomUUID(),
      nickname: input.nickname,
      password_hash: await bcrypt.hash(input.password, this.config.bcrypt_rounds),
      country_code: input.country_code,
      region_code: input.region_code ?? null,
      created_at,
    };
    try {
      await this.data_source.transaction(async (manager) => {
        await manager.getRepository(app_user_entity).insert(user);
        await insert_outbox_event(manager, build_user_registered_event(user, created_at));
      });
    } catch (err) {
      if (is_unique_violation(err)) throw new ConflictException('nickname is already taken');
      throw err;
    }
    this.outbox.nudge();
    return this.issue(user);
  }

  async login(input: credentials_dto): Promise<auth_response_dto> {
    const user = await this.users.findOne({ where: { nickname: input.nickname } });
    const ok = await bcrypt.compare(input.password, user?.password_hash ?? DUMMY_HASH);
    if (!user || !ok) throw new UnauthorizedException('invalid nickname or password');
    return this.issue(user);
  }

  async me(user_id: string): Promise<me_response_dto> {
    const user = await this.users.findOne({ where: { user_id } });
    if (!user) throw new UnauthorizedException('account no longer exists, please log in again');
    return {
      user_id: user.user_id,
      nickname: user.nickname,
      country_code: user.country_code ?? null,
      region_code: user.region_code ?? null,
      created_at: user.created_at.toISOString(),
    };
  }

  private async issue(user: app_user_entity): Promise<auth_response_dto> {
    const access_token = await this.jwt.signAsync({ sub: user.user_id, nickname: user.nickname });
    return { access_token, token_type: 'bearer', user: { user_id: user.user_id, nickname: user.nickname } };
  }
}
