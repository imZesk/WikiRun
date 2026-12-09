import express from 'express';
import request from 'supertest';
import { normalize_address, trusted_proxies } from '../src/common/trusted_proxies.js';

describe('trusted_proxies (X-Forwarded-For is honoured only from the nginx container)', () => {
  it('trusts loopback and resolved proxy hosts, one hop only', async () => {
    const proxies = new trusted_proxies(['localhost']);
    await proxies.refresh();
    expect(proxies.trust('127.0.0.1', 0)).toBe(true);
    expect(proxies.trust('::ffff:127.0.0.1', 0)).toBe(true);
    expect(proxies.trust('127.0.0.1', 1)).toBe(false);
    expect(proxies.trust('172.20.0.1', 0)).toBe(false);
    expect(proxies.trust('10.0.0.5', 0)).toBe(false);
  });

  it('an unresolvable host trusts nothing (beyond loopback)', async () => {
    const proxies = new trusted_proxies(['no-such-host.invalid']);
    await proxies.refresh();
    expect(proxies.trust('192.168.1.10', 0)).toBe(false);
  });

  it('normalises IPv4-mapped IPv6 addresses', () => {
    expect(normalize_address('::FFFF:172.20.0.3')).toBe('172.20.0.3');
    expect(normalize_address('fd00::1')).toBe('fd00::1');
  });

  it('req.ip: forged X-Forwarded-For chains cannot pick the client address', async () => {
    const proxies = new trusted_proxies([]);
    const app = express();
    app.set('trust proxy', proxies.trust);
    app.get('/', (req, res) => {
      res.json({ ip: req.ip });
    });
    // supertest connects over loopback (a trusted proxy): only the right-most entry, set by that proxy, counts
    const res = await request(app).get('/').set('X-Forwarded-For', '10.9.9.9, 203.0.113.7').expect(200);
    expect(res.body.ip).toBe('203.0.113.7');
  });
});
