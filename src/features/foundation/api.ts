import { useQuery } from '@tanstack/react-query'
import { ApiError, getApiJson } from '../../services/api-client'

export interface SystemStatus {
  name: string
  phase: 9
  authentication: 'email-otp'
}

export async function getSystemStatus(signal?: AbortSignal): Promise<SystemStatus> {
  const value = await getApiJson('/api/v1/system/status', signal)
  if (typeof value !== 'object' || value === null || !('name' in value) ||
      typeof value.name !== 'string' || value.name.length > 200 ||
      !('phase' in value) || value.phase !== 9 ||
      !('authentication' in value) || value.authentication !== 'email-otp') {
    throw new ApiError('The API returned an unexpected response.')
  }
  return { name: value.name, phase: value.phase, authentication: value.authentication }
}

export function useSystemStatus() {
  return useQuery({ queryKey: ['system', 'status'], queryFn: ({ signal }) => getSystemStatus(signal) })
}
