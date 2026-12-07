import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { readFileSync } from 'node:fs'
import { Agent } from 'node:https'
import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

// Runs only in Vite's local Node process, never in the client bundle.
function developmentCertificate(env: Record<string, string>) {
  let certificatePath = env.HRMS_DEV_CERT_PATH
  let passphrase = env.HRMS_DEV_CERT_PASSWORD
  if (!certificatePath || !passphrase) {
    try {
      const project = fileURLToPath(new URL('../employee-hrms-api/src/HRMS.Api/HRMS.Api.csproj', import.meta.url))
      const output = execFileSync('dotnet', ['user-secrets', 'list', '--project', project], {
        encoding: 'utf8', windowsHide: true, timeout: 10_000,
        stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 256 * 1024,
      })
      for (const line of output.split(/\r?\n/)) {
        const match = /^Kestrel:Certificates:Default:(Path|Password) = (.*)$/.exec(line)
        if (match?.[1] === 'Path' && !certificatePath) certificatePath = match[2]
        if (match?.[1] === 'Password' && !passphrase) passphrase = match[2]
      }
    } catch {
      // Child-process errors can contain captured stdout with secrets. Never rethrow them.
      throw new Error('Unable to load development HTTPS certificate settings from the API User Secrets. Check the .NET SDK and local API project. Secret values are withheld.')
    }
  }
  if (!certificatePath || !passphrase) {
    throw new Error('Development HTTPS requires Kestrel:Certificates:Default:Path and Password in the API User Secrets. Secret values are withheld.')
  }
  const caPath = env.HRMS_DEV_CERT_CA_PATH ?? join(dirname(certificatePath), 'devcert.pem')
  try {
    return { https: { pfx: readFileSync(certificatePath), passphrase }, agent: new Agent({ ca: readFileSync(caPath) }) }
  } catch {
    throw new Error('The local HTTPS certificate or public devcert.pem is unavailable. Check the configured certificate paths. Secret values are withheld.')
  }
}

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const mockBrowserTests = mode === 'testing'
  const needsHttps = command === 'serve' && !mockBrowserTests && process.env.VITEST !== 'true'
  let https: { pfx: Buffer; passphrase: string } | undefined
  let agent: Agent | undefined
  if (needsHttps) {
    const certificate = developmentCertificate(env)
    https = certificate.https
    agent = certificate.agent
  }
  const proxy = { target: env.API_PROXY_TARGET ?? 'https://localhost:7080', changeOrigin: false, secure: true, agent }
  return {
    plugins: [react(), tailwindcss()],
    server: {
      host: mockBrowserTests ? '127.0.0.1' : 'localhost',
      port: 5173,
      strictPort: true,
      https,
      proxy: {
        '/api': proxy,
        '/health': proxy,
      },
    },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: ['./tests/setup.ts'],
      include: ['src/**/*.test.{ts,tsx}'],
      restoreMocks: true,
    },
  }
})
