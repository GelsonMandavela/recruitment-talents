import { apiRequest } from './apiService'

const jsonOptions = (method, cliente) => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(cliente),
});

export const clientService = () => apiRequest('/api/clientes');
export const criarCliente = (cliente) => apiRequest('/api/clientes', jsonOptions('POST', cliente));
export const atualizarCliente = (id, cliente) =>
  apiRequest(`/api/clientes/${id}`, jsonOptions('PUT', cliente));
export const removerCliente = (id) => apiRequest(`/api/clientes/${id}`, { method: 'DELETE' });
