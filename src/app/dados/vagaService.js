async function request(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
    credentials: 'same-origin',
  });
  const payload = await response.json();

  if (!response.ok) {
    const error = new Error(payload.error || 'Não foi possível concluir a operação.');
    error.status = response.status;
    throw error;
  }

  return payload;
}

export const listarVagasPublicadas = () => request('/api/vagas');
export const listarVagasRH = () => request('/api/rh/vagas');

export const publicarVaga = (vaga) => request('/api/rh/vagas', {
  method: 'POST',
  body: JSON.stringify(vaga),
});

export const atualizarEstadoVaga = (id, status) => request(`/api/rh/vagas/${id}`, {
  method: 'PATCH',
  body: JSON.stringify({ status }),
});
