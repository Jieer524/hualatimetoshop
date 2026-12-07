import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('sends the public key in apikey without a bearer token', async () => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
  vi.resetModules();
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: false, error: { code: 'not_found', message: 'Missing' } }), { status: 404 }));
  vi.stubGlobal('fetch', fetchMock);
  const { loadHousehold } = await import('../../src/lib/api');
  await expect(loadHousehold('tan', false)).rejects.toMatchObject({ code: 'not_found' });
  const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
  const headers = new Headers(init.headers);
  expect(headers.get('apikey')).toBe('sb_publishable_test');
  expect(headers.has('authorization')).toBe(false);
});
