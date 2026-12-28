import { apiRequest } from './apiService'

const post = (path, body) => apiRequest(path, {
  method: 'POST',
  body: JSON.stringify(body),
});

export const registarUtilizador = (email, password) =>
  post('/api/auth/register', { email, password });

export const iniciarSessao = (email, password) =>
  post('/api/auth/login', { email, password });

export const utilizadorAtual = () => apiRequest('/api/auth/me');

export const selecionarOrganizacao = (tenantId) =>
  post('/api/auth/tenant', { tenantId });

export const criarOrganizacao = (name) =>
  post('/api/tenants', { name });

export const listarMembrosOrganizacao = () => apiRequest('/api/tenant/members');

export const adicionarMembroOrganizacao = (email, role) =>
  post('/api/tenant/members', { email, role });

export const terminarSessao = () => post('/api/auth/logout', {});

export const redefinirSenha = (email, recoveryCode, password) =>
  post('/api/auth/reset-password', { email, recoveryCode, password });
