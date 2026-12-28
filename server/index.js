import { Buffer } from 'node:buffer';
import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, resolve, sep } from 'node:path';
import process from 'node:process';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';
import pg from 'pg';

const { Pool } = pg;
const port = Number(process.env.PORT || process.env.API_PORT || 3001);
const databasePath = resolve(process.env.SQLITE_DB_PATH || 'SQLITEDB/talents_connection.sqlite');
const maxRequestBytes = 7 * 1024 * 1024;
const maxResumeBytes = 3 * 1024 * 1024;
const usePostgres = Boolean(process.env.DATABASE_URL);
const defaultTenant = { name: 'Talents Connection', slug: 'talents-connection' };
const frontendDirectory = resolve('dist');
const hrEmails = new Set(
  (process.env.HR_EMAILS || '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean),
);

if (process.env.NODE_ENV === 'production' && !usePostgres) {
  throw new Error('DATABASE_URL é obrigatório em produção; SQLite não é persistente no Render.');
}

function validarPerfilCandidato(value) {
  const profile = {
    nome: typeof value.nome === 'string' ? value.nome.trim() : '',
    telefone: typeof value.telefone === 'string' ? value.telefone.trim() : '',
    localizacao: typeof value.localizacao === 'string' ? value.localizacao.trim() : '',
    area_profissional: typeof value.areaProfissional === 'string'
      ? value.areaProfissional.trim()
      : '',
    resumo: typeof value.resumo === 'string' ? value.resumo.trim() : '',
  };
  const limits = { nome: 120, telefone: 40, localizacao: 120, area_profissional: 100, resumo: 600 };
  if (Object.entries(profile).some(([field, item]) =>
    item.length > limits[field] || (field !== 'resumo' && !item))) {
    throw new HttpError(400, 'Preencha os campos obrigatórios do perfil e respeite os limites indicados.');
  }

  let resume = null;
  if (value.curriculo !== undefined && value.curriculo !== null) {
    if (typeof value.curriculo !== 'object' || Array.isArray(value.curriculo)) {
      throw new HttpError(400, 'Os dados do currículo são inválidos.');
    }
    const { nome, tipo, dados } = value.curriculo;
    const extension = typeof nome === 'string' ? nome.toLowerCase().split('.').pop() : '';
    const supportedTypes = {
      pdf: 'application/pdf',
      doc: 'application/msword',
      docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    };
    if (!supportedTypes[extension] || tipo !== supportedTypes[extension] ||
      typeof dados !== 'string' || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(dados)) {
      throw new HttpError(400, 'O currículo deve ser um ficheiro PDF, DOC ou DOCX válido.');
    }
    const bytes = Buffer.from(dados, 'base64');
    if (bytes.length === 0 || bytes.length > maxResumeBytes) {
      throw new HttpError(400, 'O currículo deve ter no máximo 3 MB.');
    }
    resume = {
      nome: nome.replace(/[\\/\r\n"]/g, '_').slice(0, 180),
      tipo,
      dados: bytes,
    };
  }

  return { ...profile, resume };
}

const database = usePostgres
  ? new Pool({ connectionString: process.env.DATABASE_URL, max: 10 })
  : (() => {
    mkdirSync(dirname(databasePath), { recursive: true });
    return new DatabaseSync(databasePath);
  })();
const scrypt = promisify(scryptCallback);

async function initializeDatabase() {
  if (usePostgres) {
    await database.query(readFileSync(resolve('postgreDB/schema.sql'), 'utf8'));
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        'ALTER TABLE clientes ADD COLUMN IF NOT EXISTS tenant_id INTEGER REFERENCES tenants(id)',
      );
      await client.query(
        'ALTER TABLE sessoes ADD COLUMN IF NOT EXISTS tenant_id INTEGER REFERENCES tenants(id)',
      );
      await client.query(
        'ALTER TABLE vagas ADD COLUMN IF NOT EXISTS tenant_id INTEGER REFERENCES tenants(id)',
      );
      const tenantResult = await client.query(
        `INSERT INTO tenants (nome, slug, criado_em) VALUES ($1, $2, $3)
         ON CONFLICT (slug) DO NOTHING RETURNING id`,
        [defaultTenant.name, defaultTenant.slug, new Date().toISOString()],
      );
      const tenantId = tenantResult.rows[0]?.id ??
        (await client.query('SELECT id FROM tenants WHERE slug = $1', [defaultTenant.slug])).rows[0].id;

      await client.query('UPDATE clientes SET tenant_id = $1 WHERE tenant_id IS NULL', [tenantId]);
      await client.query('UPDATE vagas SET tenant_id = $1 WHERE tenant_id IS NULL', [tenantId]);
      for (const email of hrEmails) {
        const users = await client.query(
          'SELECT id FROM utilizadores WHERE lower(email) = $1',
          [email],
        );
        for (const user of users.rows) {
          await client.query(
            `INSERT INTO tenant_memberships (utilizador_id, tenant_id, role, criado_em)
             VALUES ($1, $2, 'tenant_admin', $3) ON CONFLICT DO NOTHING`,
            [user.id, tenantId, new Date().toISOString()],
          );
        }
      }
      await client.query(
        `UPDATE sessoes s SET tenant_id = m.tenant_id
         FROM tenant_memberships m
         WHERE s.utilizador_id = m.utilizador_id AND s.tenant_id IS NULL
           AND m.tenant_id = $1`,
        [tenantId],
      );
      await client.query(
        'ALTER TABLE clientes ALTER COLUMN tenant_id SET NOT NULL',
      );
      await client.query(
        'ALTER TABLE vagas ALTER COLUMN tenant_id SET NOT NULL',
      );
      await client.query(
        'CREATE INDEX IF NOT EXISTS idx_clientes_tenant_id ON clientes (tenant_id)',
      );
      await client.query(
        'CREATE INDEX IF NOT EXISTS idx_vagas_tenant_status_criada_em ON vagas (tenant_id, status, criada_em DESC)',
      );
      await client.query(
        'CREATE INDEX IF NOT EXISTS idx_tenant_memberships_tenant_role ON tenant_memberships (tenant_id, role)',
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    return;
  }

  database.exec(readFileSync(resolve('SQLITEDB/schema.sql'), 'utf8'));
  database.exec('BEGIN IMMEDIATE');
  try {
    const tableColumns = (table) =>
      new Set(database.prepare(`PRAGMA table_info(${table})`).all().map(({ name }) => name));
    for (const table of ['clientes', 'sessoes', 'vagas']) {
      if (!tableColumns(table).has('tenant_id')) {
        database.exec(`ALTER TABLE ${table} ADD COLUMN tenant_id INTEGER REFERENCES tenants(id)`);
      }
    }
    database.prepare(
      'INSERT OR IGNORE INTO tenants (nome, slug, criado_em) VALUES (?, ?, ?)',
    ).run(defaultTenant.name, defaultTenant.slug, new Date().toISOString());
    const tenantId = database.prepare('SELECT id FROM tenants WHERE slug = ?').get(defaultTenant.slug).id;

    database.prepare('UPDATE clientes SET tenant_id = ? WHERE tenant_id IS NULL').run(tenantId);
    database.prepare('UPDATE vagas SET tenant_id = ? WHERE tenant_id IS NULL').run(tenantId);
    for (const email of hrEmails) {
      const users = database.prepare(
        'SELECT id FROM utilizadores WHERE lower(email) = ?',
      ).all(email);
      for (const user of users) {
        database.prepare(
          `INSERT OR IGNORE INTO tenant_memberships (utilizador_id, tenant_id, role, criado_em)
           VALUES (?, ?, 'tenant_admin', ?)`,
        ).run(user.id, tenantId, new Date().toISOString());
      }
    }
    database.prepare(
      `UPDATE sessoes SET tenant_id = ?
       WHERE tenant_id IS NULL AND utilizador_id IN (
         SELECT utilizador_id FROM tenant_memberships WHERE tenant_id = ?
       )`,
    ).run(tenantId, tenantId);
    database.exec(`
      CREATE INDEX IF NOT EXISTS idx_clientes_tenant_id ON clientes (tenant_id);
      CREATE INDEX IF NOT EXISTS idx_vagas_tenant_status_criada_em
        ON vagas (tenant_id, status, criada_em DESC);
      CREATE INDEX IF NOT EXISTS idx_tenant_memberships_tenant_role
        ON tenant_memberships (tenant_id, role);
    `);
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
}

function prepare(sql) {
  if (usePostgres) {
    let parameterIndex = 0;
    const postgresSql = sql.replace(/\?/g, () => `$${++parameterIndex}`);
    return {
      async get(...values) {
        const result = await database.query(postgresSql, values);
        return result.rows[0];
      },
      async all(...values) {
        const result = await database.query(postgresSql, values);
        return result.rows;
      },
      async run(...values) {
        const result = await database.query(postgresSql, values);
        return {
          changes: result.rowCount,
          lastInsertRowid: result.rows[0]?.id,
        };
      },
    };
  }

  const statement = database.prepare(sql);
  return {
    get: (...values) => statement.get(...values),
    all: (...values) => statement.all(...values),
    run: (...values) => statement.run(...values),
  };
}

await initializeDatabase();

const toCliente = (row) => ({
  id: row.id,
  nome: row.nome,
  tel: row.tel,
  endereco: row.endereco,
  email: row.email,
  criadoEm: row.criado_em,
  atualizadoEm: row.atualizado_em,
});

const toVaga = (row) => ({
  id: row.id,
  titulo: row.titulo,
  empresa: row.empresa,
  localizacao: row.localizacao,
  tipo: row.tipo,
  categoria: row.categoria,
  descricao: row.descricao,
  status: row.status,
  criadaEm: row.criada_em,
  atualizadaEm: row.atualizada_em,
});

const sendJson = (response, status, payload) => {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(payload));
};

function serveFrontend(pathname, method, response) {
  if (process.env.NODE_ENV !== 'production' || !['GET', 'HEAD'].includes(method)) {
    return false;
  }

  let requestedPath;
  try {
    requestedPath = resolve(frontendDirectory, `.${decodeURIComponent(pathname)}`);
  } catch {
    return false;
  }
  if (requestedPath !== frontendDirectory && !requestedPath.startsWith(`${frontendDirectory}${sep}`)) {
    return false;
  }

  let filePath = requestedPath;
  if (!existsSync(filePath) || !statSync(filePath).isFile()) {
    if (extname(pathname)) return false;
    filePath = resolve(frontendDirectory, 'index.html');
  }
  if (!existsSync(filePath)) return false;

  const contentTypes = {
    '.css': 'text/css; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.ico': 'image/x-icon',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.webp': 'image/webp',
    '.woff2': 'font/woff2',
  };
  response.writeHead(200, {
    'Content-Type': contentTypes[extname(filePath)] || 'application/octet-stream',
  });
  if (method === 'HEAD') {
    response.end();
  } else {
    const stream = createReadStream(filePath);
    stream.on('error', () => {
      if (response.headersSent) response.destroy();
      else sendJson(response, 500, { error: 'Não foi possível carregar a página.' });
    });
    stream.pipe(response);
  }
  return true;
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function readJson(request) {
  let body = '';
  for await (const chunk of request) {
    body += chunk;
    if (Buffer.byteLength(body) > maxRequestBytes) {
      request.resume();
      throw new HttpError(413, 'O pedido excede o tamanho permitido.');
    }
  }

  try {
    return JSON.parse(body);
  } catch {
    throw new HttpError(400, 'O corpo do pedido não contém JSON válido.');
  }
}

async function readJsonObject(request) {
  if (!request.headers['content-type']?.includes('application/json')) {
    throw new HttpError(415, 'O pedido deve usar application/json.');
  }
  const body = await readJson(request);
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Os dados enviados são inválidos.');
  }
  return body;
}

function validarCliente(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new HttpError(400, 'Os dados do cliente são inválidos.');
  }

  const cliente = {
    nome: typeof value.nome === 'string' ? value.nome.trim() : '',
    tel: typeof value.tel === 'string' ? value.tel.trim() : '',
    endereco: typeof value.endereco === 'string' ? value.endereco.trim() : '',
    email: typeof value.email === 'string' ? value.email.trim() : '',
  };

  if (Object.values(cliente).some((field) => !field)) {
    throw new HttpError(400, 'Preencha todos os campos do cliente.');
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cliente.email)) {
    throw new HttpError(400, 'O endereço de e-mail é inválido.');
  }

  return cliente;
}

function validarVaga(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new HttpError(400, 'Os dados da vaga são inválidos.');
  }

  const vaga = {
    titulo: typeof value.titulo === 'string' ? value.titulo.trim() : '',
    empresa: typeof value.empresa === 'string' ? value.empresa.trim() : '',
    localizacao: typeof value.localizacao === 'string' ? value.localizacao.trim() : '',
    tipo: typeof value.tipo === 'string' ? value.tipo.trim() : '',
    categoria: typeof value.categoria === 'string' ? value.categoria.trim() : '',
    descricao: typeof value.descricao === 'string' ? value.descricao.trim() : '',
  };
  const limits = {
    titulo: 120,
    empresa: 160,
    localizacao: 120,
    tipo: 60,
    categoria: 80,
    descricao: 5000,
  };

  if (Object.entries(limits).some(([field, limit]) => vaga[field].length > limit)) {
    throw new HttpError(400, 'Um ou mais campos da vaga excedem o tamanho permitido.');
  }
  if (Object.entries(vaga).some(([field, value]) => field !== 'descricao' && !value)) {
    throw new HttpError(400, 'Preencha todos os campos obrigatórios da vaga.');
  }

  return vaga;
}

const selectCliente = prepare('SELECT * FROM clientes WHERE id = ? AND tenant_id = ?');
const selectClientes = prepare('SELECT * FROM clientes WHERE tenant_id = ? ORDER BY id DESC');
const insertCliente = prepare(`
  INSERT INTO clientes (tenant_id, nome, tel, endereco, email, criado_em, atualizado_em)
  VALUES (?, ?, ?, ?, ?, ?, ?)
  RETURNING id
`);
const updateCliente = prepare(`
  UPDATE clientes
  SET nome = ?, tel = ?, endereco = ?, email = ?, atualizado_em = ?
  WHERE id = ? AND tenant_id = ?
`);
const deleteCliente = prepare('DELETE FROM clientes WHERE id = ? AND tenant_id = ?');
const selectUserByEmail = prepare('SELECT * FROM utilizadores WHERE lower(email) = ?');
const insertUser = prepare(`
  INSERT INTO utilizadores (email, senha_hash, senha_salt, codigo_recuperacao_hash, criado_em)
  VALUES (?, ?, ?, ?, ?)
  RETURNING id
`);
const insertTenant = prepare(`
  INSERT INTO tenants (nome, slug, criado_em) VALUES (?, ?, ?)
  ON CONFLICT (slug) DO NOTHING
  RETURNING id
`);
const selectTenantBySlug = prepare('SELECT id FROM tenants WHERE slug = ?');
const selectTenantMemberships = prepare(`
  SELECT t.id, t.nome AS name, t.slug, m.role
  FROM tenant_memberships m JOIN tenants t ON t.id = m.tenant_id
  WHERE m.utilizador_id = ? ORDER BY t.nome, t.id
`);
const selectTenantMembership = prepare(`
  SELECT t.id, t.nome AS name, t.slug, m.role
  FROM tenant_memberships m JOIN tenants t ON t.id = m.tenant_id
  WHERE m.utilizador_id = ? AND m.tenant_id = ?
`);
const insertTenantMembership = prepare(`
  INSERT INTO tenant_memberships (utilizador_id, tenant_id, role, criado_em)
  VALUES (?, ?, ?, ?)
  ON CONFLICT (utilizador_id, tenant_id) DO NOTHING
`);
const selectTenantMembers = prepare(`
  SELECT u.id, u.email, m.role, m.criado_em AS criadoEm
  FROM tenant_memberships m JOIN utilizadores u ON u.id = m.utilizador_id
  WHERE m.tenant_id = ? ORDER BY m.role, u.email
`);
const updateSessionTenant = prepare(
  'UPDATE sessoes SET tenant_id = ? WHERE token_hash = ?',
);
const updateUserPassword = prepare(`
  UPDATE utilizadores
  SET senha_hash = ?, senha_salt = ?, codigo_recuperacao_hash = ''
  WHERE id = ?
`);
const insertSession = prepare(`
  INSERT INTO sessoes (token_hash, utilizador_id, tenant_id, expira_em) VALUES (?, ?, ?, ?)
`);
const selectSessionUser = prepare(`
  SELECT u.id, u.email, s.tenant_id
  FROM sessoes s JOIN utilizadores u ON u.id = s.utilizador_id
  WHERE s.token_hash = ? AND s.expira_em > ?
`);
const deleteSession = prepare('DELETE FROM sessoes WHERE token_hash = ?');
const deleteUserSessions = prepare('DELETE FROM sessoes WHERE utilizador_id = ?');
const selectVagasPublicadas = prepare(`
  SELECT * FROM vagas WHERE status = 'aberta' ORDER BY criada_em DESC, id DESC
`);
const selectPerfilCandidato = prepare('SELECT * FROM perfis_candidatos WHERE utilizador_id = ?');
const savePerfilCandidato = prepare(`
  INSERT INTO perfis_candidatos (
    utilizador_id, nome, telefone, localizacao, area_profissional, resumo,
    curriculo_nome, curriculo_tipo, curriculo_dados, atualizado_em
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT (utilizador_id) DO UPDATE SET
    nome = excluded.nome,
    telefone = excluded.telefone,
    localizacao = excluded.localizacao,
    area_profissional = excluded.area_profissional,
    resumo = excluded.resumo,
    curriculo_nome = COALESCE(excluded.curriculo_nome, perfis_candidatos.curriculo_nome),
    curriculo_tipo = COALESCE(excluded.curriculo_tipo, perfis_candidatos.curriculo_tipo),
    curriculo_dados = COALESCE(excluded.curriculo_dados, perfis_candidatos.curriculo_dados),
    atualizado_em = excluded.atualizado_em
`);
const selectCandidaturas = prepare(`
  SELECT c.estado, c.criada_em, v.id AS vaga_id, v.titulo, v.empresa, v.localizacao
  FROM candidaturas c JOIN vagas v ON v.id = c.vaga_id
  WHERE c.utilizador_id = ? ORDER BY c.criada_em DESC
`);
const selectVagasGuardadas = prepare(`
  SELECT g.criada_em, v.id, v.titulo, v.empresa, v.localizacao, v.status
  FROM vagas_guardadas g JOIN vagas v ON v.id = g.vaga_id
  WHERE g.utilizador_id = ? ORDER BY g.criada_em DESC
`);
const selectVagasCandidato = prepare(`
  SELECT v.*,
    EXISTS (SELECT 1 FROM vagas_guardadas g
      WHERE g.vaga_id = v.id AND g.utilizador_id = ?) AS guardada,
    EXISTS (SELECT 1 FROM candidaturas c
      WHERE c.vaga_id = v.id AND c.utilizador_id = ?) AS candidatura
  FROM vagas v WHERE v.status = 'aberta' ORDER BY v.criada_em DESC, v.id DESC
`);
const selectVagaAberta = prepare("SELECT id FROM vagas WHERE id = ? AND status = 'aberta'");
const insertCandidatura = prepare(`
  INSERT INTO candidaturas (utilizador_id, vaga_id, criada_em)
  VALUES (?, ?, ?) ON CONFLICT (utilizador_id, vaga_id) DO NOTHING
`);
const insertVagaGuardada = prepare(`
  INSERT INTO vagas_guardadas (utilizador_id, vaga_id, criada_em)
  VALUES (?, ?, ?) ON CONFLICT (utilizador_id, vaga_id) DO NOTHING
`);
const deleteVagaGuardada = prepare(
  'DELETE FROM vagas_guardadas WHERE utilizador_id = ? AND vaga_id = ?',
);
const selectCurriculo = prepare(`
  SELECT curriculo_nome, curriculo_tipo, curriculo_dados
  FROM perfis_candidatos WHERE utilizador_id = ?
`);
const selectVagasDoRH = prepare(`
  SELECT * FROM vagas WHERE tenant_id = ? ORDER BY criada_em DESC, id DESC
`);
const insertVaga = prepare(`
  INSERT INTO vagas (
    tenant_id, utilizador_id, titulo, empresa, localizacao, tipo, categoria, descricao, criada_em, atualizada_em
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  RETURNING id
`);
const selectVagaDoRH = prepare('SELECT * FROM vagas WHERE id = ? AND tenant_id = ?');
const updateEstadoVaga = prepare(`
  UPDATE vagas SET status = ?, atualizada_em = ? WHERE id = ? AND tenant_id = ?
`);
const selectTenantMemberByEmail = prepare(`
  SELECT id FROM utilizadores WHERE lower(email) = ?
`);
const isHrEmail = (email) => hrEmails.has(email.trim().toLowerCase());
const toPerfilCandidato = (row) => row ? ({
  nome: row.nome,
  telefone: row.telefone,
  localizacao: row.localizacao,
  areaProfissional: row.area_profissional,
  resumo: row.resumo,
  curriculoNome: row.curriculo_nome,
  atualizadoEm: row.atualizado_em,
}) : null;

const hashToken = (token) => createHash('sha256').update(token).digest('hex');
const sessionCookie = (token, maxAge) =>
  `dp_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`;

function readSessionToken(request) {
  const cookie = request.headers.cookie
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith('dp_session='));
  return cookie?.slice('dp_session='.length) || '';
}

function validarEmail(value) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpError(400, 'O endereço de e-mail é inválido.');
  }
  return email;
}

function validarSenha(value) {
  if (typeof value !== 'string' || value.length < 8 || Buffer.byteLength(value) > 128) {
    throw new HttpError(400, 'A senha deve ter entre 8 e 128 bytes.');
  }
  return value;
}

async function criarHashSenha(password, salt = randomBytes(16)) {
  return { hash: await scrypt(password, salt, 64), salt };
}

async function validarSenhaUtilizador(user, password) {
  const hash = await scrypt(password, user.senha_salt, 64);
  return timingSafeEqual(hash, user.senha_hash);
}

const recruitmentRoles = new Set(['tenant_admin', 'hr_manager', 'recruiter']);
const clientManagementRoles = new Set(['tenant_admin', 'hr_manager']);

async function authenticatedUser(request) {
  const token = readSessionToken(request);
  const user = token
    ? await selectSessionUser.get(hashToken(token), new Date().toISOString())
    : null;
  if (!user) return null;

  const memberships = await selectTenantMemberships.all(user.id);
  let activeMembership = memberships.find(
    (membership) => String(membership.id) === String(user.tenant_id),
  );
  if (!activeMembership && memberships.length > 0) {
    activeMembership = memberships[0];
    await updateSessionTenant.run(activeMembership.id, hashToken(token));
  }

  return {
    ...user,
    tenant_id: activeMembership?.id ?? null,
    tenantRole: activeMembership?.role ?? null,
    tenants: memberships,
    role: activeMembership && recruitmentRoles.has(activeMembership.role) ? 'rh' : 'candidato',
  };
}

function validarNomeOrganizacao(value) {
  const name = typeof value === 'string' ? value.trim() : '';
  if (name.length < 2 || name.length > 120) {
    throw new HttpError(400, 'O nome da organização deve ter entre 2 e 120 caracteres.');
  }
  const slug = name.normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  if (!slug) throw new HttpError(400, 'O nome da organização não é válido.');
  return { name, slug };
}

async function criarOrganizacao(name, userId, sessionTokenHash) {
  const { name: tenantName, slug } = validarNomeOrganizacao(name);
  const createdAt = new Date().toISOString();
  if (usePostgres) {
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const tenantResult = await client.query(
        'INSERT INTO tenants (nome, slug, criado_em) VALUES ($1, $2, $3) ON CONFLICT (slug) DO NOTHING RETURNING id',
        [tenantName, slug, createdAt],
      );
      const tenantId = tenantResult.rows[0]?.id;
      if (!tenantId) throw new HttpError(409, 'Já existe uma organização com esse nome.');
      await client.query(
        `INSERT INTO tenant_memberships (utilizador_id, tenant_id, role, criado_em)
         VALUES ($1, $2, 'tenant_admin', $3)`,
        [userId, tenantId, createdAt],
      );
      await client.query(
        'UPDATE sessoes SET tenant_id = $1 WHERE token_hash = $2',
        [tenantId, sessionTokenHash],
      );
      await client.query('COMMIT');
      return { id: tenantId, name: tenantName, slug, role: 'tenant_admin' };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  database.exec('BEGIN IMMEDIATE');
  try {
    const result = insertTenant.run(tenantName, slug, createdAt);
    if (!result.lastInsertRowid) {
      throw new HttpError(409, 'Já existe uma organização com esse nome.');
    }
    const tenantId = result.lastInsertRowid;
    insertTenantMembership.run(userId, tenantId, 'tenant_admin', createdAt);
    updateSessionTenant.run(tenantId, sessionTokenHash);
    database.exec('COMMIT');
    return { id: tenantId, name: tenantName, slug, role: 'tenant_admin' };
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
}

async function handleAuthRequest(request, response, url) {
  if (request.method === 'POST' && url.pathname === '/api/auth/register') {
    const body = await readJsonObject(request);
    const email = validarEmail(body.email);
    const password = validarSenha(body.password);
    const existing = await selectUserByEmail.get(email);
    if (existing) {
      throw new HttpError(409, 'Já existe uma conta com este e-mail.');
    }

    const { hash, salt } = await criarHashSenha(password);
    const recoveryCode = randomBytes(16).toString('hex');
    const result = await insertUser.run(
      email,
      hash,
      salt,
      hashToken(recoveryCode),
      new Date().toISOString(),
    );
    if (isHrEmail(email)) {
      const tenant = await selectTenantBySlug.get(defaultTenant.slug);
      if (tenant) {
        await insertTenantMembership.run(
          result.lastInsertRowid,
          tenant.id,
          'tenant_admin',
          new Date().toISOString(),
        );
      }
    }
    sendJson(response, 201, { email, recoveryCode, id: result.lastInsertRowid });
    return true;
  }

  if (request.method === 'POST' && url.pathname === '/api/auth/login') {
    const body = await readJsonObject(request);
    const email = validarEmail(body.email);
    const password = typeof body.password === 'string' ? body.password : '';
    const user = await selectUserByEmail.get(email);
    if (!user || Buffer.byteLength(password) > 128 ||
      !(await validarSenhaUtilizador(user, password))) {
      throw new HttpError(401, 'E-mail ou senha incorretos.');
    }

    if (isHrEmail(user.email)) {
      const tenant = await selectTenantBySlug.get(defaultTenant.slug);
      if (tenant) {
        await insertTenantMembership.run(
          user.id,
          tenant.id,
          'tenant_admin',
          new Date().toISOString(),
        );
      }
    }
    const memberships = await selectTenantMemberships.all(user.id);
    const activeMembership = memberships[0] ?? null;
    const token = randomBytes(32).toString('hex');
    const maxAge = 60 * 60 * 24 * 30;
    await insertSession.run(
      hashToken(token),
      user.id,
      activeMembership?.id ?? null,
      new Date(Date.now() + maxAge * 1000).toISOString(),
    );
    response.setHeader('Set-Cookie', sessionCookie(token, maxAge));
    sendJson(response, 200, {
      id: user.id,
      email: user.email,
      role: activeMembership && recruitmentRoles.has(activeMembership.role) ? 'rh' : 'candidato',
      tenantId: activeMembership?.id ?? null,
      tenantRole: activeMembership?.role ?? null,
      tenants: memberships,
    });
    return true;
  }

  if (request.method === 'GET' && url.pathname === '/api/auth/me') {
    const user = await authenticatedUser(request);
    if (!user) {
      throw new HttpError(401, 'A sessão não é válida.');
    }
    sendJson(response, 200, {
      id: user.id,
      email: user.email,
      role: user.role,
      tenantId: user.tenant_id,
      tenantRole: user.tenantRole,
      tenants: user.tenants,
    });
    return true;
  }

  if (request.method === 'POST' && url.pathname === '/api/auth/tenant') {
    const user = await authenticatedUser(request);
    if (!user) throw new HttpError(401, 'Inicie sessão para alterar a organização ativa.');
    const body = await readJsonObject(request);
    const tenantId = Number(body.tenantId);
    if (!Number.isSafeInteger(tenantId) || tenantId <= 0 ||
      !user.tenants.some((tenant) => String(tenant.id) === String(tenantId))) {
      throw new HttpError(403, 'Não tem acesso a esta organização.');
    }
    const token = readSessionToken(request);
    await updateSessionTenant.run(tenantId, hashToken(token));
    const membership = user.tenants.find((tenant) => String(tenant.id) === String(tenantId));
    sendJson(response, 200, {
      tenantId,
      tenantRole: membership.role,
      role: recruitmentRoles.has(membership.role) ? 'rh' : 'candidato',
    });
    return true;
  }

  if (request.method === 'POST' && url.pathname === '/api/auth/logout') {
    const token = readSessionToken(request);
    if (token) await deleteSession.run(hashToken(token));
    response.setHeader('Set-Cookie', sessionCookie('', 0));
    sendJson(response, 200, { terminado: true });
    return true;
  }

  if (request.method === 'POST' && url.pathname === '/api/auth/reset-password') {
    const body = await readJsonObject(request);
    const email = validarEmail(body.email);
    const recoveryCode = typeof body.recoveryCode === 'string' ? body.recoveryCode : '';
    const password = validarSenha(body.password);
    const user = await selectUserByEmail.get(email);
    if (!user || !user.codigo_recuperacao_hash ||
      hashToken(recoveryCode) !== user.codigo_recuperacao_hash) {
      throw new HttpError(400, 'E-mail ou código de recuperação inválido.');
    }

    const { hash, salt } = await criarHashSenha(password);
    await updateUserPassword.run(hash, salt, user.id);
    await deleteUserSessions.run(user.id);
    sendJson(response, 200, { redefinida: true });
    return true;
  }

  return false;
}

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://127.0.0.1');
    if (request.method === 'GET' && url.pathname === '/healthz') {
      if (usePostgres) await database.query('SELECT 1');
      else database.prepare('SELECT 1').get();
      sendJson(response, 200, { status: 'ok', database: usePostgres ? 'postgresql' : 'sqlite' });
      return;
    }

    if (await handleAuthRequest(request, response, url)) return;

    if (url.pathname === '/api/tenants' && request.method === 'POST') {
      const user = await authenticatedUser(request);
      if (!user) throw new HttpError(401, 'Inicie sessão para criar uma organização.');
      if (user.tenantRole !== 'tenant_admin') {
        throw new HttpError(403, 'Apenas um administrador de organização pode criar outra organização.');
      }
      const body = await readJsonObject(request);
      const token = readSessionToken(request);
      const tenant = await criarOrganizacao(body.name, user.id, hashToken(token));
      sendJson(response, 201, tenant);
      return;
    }

    if (url.pathname === '/api/tenant/members') {
      const user = await authenticatedUser(request);
      if (!user) throw new HttpError(401, 'Inicie sessão para gerir os membros.');
      if (!user.tenant_id || user.tenantRole !== 'tenant_admin') {
        throw new HttpError(403, 'Apenas um administrador pode gerir os membros desta organização.');
      }

      if (request.method === 'GET') {
        sendJson(response, 200, await selectTenantMembers.all(user.tenant_id));
        return;
      }
      if (request.method === 'POST') {
        const body = await readJsonObject(request);
        const email = validarEmail(body.email);
        const role = body.role;
        if (!['tenant_admin', 'hr_manager', 'recruiter'].includes(role)) {
          throw new HttpError(400, 'O perfil de acesso indicado não é válido.');
        }
        const member = await selectTenantMemberByEmail.get(email);
        if (!member) {
          throw new HttpError(404, 'A pessoa precisa criar uma conta antes de ser adicionada.');
        }
        if (await selectTenantMembership.get(member.id, user.tenant_id)) {
          throw new HttpError(409, 'Esta pessoa já pertence à organização.');
        }
        await insertTenantMembership.run(
          member.id,
          user.tenant_id,
          role,
          new Date().toISOString(),
        );
        sendJson(response, 201, {
          id: member.id,
          email,
          role,
        });
        return;
      }
      sendJson(response, 405, { error: 'Método não permitido.' });
      return;
    }

    if (url.pathname.startsWith('/api/candidato/')) {
      const user = await authenticatedUser(request);
      if (!user) throw new HttpError(401, 'Inicie sessão para aceder à área de candidato.');

      if (request.method === 'GET' && url.pathname === '/api/candidato/dashboard') {
        const profile = await selectPerfilCandidato.get(user.id);
        const applications = await selectCandidaturas.all(user.id);
        const savedJobs = await selectVagasGuardadas.all(user.id);
        const availableJobs = await selectVagasCandidato.all(user.id, user.id);
        sendJson(response, 200, {
          perfil: toPerfilCandidato(profile),
          candidaturas: applications.map((item) => ({
            vagaId: item.vaga_id,
            titulo: item.titulo,
            empresa: item.empresa,
            localizacao: item.localizacao,
            estado: item.estado,
            criadaEm: item.criada_em,
          })),
          vagasGuardadas: savedJobs.map((item) => ({
            id: item.id,
            titulo: item.titulo,
            empresa: item.empresa,
            localizacao: item.localizacao,
            status: item.status,
            guardadaEm: item.criada_em,
          })),
          vagasDisponiveis: availableJobs.map((item) => ({
            ...toVaga(item),
            guardada: Boolean(item.guardada),
            candidatura: Boolean(item.candidatura),
          })),
        });
        return;
      }

      if (request.method === 'PUT' && url.pathname === '/api/candidato/perfil') {
        const profile = validarPerfilCandidato(await readJsonObject(request));
        await savePerfilCandidato.run(
          user.id,
          profile.nome,
          profile.telefone,
          profile.localizacao,
          profile.area_profissional,
          profile.resumo,
          profile.resume?.nome ?? null,
          profile.resume?.tipo ?? null,
          profile.resume?.dados ?? null,
          new Date().toISOString(),
        );
        sendJson(response, 200, toPerfilCandidato(await selectPerfilCandidato.get(user.id)));
        return;
      }

      if (request.method === 'GET' && url.pathname === '/api/candidato/perfil/curriculo') {
        const resume = await selectCurriculo.get(user.id);
        if (!resume?.curriculo_dados) throw new HttpError(404, 'Ainda não carregou um currículo.');
        const filename = resume.curriculo_nome.replace(/[\\/\r\n"]/g, '_');
        const encodedFilename = encodeURIComponent(filename).replace(/['()*]/g, (character) =>
          `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
        );
        response.writeHead(200, {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': `attachment; filename="curriculo"; filename*=UTF-8''${encodedFilename}`,
          'X-Content-Type-Options': 'nosniff',
        });
        response.end(resume.curriculo_dados);
        return;
      }

      const candidateJobRoute = url.pathname.match(
        /^\/api\/candidato\/vagas\/(\d+)\/(candidaturas|favoritos)$/,
      );
      if (candidateJobRoute) {
        const vacancyId = Number(candidateJobRoute[1]);
        const action = candidateJobRoute[2];
        if (!Number.isSafeInteger(vacancyId) || vacancyId <= 0) {
          throw new HttpError(400, 'A vaga indicada é inválida.');
        }
        if (action === 'candidaturas' && request.method === 'POST') {
          if (!await selectPerfilCandidato.get(user.id)) {
            throw new HttpError(400, 'Complete o perfil profissional antes de se candidatar.');
          }
          if (!await selectVagaAberta.get(vacancyId)) {
            throw new HttpError(404, 'Esta vaga já não está disponível.');
          }
          const result = await insertCandidatura.run(user.id, vacancyId, new Date().toISOString());
          if (result.changes === 0) throw new HttpError(409, 'Já se candidatou a esta vaga.');
          sendJson(response, 201, { vagaId: vacancyId, estado: 'em_analise' });
          return;
        }
        if (action === 'favoritos' && request.method === 'POST') {
          if (!await selectVagaAberta.get(vacancyId)) {
            throw new HttpError(404, 'Esta vaga já não está disponível.');
          }
          await insertVagaGuardada.run(user.id, vacancyId, new Date().toISOString());
          sendJson(response, 201, { vagaId: vacancyId, guardada: true });
          return;
        }
        if (action === 'favoritos' && request.method === 'DELETE') {
          const result = await deleteVagaGuardada.run(user.id, vacancyId);
          if (result.changes === 0) throw new HttpError(404, 'A vaga não está guardada.');
          sendJson(response, 200, { vagaId: vacancyId, guardada: false });
          return;
        }
      }

      sendJson(response, 405, { error: 'Método não permitido.' });
      return;
    }

    if (request.method === 'GET' && url.pathname === '/api/vagas') {
      sendJson(response, 200, (await selectVagasPublicadas.all()).map(toVaga));
      return;
    }

    if (url.pathname === '/api/rh/vagas' || /^\/api\/rh\/vagas\/\d+$/.test(url.pathname)) {
      const user = await authenticatedUser(request);
      if (!user) throw new HttpError(401, 'Inicie sessão para gerir vagas.');
      if (!user.tenant_id || !recruitmentRoles.has(user.tenantRole)) {
        throw new HttpError(403, 'A sua conta não tem permissão para gerir vagas.');
      }

      if (request.method === 'GET' && url.pathname === '/api/rh/vagas') {
        sendJson(response, 200, (await selectVagasDoRH.all(user.tenant_id)).map(toVaga));
        return;
      }

      if (request.method === 'POST' && url.pathname === '/api/rh/vagas') {
        const vaga = validarVaga(await readJsonObject(request));
        const agora = new Date().toISOString();
        const result = await insertVaga.run(
          user.tenant_id,
          user.id,
          vaga.titulo,
          vaga.empresa,
          vaga.localizacao,
          vaga.tipo,
          vaga.categoria,
          vaga.descricao,
          agora,
          agora,
        );
        sendJson(response, 201, toVaga(await selectVagaDoRH.get(result.lastInsertRowid, user.tenant_id)));
        return;
      }

      const vagaId = Number(url.pathname.match(/^\/api\/rh\/vagas\/(\d+)$/)?.[1]);
      if (request.method === 'PATCH' && Number.isSafeInteger(vagaId) && vagaId > 0) {
        const body = await readJsonObject(request);
        if (!['aberta', 'fechada'].includes(body.status)) {
          throw new HttpError(400, 'O estado da vaga é inválido.');
        }
        const result = await updateEstadoVaga.run(
          body.status,
          new Date().toISOString(),
          vagaId,
          user.tenant_id,
        );
        if (result.changes === 0) {
          throw new HttpError(404, 'Vaga não encontrada.');
        }
        sendJson(response, 200, toVaga(await selectVagaDoRH.get(vagaId, user.tenant_id)));
        return;
      }

      sendJson(response, 405, { error: 'Método não permitido.' });
      return;
    }

    if (!url.pathname.startsWith('/api/')) {
      if (serveFrontend(url.pathname, request.method, response)) return;
      sendJson(response, 404, { error: 'Endpoint não encontrado.' });
      return;
    }

    const match = url.pathname.match(/^\/api\/clientes(?:\/(\d+))?$/);

    if (!match) {
      sendJson(response, 404, { error: 'Endpoint não encontrado.' });
      return;
    }

    const sessionUser = await authenticatedUser(request);
    if (!sessionUser) {
      throw new HttpError(401, 'Inicie sessão para aceder aos clientes.');
    }
    if (!sessionUser.tenant_id || !clientManagementRoles.has(sessionUser.tenantRole)) {
      throw new HttpError(403, 'A sua conta não tem permissão para gerir clientes.');
    }

    const id = match[1] ? Number(match[1]) : null;

    if (request.method === 'GET' && id === null) {
      sendJson(response, 200, (await selectClientes.all(sessionUser.tenant_id)).map(toCliente));
      return;
    }

    if (request.method === 'POST' && id === null) {
      if (!request.headers['content-type']?.includes('application/json')) {
        throw new HttpError(415, 'O pedido deve usar application/json.');
      }

      const cliente = validarCliente(await readJson(request));
      const agora = new Date().toISOString();
      const result = await insertCliente.run(
        sessionUser.tenant_id,
        cliente.nome,
        cliente.tel,
        cliente.endereco,
        cliente.email,
        agora,
        agora,
      );
      sendJson(response, 201, toCliente(await selectCliente.get(result.lastInsertRowid, sessionUser.tenant_id)));
      return;
    }

    if (request.method === 'PUT' && id !== null) {
      if (!request.headers['content-type']?.includes('application/json')) {
        throw new HttpError(415, 'O pedido deve usar application/json.');
      }

      const cliente = validarCliente(await readJson(request));
      const result = await updateCliente.run(
        cliente.nome,
        cliente.tel,
        cliente.endereco,
        cliente.email,
        new Date().toISOString(),
        id,
        sessionUser.tenant_id,
      );
      if (result.changes === 0) {
        throw new HttpError(404, 'Cliente não encontrado.');
      }
      sendJson(response, 200, toCliente(await selectCliente.get(id, sessionUser.tenant_id)));
      return;
    }

    if (request.method === 'DELETE' && id !== null) {
      const result = await deleteCliente.run(id, sessionUser.tenant_id);
      if (result.changes === 0) {
        throw new HttpError(404, 'Cliente não encontrado.');
      }
      sendJson(response, 200, { id, removido: true });
      return;
    }

    sendJson(response, 405, { error: 'Método não permitido.' });
  } catch (error) {
    if (error instanceof HttpError) {
      sendJson(response, error.status, { error: error.message });
      return;
    }

    console.error(`Erro no pedido ${request.method} ${request.url?.split('?')[0]}:`, error);
    sendJson(response, 500, { error: 'Não foi possível concluir o pedido.' });
  }
});

server.listen(port, process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1', () => {
  console.log(`API ${usePostgres ? 'PostgreSQL' : 'SQLite'} disponível na porta ${port}`);
  if (!usePostgres) console.log(`Base de dados SQLite: ${databasePath}`);
});

function closeServer() {
  server.close(() => {
    const closeDatabase = usePostgres ? database.end() : database.close();
    Promise.resolve(closeDatabase).then(() => process.exit(0));
  });
}

process.on('SIGINT', closeServer);
process.on('SIGTERM', closeServer);
