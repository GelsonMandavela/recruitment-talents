const githubPagesHost = () =>
  typeof window !== 'undefined' && window.location.hostname.endsWith('.github.io')

export async function apiRequest(path, options = {}) {
  if (githubPagesHost()) {
    throw new Error(
      'O GitHub Pages só publica a interface estática. Abra a aplicação no domínio do serviço Render para usar vagas e contas.',
    )
  }

  const response = await fetch(path, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
    credentials: 'same-origin',
  })

  if (!response.headers.get('content-type')?.includes('application/json')) {
    const message = response.status === 405
      ? 'A API não está disponível nesta publicação (HTTP 405). Abra a aplicação no domínio que também serve o servidor Node.js.'
      : `A API devolveu uma resposta inválida (HTTP ${response.status}).`
    throw new Error(message)
  }

  let payload
  try {
    payload = await response.json()
  } catch {
    throw new Error(`A API devolveu JSON inválido (HTTP ${response.status}).`)
  }

  if (!response.ok) {
    const error = new Error(payload.error || 'Não foi possível concluir a operação.')
    error.status = response.status
    throw error
  }

  return payload
}
