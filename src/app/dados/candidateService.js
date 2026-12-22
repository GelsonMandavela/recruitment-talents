import { apiRequest } from './authService';

export const obterDashboardCandidato = () => apiRequest('/api/candidato/dashboard');

export const guardarPerfilCandidato = (profile) => apiRequest('/api/candidato/perfil', {
  method: 'PUT',
  body: JSON.stringify(profile),
});

export const candidatarVaga = (id) => apiRequest(`/api/candidato/vagas/${id}/candidaturas`, {
  method: 'POST',
  body: JSON.stringify({}),
});

export const guardarVaga = (id) => apiRequest(`/api/candidato/vagas/${id}/favoritos`, {
  method: 'POST',
  body: JSON.stringify({}),
});

export const removerVagaGuardada = (id) => apiRequest(`/api/candidato/vagas/${id}/favoritos`, {
  method: 'DELETE',
});
