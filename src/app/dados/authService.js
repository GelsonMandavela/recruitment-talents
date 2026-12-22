export async function apiRequest(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
    credentials: 'same-origin',
  });
  if (!response.headers.get('content-type')?.includes('application/json')) {
    const message = response.status === 405
      ? 'A API não está disponível nesta publicação (HTTP 405). Abra a aplicação no domínio que também serve o servidor Node.js.'
      : `A API devolveu uma resposta inválida (HTTP ${response.status}).`;
    throw new Error(message);
  }
  const payload = await response.json();

  if (!response.ok) {
    const error = new Error(payload.error || 'Não foi possível concluir a operação.');
    error.status = response.status;
    throw error;
  }

  return payload;
}

const post = (path, body) => apiRequest(path, {
  method: 'POST',
  body: JSON.stringify(body),
});

export const registarUtilizador = (email, password) =>
  post('/api/auth/register', { email, password });

export const iniciarSessao = (email, password) =>
  post('/api/auth/login', { email, password });

export const utilizadorAtual = () => apiRequest('/api/auth/me');

export const terminarSessao = () => post('/api/auth/logout', {});

export const redefinirSenha = (email, recoveryCode, password) =>
  post('/api/auth/reset-password', { email, recoveryCode, password });
