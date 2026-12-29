export class ApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

const githubPagesHost = (): boolean =>
  typeof window !== 'undefined' && window.location.hostname.endsWith('.github.io')

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  if (githubPagesHost()) {
    throw new Error(
      'O GitHub Pages só publica a interface estática. Abra a aplicação no domínio do serviço Render para usar vagas e contas.',
    )
  }

  const headers = new Headers(options.headers)
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  const response = await fetch(path, {
    ...options,
    headers,
    credentials: 'same-origin',
  })

  if (!response.headers.get('content-type')?.includes('application/json')) {
    const message = response.status === 405
      ? 'A API não está disponível nesta publicação (HTTP 405). Abra a aplicação no domínio que também serve o servidor Node.js.'
      : `A API devolveu uma resposta inválida (HTTP ${response.status}).`
    throw new Error(message)
  }

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    throw new Error(`A API devolveu JSON inválido (HTTP ${response.status}).`)
  }

  if (!response.ok) {
    const message = isRecord(payload) && typeof payload.error === 'string' && payload.error
      ? payload.error
      : 'Não foi possível concluir a operação.'
    throw new ApiError(message, response.status)
  }

  return payload as T
}
