import { afterEach, expect, test } from 'bun:test'
import { renewRpxCertificates } from '@stacksjs/ts-cloud'
import { tsCloud } from '../../config/cloud'

// The *.cursio.org certificate is renewed over dns-01, which only works at the
// provider whose nameservers answer for the zone. Cloudflare serves the zone;
// while the config said Porkbun, the challenge went where nobody looks it up.

const keys = ['PORKBUN_API_KEY', 'PORKBUN_SECRET_KEY', 'CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ZONE_ID'] as const
const before = Object.fromEntries(keys.map(key => [key, process.env[key]]))

afterEach(() => {
  for (const key of keys) {
    if (before[key] === undefined) delete process.env[key]
    else process.env[key] = before[key]
  }
})

test('the declared DNS provider is the one that serves the zone', () => {
  expect(tsCloud.infrastructure?.dns?.provider).toBe('cloudflare')
})

test('a deploy has the server renew the wildcard at Cloudflare, with the Cloudflare token alone', async () => {
  // The registrar's keys are still in the deploy's environment.
  Object.assign(process.env, { PORKBUN_API_KEY: 'pk-test', PORKBUN_SECRET_KEY: 'sk-test', CLOUDFLARE_API_TOKEN: 'cf-test' })
  delete process.env.CLOUDFLARE_ZONE_ID

  let script = ''
  const driver = {
    name: 'hetzner',
    findComputeTargets: async () => [{ id: '1', name: 'box', publicIp: '192.0.2.1' }],
    runRemoteDeploy: async (options: { commands: string[] }) => {
      script += options.commands.join('\n')
      return { success: true, instanceCount: 1, perInstance: [] }
    },
  }
  await renewRpxCertificates({ config: tsCloud, environment: 'production', driver: driver as never })

  expect(script).toMatch(/^wildcard '[^']+' '[^']+' 'cloudflare'$/m)
  expect(script).toContain('\nCLOUDFLARE_API_TOKEN=cf-test\n')
  expect(script).not.toContain('pk-test')
})
