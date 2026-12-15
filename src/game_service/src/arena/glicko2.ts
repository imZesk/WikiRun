// Glicko-2 (Mark Glickman, "Example of the Glicko-2 system", 2013): pure functions, no I/O.
// One match = one rating period with a single game.

export interface glicko_rating {
  rating: number; // Glicko-1 scale (1500-centred formulas, our players start at 1200)
  rd: number;
  vol: number;
}

export const GLICKO_SCALE = 173.7178;
export const GLICKO_CENTER = 1500;
export const DEFAULT_TAU = 0.5;
export const MIN_RD = 30;
export const MAX_RD = 350;
const CONVERGENCE = 0.000001;

function g(phi: number): number {
  return 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI));
}

function expected(mu: number, mu_j: number, phi_j: number): number {
  return 1 / (1 + Math.exp(-g(phi_j) * (mu - mu_j)));
}

export interface glicko_game {
  opponent: glicko_rating;
  score: number; // 1 win, 0.5 draw, 0 loss
}

/** New rating of `player` after one game against `opponent`; score 1 win, 0.5 draw, 0 loss. */
export function glicko2_update(player: glicko_rating, opponent: glicko_rating, score: number, tau = DEFAULT_TAU): glicko_rating {
  return glicko2_period(player, [{ opponent, score }], tau);
}

/** Rating after one rating period with any number of games (Glickman's steps 2-8). */
export function glicko2_period(player: glicko_rating, games: glicko_game[], tau = DEFAULT_TAU): glicko_rating {
  const mu = (player.rating - GLICKO_CENTER) / GLICKO_SCALE;
  const phi = player.rd / GLICKO_SCALE;
  const sigma = player.vol;
  if (games.length === 0) {
    const idle_phi = Math.sqrt(phi * phi + sigma * sigma);
    return { rating: player.rating, rd: Math.min(MAX_RD, GLICKO_SCALE * idle_phi), vol: sigma };
  }

  let v_inv = 0;
  let improvement = 0;
  for (const game of games) {
    const mu_j = (game.opponent.rating - GLICKO_CENTER) / GLICKO_SCALE;
    const phi_j = game.opponent.rd / GLICKO_SCALE;
    const g_j = g(phi_j);
    const e_j = expected(mu, mu_j, phi_j);
    v_inv += g_j * g_j * e_j * (1 - e_j);
    improvement += g_j * (game.score - e_j);
  }
  const v = 1 / v_inv;
  const delta = v * improvement;

  // volatility: Illinois-algorithm root of f(x)
  const a = Math.log(sigma * sigma);
  const f = (x: number): number => {
    const ex = Math.exp(x);
    const num = ex * (delta * delta - phi * phi - v - ex);
    const den = 2 * Math.pow(phi * phi + v + ex, 2);
    return num / den - (x - a) / (tau * tau);
  };
  let big_a = a;
  let big_b: number;
  if (delta * delta > phi * phi + v) {
    big_b = Math.log(delta * delta - phi * phi - v);
  } else {
    let k = 1;
    while (f(a - k * tau) < 0) k += 1;
    big_b = a - k * tau;
  }
  let f_a = f(big_a);
  let f_b = f(big_b);
  for (let i = 0; i < 100 && Math.abs(big_b - big_a) > CONVERGENCE; i += 1) {
    const big_c = big_a + ((big_a - big_b) * f_a) / (f_b - f_a);
    const f_c = f(big_c);
    if (f_c * f_b <= 0) {
      big_a = big_b;
      f_a = f_b;
    } else {
      f_a = f_a / 2;
    }
    big_b = big_c;
    f_b = f_c;
  }
  const new_sigma = Math.exp(big_a / 2);

  const phi_star = Math.sqrt(phi * phi + new_sigma * new_sigma);
  const new_phi = 1 / Math.sqrt(1 / (phi_star * phi_star) + 1 / v);
  const new_mu = mu + new_phi * new_phi * improvement;

  return {
    rating: GLICKO_SCALE * new_mu + GLICKO_CENTER,
    rd: Math.min(MAX_RD, Math.max(MIN_RD, GLICKO_SCALE * new_phi)),
    vol: new_sigma,
  };
}

/**
 * Applies `weight` of the rating change (AI matches count at half weight); rd and volatility update normally.
 */
export function weighted_update(player: glicko_rating, opponent: glicko_rating, score: number, weight = 1): glicko_rating {
  const full = glicko2_update(player, opponent, score);
  return { rating: player.rating + weight * (full.rating - player.rating), rd: full.rd, vol: full.vol };
}
