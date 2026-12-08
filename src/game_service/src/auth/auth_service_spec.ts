import { ConflictException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { DataSource, Repository } from 'typeorm';
import type { app_config } from '../config/app_config.js';
import type { outbox_dispatcher } from '../outbox/outbox_dispatcher.js';
import { outbox_event_entity } from '../outbox/outbox_event_entity.js';
import { app_user_entity } from '../users/app_user_entity.js';
import { auth_service } from './auth_service.js';

// Fake DataSource whose transaction commits staged inserts only if the callback resolves.
function setup(options: { fail_outbox?: boolean; unique_violation?: boolean } = {}) {
  const committed: { users: app_user_entity[]; events: Array<Record<string, any>> } = { users: [], events: [] };
  const data_source = {
    transaction: async (work: (manager: unknown) => Promise<void>) => {
      const staged = { users: [] as app_user_entity[], events: [] as Array<Record<string, any>> };
      const manager = {
        getRepository: (entity: unknown) => ({
          insert: async (row: any) => {
            if (entity === app_user_entity) {
              if (options.unique_violation) throw Object.assign(new Error('duplicate key'), { code: '23505' });
              staged.users.push(row);
            } else if (entity === outbox_event_entity) {
              if (options.fail_outbox) throw new Error('outbox insert failed');
              staged.events.push(row);
            }
          },
        }),
      };
      await work(manager);
      committed.users.push(...staged.users);
      committed.events.push(...staged.events);
    },
  };
  const users = { findOne: async () => null } as unknown as Repository<app_user_entity>;
  const outbox = { nudges: 0, nudge() { this.nudges += 1; } };
  const config = { bcrypt_rounds: 4 } as app_config;
  const service = new auth_service(
    users,
    new JwtService({ secret: 'test', signOptions: { algorithm: 'HS256' } }),
    config,
    data_source as unknown as DataSource,
    outbox as unknown as outbox_dispatcher,
  );
  return { service, committed, outbox };
}

describe('auth_service.register (transactional outbox)', () => {
  it('stores country/region and writes user_registered in the same transaction', async () => {
    const { service, committed, outbox } = setup();
    const res = await service.register({ nickname: 'ceuti', password: 'password123', country_code: 'ES', region_code: 'ES-CE' });
    expect(res.user.nickname).toBe('ceuti');
    expect(committed.users).toHaveLength(1);
    expect(committed.users[0]).toMatchObject({ nickname: 'ceuti', country_code: 'ES', region_code: 'ES-CE' });
    expect(committed.users[0].password_hash).not.toBe('password123');
    expect(committed.events).toHaveLength(1);
    expect(committed.events[0]).toMatchObject({
      event_type: 'user_registered',
      payload: { user_id: res.user.user_id, nickname: 'ceuti', country_code: 'ES', region_code: 'ES-CE' },
    });
    expect(committed.events[0].payload.registered_at).toBe(committed.users[0].created_at.toISOString());
    expect(outbox.nudges).toBe(1);
  });

  it('stores region_code null outside Spain', async () => {
    const { service, committed } = setup();
    await service.register({ nickname: 'pierre', password: 'password123', country_code: 'FR' });
    expect(committed.users[0].region_code).toBeNull();
    expect(committed.events[0].payload.region_code).toBeNull();
  });

  it('commits nothing when the outbox insert fails', async () => {
    const { service, committed, outbox } = setup({ fail_outbox: true });
    await expect(service.register({ nickname: 'ghost', password: 'password123', country_code: 'FR' })).rejects.toThrow('outbox insert failed');
    expect(committed.users).toHaveLength(0);
    expect(outbox.nudges).toBe(0);
  });

  it('maps a nickname race (unique violation) to 409', async () => {
    const { service } = setup({ unique_violation: true });
    await expect(service.register({ nickname: 'dup', password: 'password123', country_code: 'FR' })).rejects.toBeInstanceOf(ConflictException);
  });
});
