import { BadGatewayException, Inject, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import { DURATION_S, MAX_CHALLENGE_HOPS, MIN_CHALLENGE_HOPS, RULES_VERSION, utc_date_of } from '../attempts/game_rules.js';
import { normalize_title } from '../common/wiki_title.js';
import { APP_CONFIG, type app_config } from '../config/app_config.js';
import { knowledge_client } from '../knowledge/knowledge_client.js';
import type { generated_challenge } from '../knowledge/knowledge_types.js';
import { challenge_entity } from './challenge_entity.js';

@Injectable()
export class challenges_service {
  private readonly logger = new Logger('challenges_service');
  // In-process de-duplication of the (possibly slow) first daily generation.
  private readonly pending_daily = new Map<string, Promise<challenge_entity>>();

  constructor(
    @InjectRepository(challenge_entity) private readonly challenges: Repository<challenge_entity>,
    private readonly knowledge: knowledge_client,
    @Inject(APP_CONFIG) private readonly config: app_config,
  ) {}

  find_by_id(challenge_id: string): Promise<challenge_entity | null> {
    return this.challenges.findOne({ where: { challenge_id } });
  }

  find_daily(utc_date: string): Promise<challenge_entity | null> {
    return this.challenges.findOne({ where: { utc_date, mode: 'daily' } });
  }

  // Lazily creates the shared daily race the first time a UTC date is requested.
  // seed = utc date, so knowledge_service generates the same pair for everyone.
  // Concurrent first requests across instances race on the partial unique index; the loser re-reads.
  async get_or_create_daily(now = new Date()): Promise<challenge_entity> {
    const utc_date = utc_date_of(now);
    const existing = await this.find_daily(utc_date);
    if (existing) return existing;

    const pending = this.pending_daily.get(utc_date);
    if (pending) return pending;
    const work = this.create_daily(utc_date).finally(() => this.pending_daily.delete(utc_date));
    this.pending_daily.set(utc_date, work);
    return work;
  }

  private async create_daily(utc_date: string): Promise<challenge_entity> {
    const generated = await this.knowledge.generate_challenge(utc_date, MIN_CHALLENGE_HOPS, MAX_CHALLENGE_HOPS);
    const candidate = this.build(generated, 'daily', utc_date);
    await this.challenges.createQueryBuilder().insert().into(challenge_entity).values(candidate).orIgnore().execute();
    const stored = await this.find_daily(utc_date);
    if (!stored) throw new Error(`daily challenge for ${utc_date} could not be stored`);
    if (stored.challenge_id === candidate.challenge_id) {
      this.logger.log({
        message: 'daily challenge created',
        utc_date,
        start_title: stored.start_title,
        target_title: stored.target_title,
        shortest_hops: stored.shortest_hops,
        source: generated.source,
      });
    }
    return stored;
  }

  // Practice: a fresh random seed every time, never ranked.
  async create_practice(): Promise<challenge_entity> {
    const generated = await this.knowledge.generate_challenge(`practice_${randomUUID()}`, MIN_CHALLENGE_HOPS, MAX_CHALLENGE_HOPS);
    const challenge = this.build(generated, 'practice', null);
    await this.challenges.insert(challenge);
    return challenge;
  }

  build(generated: generated_challenge, mode: 'daily' | 'practice', utc_date: string | null): challenge_entity {
    const start_title = normalize_title(generated?.start_title ?? '');
    const target_title = normalize_title(generated?.target_title ?? '');
    if (!start_title || !target_title) throw new BadGatewayException('knowledge_service returned an invalid challenge');
    const path = Array.isArray(generated.shortest_path) ? generated.shortest_path.map((t) => normalize_title(String(t))).filter(Boolean) : [];
    const shortest_path = path.length >= 2 ? path : [start_title, target_title];
    const shortest_hops = Number.isInteger(generated.shortest_hops) ? generated.shortest_hops : shortest_path.length - 1;
    return this.challenges.create({
      challenge_id: randomUUID(),
      utc_date,
      mode,
      wiki_lang: this.config.wiki_lang,
      start_title,
      target_title,
      rules_version: RULES_VERSION,
      duration_s: DURATION_S,
      shortest_hops,
      shortest_path,
      created_at: new Date(),
    });
  }
}
