import { useQuery } from '@tanstack/react-query'
import { ApiError, getApiJson } from '../../services/api-client'

export interface SystemStatus {
  name: string
  version: string
  authentication: 'email-otp'
}

const versionPattern = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]{1,40})?$/

export async function getSystemStatus(signal?: AbortSignal): Promise<SystemStatus> {
  const value = await getApiJson('/api/v1/system/status', signal)
  if (typeof value !== 'object' || value === null || !('name' in value) ||
      typeof value.name !== 'string' || value.name.length > 200 ||
      !('version' in value) || typeof value.version !== 'string' || !versionPattern.test(value.version) ||
      !('authentication' in value) || value.authentication !== 'email-otp') {
    throw new ApiError('The API returned an unexpected response.')
  }
  return { name: value.name, version: value.version, authentication: value.authentication }
}

export function useSystemStatus() {
  return useQuery({ queryKey: ['system', 'status'], queryFn: ({ signal }) => getSystemStatus(signal) })
}
