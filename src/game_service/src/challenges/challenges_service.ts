import { BadGatewayException, Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { MoreThanOrEqual, Repository } from 'typeorm';
import { DURATION_S, MAX_CHALLENGE_HOPS, MIN_CHALLENGE_HOPS, RULES_VERSION, utc_date_of } from '../attempts/game_rules.js';
import { normalize_title } from '../common/wiki_title.js';
import { APP_CONFIG, type app_config } from '../config/app_config.js';
import { knowledge_client } from '../knowledge/knowledge_client.js';
import type { generated_challenge } from '../knowledge/knowledge_types.js';
import { DEFAULT_THEME } from '../themes/themes.js';
import { challenge_entity, type game_mode } from './challenge_entity.js';

const PRACTICE_DRAWS = 3;

@Injectable()
export class challenges_service {
  private readonly logger = new Logger('challenges_service');
  // In-process de-duplication of the (possibly slow) first daily generation, keyed by `${utc_date}|${theme}`.
  private readonly pending_daily = new Map<string, Promise<challenge_entity>>();

  constructor(
    @InjectRepository(challenge_entity) private readonly challenges: Repository<challenge_entity>,
    private readonly knowledge: knowledge_client,
    @Inject(APP_CONFIG) private readonly config: app_config,
  ) {}

  find_by_id(challenge_id: string): Promise<challenge_entity | null> {
    return this.challenges.findOne({ where: { challenge_id } });
  }

  find_daily(utc_date: string, theme: string = DEFAULT_THEME): Promise<challenge_entity | null> {
    return this.challenges.findOne({ where: { utc_date, mode: 'daily', theme } });
  }

  // Lazily creates the shared daily race of a theme the first time a UTC date is requested.
  // seed = utc date (+ theme), so knowledge_service generates the same pair for everyone.
  // Concurrent first requests across instances race on the partial unique index (utc_date, theme); the loser re-reads.
  async get_or_create_daily(now = new Date(), theme: string = DEFAULT_THEME): Promise<challenge_entity> {
    const utc_date = utc_date_of(now);
    const existing = await this.find_daily(utc_date, theme);
    if (existing) return existing;

    const key = `${utc_date}|${theme}`;
    const pending = this.pending_daily.get(key);
    if (pending) return pending;
    const work = this.create_daily(utc_date, theme).finally(() => this.pending_daily.delete(key));
    this.pending_daily.set(key, work);
    return work;
  }

  // Live generation first (bounded by knowledge_service's own budget and our timeout); if that fails or times out,
  // ask again for a pick from the theme's verified pairs only (no Wikipedia traffic, answers in milliseconds).
  private async generate_daily(utc_date: string, theme: string): Promise<generated_challenge> {
    try {
      return await this.knowledge.generate_challenge(utc_date, MIN_CHALLENGE_HOPS, MAX_CHALLENGE_HOPS, theme);
    } catch (err) {
      this.logger.warn({ message: 'daily generation failed, using verified pairs', utc_date, theme, error: String((err as Error)?.message ?? err) });
      return this.knowledge.generate_challenge(utc_date, MIN_CHALLENGE_HOPS, MAX_CHALLENGE_HOPS, theme, false);
    }
  }

  private async create_daily(utc_date: string, theme: string): Promise<challenge_entity> {
    const generated = await this.generate_daily(utc_date, theme);
    const candidate = this.build(generated, 'daily', utc_date, theme);
    await this.challenges.createQueryBuilder().insert().into(challenge_entity).values(candidate).orIgnore().execute();
    const stored = await this.find_daily(utc_date, theme);
    if (!stored) throw new Error(`daily challenge for ${utc_date} (${theme}) could not be stored`);
    if (stored.challenge_id === candidate.challenge_id) {
      this.logger.log({
        message: 'daily challenge created',
        utc_date,
        theme,
        start_title: stored.start_title,
        target_title: stored.target_title,
        shortest_hops: stored.shortest_hops,
        source: generated.source,
      });
    }
    return stored;
  }

  // Practice: a fresh random seed every time, never ranked. A theme picks among that theme's verified pairs.
  // Never today's (or a future) daily: its route would be a spoiler. knowledge_service excludes them already; this
  // re-checks against the dailies stored here and draws again (bounded).
  async create_practice(theme: string = DEFAULT_THEME, now = new Date()): Promise<challenge_entity> {
    for (let draw = 0; draw < PRACTICE_DRAWS; draw += 1) {
      const generated = await this.knowledge.generate_challenge(`practice_${randomUUID()}`, MIN_CHALLENGE_HOPS, MAX_CHALLENGE_HOPS, theme);
      const challenge = this.build(generated, 'practice', null, theme);
      if (await this.is_upcoming_daily_pair(challenge.start_title, challenge.target_title, now)) {
        this.logger.warn({ message: 'practice draw was a live daily, drawing again', theme, start_title: challenge.start_title, target_title: challenge.target_title });
        continue;
      }
      await this.challenges.insert(challenge);
      return challenge;
    }
    throw new ServiceUnavailableException('no practice race available right now, try again shortly');
  }

  /** True when (start, target) is the pair of a daily dated today (UTC) or later. */
  async is_upcoming_daily_pair(start_title: string, target_title: string, now = new Date()): Promise<boolean> {
    return this.challenges.exists({ where: { mode: 'daily', utc_date: MoreThanOrEqual(utc_date_of(now)), start_title, target_title } });
  }

  build(generated: generated_challenge, mode: game_mode, utc_date: string | null, theme: string = DEFAULT_THEME): challenge_entity {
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
      theme,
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
