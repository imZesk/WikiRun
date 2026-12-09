import { lookup } from 'node:dns/promises';

/**
 * Decides which socket peers may set X-Forwarded-For (Express 'trust proxy' function).
 *
 * Only the nearest hop is ever trusted, and only when it is loopback (native dev behind the Vite proxy)
 * or one of the addresses of TRUSTED_PROXY_HOSTS (the nginx container, resolved through Docker DNS).
 * Trusting every private address would let anyone who reaches the published port 3000 directly pick
 * their own req.ip with a forged X-Forwarded-For and dodge the per-client rate limits.
 */
export class trusted_proxies {
  private addresses = new Set<string>();
  private last_refresh = 0;
  private refreshing: Promise<void> | null = null;

  constructor(
    private readonly hosts: string[],
    private readonly refresh_interval_ms = 10_000,
  ) {}

  /** Express trust function: `hop` 0 is the socket peer. */
  readonly trust = (address: string, hop: number): boolean => {
    if (hop !== 0) return false;
    const normalized = normalize_address(address);
    if (is_loopback(normalized)) return true;
    if (this.addresses.has(normalized)) return true;
    // the proxy container may have started (or been recreated with a new address) since the last lookup
    if (this.hosts.length > 0 && Date.now() - this.last_refresh >= this.refresh_interval_ms) void this.refresh();
    return false;
  };

  async refresh(): Promise<void> {
    if (this.refreshing) return this.refreshing;
    this.last_refresh = Date.now();
    this.refreshing = (async () => {
      const next = new Set<string>();
      for (const host of this.hosts) {
        try {
          for (const entry of await lookup(host, { all: true })) next.add(normalize_address(entry.address));
        } catch {
          // not resolvable (yet): simply not trusted
        }
      }
      this.addresses = next;
    })().finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }

  has(address: string): boolean {
    return this.addresses.has(normalize_address(address));
  }
}

export function normalize_address(address: string): string {
  const lower = address.trim().toLowerCase();
  return lower.startsWith('::ffff:') && lower.includes('.') ? lower.slice(7) : lower;
}

function is_loopback(address: string): boolean {
  return address === '::1' || address.startsWith('127.');
}
