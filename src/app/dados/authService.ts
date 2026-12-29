import { apiRequest } from './apiService'

export type TenantRole =
  | 'tenant_admin'
  | 'hr_manager'
  | 'recruiter'
  | 'department_manager'
  | 'employee'
  | 'client_external'

export interface TenantMembership {
  id: number
  name: string
  slug: string
  role: TenantRole
}

export interface AuthUser {
  id: number
  email: string
  role: 'rh' | 'candidato'
  tenantId: number | null
  tenantRole: TenantRole | null
  tenants: TenantMembership[]
}

export interface OrganizationMember {
  id: number
  email: string
  role: TenantRole
  criadoEm?: string
}

interface RegisterResponse {
  id: number
  email: string
  recoveryCode: string
}

interface TenantSelectionResponse {
  tenantId: number
  tenantRole: TenantRole
  role: AuthUser['role']
}

const post = <T>(path: string, body: Record<string, unknown>): Promise<T> =>
  apiRequest<T>(path, {
  method: 'POST',
  body: JSON.stringify(body),
});

export const registarUtilizador = (
  email: string,
  password: string,
): Promise<RegisterResponse> =>
  post<RegisterResponse>('/api/auth/register', { email, password })

export const iniciarSessao = (email: string, password: string): Promise<AuthUser> =>
  post<AuthUser>('/api/auth/login', { email, password })

export const utilizadorAtual = (): Promise<AuthUser> =>
  apiRequest<AuthUser>('/api/auth/me')

export const selecionarOrganizacao = (
  tenantId: number,
): Promise<TenantSelectionResponse> =>
  post<TenantSelectionResponse>('/api/auth/tenant', { tenantId })

export const criarOrganizacao = (name: string): Promise<TenantMembership> =>
  post<TenantMembership>('/api/tenants', { name })

export const listarMembrosOrganizacao = (): Promise<OrganizationMember[]> =>
  apiRequest<OrganizationMember[]>('/api/tenant/members')

export const adicionarMembroOrganizacao = (
  email: string,
  role: Extract<TenantRole, 'tenant_admin' | 'hr_manager' | 'recruiter'>,
): Promise<OrganizationMember> =>
  post<OrganizationMember>('/api/tenant/members', { email, role })

export const terminarSessao = (): Promise<{ terminado: boolean }> =>
  post<{ terminado: boolean }>('/api/auth/logout', {})

export const redefinirSenha = (
  email: string,
  recoveryCode: string,
  password: string,
): Promise<{ redefinida: boolean }> =>
  post<{ redefinida: boolean }>('/api/auth/reset-password', { email, recoveryCode, password })
