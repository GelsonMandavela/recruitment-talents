import { apiRequest } from './apiService'

export const listarVagasPublicadas = () => apiRequest('/api/vagas');
export const listarVagasRH = () => apiRequest('/api/rh/vagas');

export const publicarVaga = (vaga) => apiRequest('/api/rh/vagas', {
  method: 'POST',
  body: JSON.stringify(vaga),
});

export const atualizarEstadoVaga = (id, status) => apiRequest(`/api/rh/vagas/${id}`, {
  method: 'PATCH',
  body: JSON.stringify({ status }),
});
