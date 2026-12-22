import { Buffer } from 'node:buffer';
import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, extname, resolve, sep } from 'node:path';
import process from 'node:process';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';
import pg from 'pg';

const { Pool } = pg;
const port = Number(process.env.PORT || process.env.API_PORT || 3001);
const databasePath = resolve(process.env.SQLITE_DB_PATH || 'data/domuns.sqlite');
const maxRequestBytes = 7 * 1024 * 1024;
const maxResumeBytes = 5 * 1024 * 1024;
const usePostgres = Boolean(process.env.DATABASE_URL);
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
      throw new HttpError(400, 'O currículo deve ter no máximo 5 MB.');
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
    await database.query(`
      CREATE TABLE IF NOT EXISTS clientes (
        id SERIAL PRIMARY KEY,
        nome TEXT NOT NULL,
        tel TEXT NOT NULL,
        endereco TEXT NOT NULL,
        email TEXT NOT NULL,
        criado_em TEXT NOT NULL,
        atualizado_em TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS utilizadores (
        id SERIAL PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        senha_hash BYTEA NOT NULL,
        senha_salt BYTEA NOT NULL,
        codigo_recuperacao_hash TEXT NOT NULL,
        criado_em TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS sessoes (
        token_hash TEXT PRIMARY KEY,
        utilizador_id INTEGER NOT NULL REFERENCES utilizadores(id) ON DELETE CASCADE,
        expira_em TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS vagas (
        id SERIAL PRIMARY KEY,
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
        curriculo_dados BYTEA,
        atualizado_em TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS candidaturas (
        id SERIAL PRIMARY KEY,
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
    `);
    return;
  }

  database.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS clientes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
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
    CREATE TABLE IF NOT EXISTS sessoes (
      token_hash TEXT PRIMARY KEY,
      utilizador_id INTEGER NOT NULL REFERENCES utilizadores(id) ON DELETE CASCADE,
      expira_em TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS vagas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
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
  `);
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

const selectCliente = prepare('SELECT * FROM clientes WHERE id = ?');
const selectClientes = prepare('SELECT * FROM clientes ORDER BY id DESC');
const insertCliente = prepare(`
  INSERT INTO clientes (nome, tel, endereco, email, criado_em, atualizado_em)
  VALUES (?, ?, ?, ?, ?, ?)
  RETURNING id
`);
const updateCliente = prepare(`
  UPDATE clientes
  SET nome = ?, tel = ?, endereco = ?, email = ?, atualizado_em = ?
  WHERE id = ?
`);
const deleteCliente = prepare('DELETE FROM clientes WHERE id = ?');
const selectUserByEmail = prepare('SELECT * FROM utilizadores WHERE email = ?');
const insertUser = prepare(`
  INSERT INTO utilizadores (email, senha_hash, senha_salt, codigo_recuperacao_hash, criado_em)
  VALUES (?, ?, ?, ?, ?)
  RETURNING id
`);
const updateUserPassword = prepare(`
  UPDATE utilizadores
  SET senha_hash = ?, senha_salt = ?, codigo_recuperacao_hash = ''
  WHERE id = ?
`);
const insertSession = prepare(`
  INSERT INTO sessoes (token_hash, utilizador_id, expira_em) VALUES (?, ?, ?)
`);
const selectSessionUser = prepare(`
  SELECT u.id, u.email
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
  SELECT * FROM vagas WHERE utilizador_id = ? ORDER BY criada_em DESC, id DESC
`);
const insertVaga = prepare(`
  INSERT INTO vagas (
    utilizador_id, titulo, empresa, localizacao, tipo, categoria, descricao, criada_em, atualizada_em
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  RETURNING id
`);
const selectVagaDoRH = prepare('SELECT * FROM vagas WHERE id = ? AND utilizador_id = ?');
const updateEstadoVaga = prepare(`
  UPDATE vagas SET status = ?, atualizada_em = ? WHERE id = ? AND utilizador_id = ?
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

    const token = randomBytes(32).toString('hex');
    const maxAge = 60 * 60 * 24 * 30;
    await insertSession.run(
      hashToken(token),
      user.id,
      new Date(Date.now() + maxAge * 1000).toISOString(),
    );
    response.setHeader('Set-Cookie', sessionCookie(token, maxAge));
    sendJson(response, 200, {
      id: user.id,
      email: user.email,
      role: isHrEmail(user.email) ? 'rh' : 'candidato',
    });
    return true;
  }

  if (request.method === 'GET' && url.pathname === '/api/auth/me') {
    const token = readSessionToken(request);
    const user = token
      ? await selectSessionUser.get(hashToken(token), new Date().toISOString())
      : null;
    if (!user) {
      throw new HttpError(401, 'A sessão não é válida.');
    }
    sendJson(response, 200, { ...user, role: isHrEmail(user.email) ? 'rh' : 'candidato' });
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

    if (url.pathname.startsWith('/api/candidato/')) {
      const token = readSessionToken(request);
      const user = token
        ? await selectSessionUser.get(hashToken(token), new Date().toISOString())
        : null;
      if (!user) throw new HttpError(401, 'Inicie sessão para aceder à área de candidato.');
      if (isHrEmail(user.email)) {
        throw new HttpError(403, 'Esta área está disponível apenas para contas de candidato.');
      }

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
      const token = readSessionToken(request);
      const user = token
        ? await selectSessionUser.get(hashToken(token), new Date().toISOString())
        : null;
      if (!user) {
        throw new HttpError(401, 'Inicie sessão para gerir vagas.');
      }
      if (!isHrEmail(user.email)) {
        throw new HttpError(403, 'A sua conta não tem permissão para gerir vagas.');
      }

      if (request.method === 'GET' && url.pathname === '/api/rh/vagas') {
        sendJson(response, 200, (await selectVagasDoRH.all(user.id)).map(toVaga));
        return;
      }

      if (request.method === 'POST' && url.pathname === '/api/rh/vagas') {
        const vaga = validarVaga(await readJsonObject(request));
        const agora = new Date().toISOString();
        const result = await insertVaga.run(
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
        sendJson(response, 201, toVaga(await selectVagaDoRH.get(result.lastInsertRowid, user.id)));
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
          user.id,
        );
        if (result.changes === 0) {
          throw new HttpError(404, 'Vaga não encontrada.');
        }
        sendJson(response, 200, toVaga(await selectVagaDoRH.get(vagaId, user.id)));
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

    const token = readSessionToken(request);
    const sessionUser = token
      ? await selectSessionUser.get(hashToken(token), new Date().toISOString())
      : null;
    if (!sessionUser) {
      throw new HttpError(401, 'Inicie sessão para aceder aos clientes.');
    }
    if (!isHrEmail(sessionUser.email)) {
      throw new HttpError(403, 'A sua conta não tem permissão para gerir clientes.');
    }

    const id = match[1] ? Number(match[1]) : null;

    if (request.method === 'GET' && id === null) {
      sendJson(response, 200, (await selectClientes.all()).map(toCliente));
      return;
    }

    if (request.method === 'POST' && id === null) {
      if (!request.headers['content-type']?.includes('application/json')) {
        throw new HttpError(415, 'O pedido deve usar application/json.');
      }

      const cliente = validarCliente(await readJson(request));
      const agora = new Date().toISOString();
      const result = await insertCliente.run(
        cliente.nome,
        cliente.tel,
        cliente.endereco,
        cliente.email,
        agora,
        agora,
      );
      sendJson(response, 201, toCliente(await selectCliente.get(result.lastInsertRowid)));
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
      );
      if (result.changes === 0) {
        throw new HttpError(404, 'Cliente não encontrado.');
      }
      sendJson(response, 200, toCliente(await selectCliente.get(id)));
      return;
    }

    if (request.method === 'DELETE' && id !== null) {
      const result = await deleteCliente.run(id);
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

    console.error('Erro na API de clientes:', error);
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
