PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS tenants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nome TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  criado_em TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS clientes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id INTEGER REFERENCES tenants(id),
  nome TEXT NOT NULL,
  tel TEXT NOT NULL,
  endereco TEXT NOT NULL,
  email TEXT NOT NULL,
  criado_em TEXT NOT NULL,
  atualizado_em TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS utilizadores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  senha_hash BLOB NOT NULL,
  senha_salt BLOB NOT NULL,
  codigo_recuperacao_hash TEXT NOT NULL,
  criado_em TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tenant_memberships (
  utilizador_id INTEGER NOT NULL REFERENCES utilizadores(id) ON DELETE CASCADE,
  tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN (
    'tenant_admin', 'hr_manager', 'recruiter', 'department_manager', 'employee', 'client_external'
  )),
  criado_em TEXT NOT NULL,
  PRIMARY KEY (utilizador_id, tenant_id)
);

CREATE TABLE IF NOT EXISTS sessoes (
  token_hash TEXT PRIMARY KEY,
  utilizador_id INTEGER NOT NULL REFERENCES utilizadores(id) ON DELETE CASCADE,
  tenant_id INTEGER REFERENCES tenants(id),
  expira_em TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS vagas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id INTEGER REFERENCES tenants(id),
  utilizador_id INTEGER NOT NULL REFERENCES utilizadores(id) ON DELETE CASCADE,
  titulo TEXT NOT NULL,
  empresa TEXT NOT NULL,
  localizacao TEXT NOT NULL,
  tipo TEXT NOT NULL,
  categoria TEXT NOT NULL,
  descricao TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta', 'fechada')),
  criada_em TEXT NOT NULL,
  atualizada_em TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_vagas_status_criada_em
  ON vagas (status, criada_em DESC);
CREATE INDEX IF NOT EXISTS idx_vagas_utilizador_id
  ON vagas (utilizador_id);
CREATE TABLE IF NOT EXISTS perfis_candidatos (
  utilizador_id INTEGER PRIMARY KEY REFERENCES utilizadores(id) ON DELETE CASCADE,
  nome TEXT NOT NULL,
  telefone TEXT NOT NULL,
  localizacao TEXT NOT NULL,
  area_profissional TEXT NOT NULL,
  resumo TEXT NOT NULL DEFAULT '',
  curriculo_nome TEXT,
  curriculo_tipo TEXT,
  curriculo_dados BLOB,
  atualizado_em TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS candidaturas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  utilizador_id INTEGER NOT NULL REFERENCES utilizadores(id) ON DELETE CASCADE,
  vaga_id INTEGER NOT NULL REFERENCES vagas(id) ON DELETE CASCADE,
  estado TEXT NOT NULL DEFAULT 'em_analise'
    CHECK (estado IN ('em_analise', 'entrevista', 'rejeitado', 'contratado')),
  criada_em TEXT NOT NULL,
  UNIQUE (utilizador_id, vaga_id)
);

CREATE INDEX IF NOT EXISTS idx_candidaturas_utilizador
  ON candidaturas (utilizador_id, criada_em DESC);

CREATE TABLE IF NOT EXISTS vagas_guardadas (
  utilizador_id INTEGER NOT NULL REFERENCES utilizadores(id) ON DELETE CASCADE,
  vaga_id INTEGER NOT NULL REFERENCES vagas(id) ON DELETE CASCADE,
  criada_em TEXT NOT NULL,
  PRIMARY KEY (utilizador_id, vaga_id)
);
