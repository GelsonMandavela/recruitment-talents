import assert from 'node:assert/strict';
import { randomBytes, scryptSync } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import process from 'node:process';
import test from 'node:test';

const root = resolve(import.meta.dirname, '..');

function createLegacyDatabase(databasePath) {
  const database = new DatabaseSync(databasePath);
  database.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE clientes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT NOT NULL,
      tel TEXT NOT NULL,
      endereco TEXT NOT NULL,
      email TEXT NOT NULL,
      criado_em TEXT NOT NULL,
      atualizado_em TEXT NOT NULL
    );
    CREATE TABLE utilizadores (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL COLLATE NOCASE UNIQUE,
      senha_hash BLOB NOT NULL,
      senha_salt BLOB NOT NULL,
      codigo_recuperacao_hash TEXT NOT NULL,
      criado_em TEXT NOT NULL
    );
    CREATE TABLE sessoes (
      token_hash TEXT PRIMARY KEY,
      utilizador_id INTEGER NOT NULL REFERENCES utilizadores(id) ON DELETE CASCADE,
      expira_em TEXT NOT NULL
    );
    CREATE TABLE vagas (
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
  `);
  const salt = randomBytes(16);
  const createdAt = new Date().toISOString();
  database.prepare(`
    INSERT INTO utilizadores (email, senha_hash, senha_salt, codigo_recuperacao_hash, criado_em)
    VALUES (?, ?, ?, ?, ?)
  `).run('admin@example.com', scryptSync('Password123!', salt, 64), salt, 'unused', createdAt);
  database.prepare(`
    INSERT INTO clientes (nome, tel, endereco, email, criado_em, atualizado_em)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run('Legacy Client', '123456', 'Lisboa', 'client@example.com', createdAt, createdAt);
  database.prepare(`
    INSERT INTO vagas (
      utilizador_id, titulo, empresa, localizacao, tipo, categoria, descricao, criada_em, atualizada_em
    ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run('Legacy Job', 'Legacy Client', 'Lisboa', 'Tempo inteiro', 'IT', '', createdAt, createdAt);
  database.close();
}

async function reservePort() {
  const probe = createServer();
  await new Promise((resolveListen) => probe.listen(0, '127.0.0.1', resolveListen));
  const { port } = probe.address();
  await new Promise((resolveClose, reject) =>
    probe.close((error) => error ? reject(error) : resolveClose()),
  );
  return port;
}

async function waitForApi(child, baseUrl, getOutput) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`API exited early: ${getOutput()}`);
    try {
      const response = await fetch(`${baseUrl}/healthz`);
      if (response.ok) return;
    } catch {
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 100));
    }
  }
  throw new Error(`API did not become ready: ${getOutput()}`);
}

async function request(baseUrl, path, { method = 'GET', body, cookie } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(cookie ? { cookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = await response.json();
  return {
    status: response.status,
    payload,
    cookie: response.headers.get('set-cookie')?.split(';')[0],
  };
}

test('migrates existing data and isolates recruitment operations by tenant', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'talents-tenant-test-'));
  const databasePath = join(directory, 'legacy.sqlite');
  createLegacyDatabase(databasePath);
  const port = await reservePort();
  const child = spawn(process.execPath, ['server/index.js'], {
    cwd: root,
    env: {
      ...process.env,
      NODE_ENV: 'test',
      DATABASE_URL: '',
      SQLITE_DB_PATH: databasePath,
      HR_EMAILS: 'admin@example.com',
      PORT: String(port),
      API_PORT: String(port),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.on('data', (chunk) => { output += chunk; });
  child.stderr.on('data', (chunk) => { output += chunk; });
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    await waitForApi(child, baseUrl, () => output);
    const login = await request(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'admin@example.com', password: 'Password123!' },
    });
    assert.equal(login.status, 200);
    const adminCookie = login.cookie;

    const initialUser = await request(baseUrl, '/api/auth/me', { cookie: adminCookie });
    assert.equal(initialUser.payload.role, 'rh');
    assert.equal(initialUser.payload.tenants.length, 1);
    const defaultTenantId = initialUser.payload.tenantId;

    const legacyClients = await request(baseUrl, '/api/clientes', { cookie: adminCookie });
    assert.deepEqual(legacyClients.payload.map((client) => client.nome), ['Legacy Client']);
    const legacyJobs = await request(baseUrl, '/api/rh/vagas', { cookie: adminCookie });
    assert.deepEqual(legacyJobs.payload.map((job) => job.titulo), ['Legacy Job']);

    const newTenant = await request(baseUrl, '/api/tenants', {
      method: 'POST',
      cookie: adminCookie,
      body: { name: 'Isolated Workspace' },
    });
    assert.equal(newTenant.status, 201);
    const secondTenantId = newTenant.payload.id;
    const emptyClients = await request(baseUrl, '/api/clientes', { cookie: adminCookie });
    assert.deepEqual(emptyClients.payload, []);

    const newClient = await request(baseUrl, '/api/clientes', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        nome: 'Second Client',
        tel: '123456',
        endereco: 'Porto',
        email: 'second@example.com',
      },
    });
    assert.equal(newClient.status, 201);
    const foreignUpdate = await request(baseUrl, `/api/clientes/${legacyClients.payload[0].id}`, {
      method: 'PUT',
      cookie: adminCookie,
      body: {
        nome: 'Tampered',
        tel: '123456',
        endereco: 'Porto',
        email: 'tampered@example.com',
      },
    });
    assert.equal(foreignUpdate.status, 404);

    const secondJob = await request(baseUrl, '/api/rh/vagas', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        titulo: 'Second Job',
        empresa: 'Second Client',
        localizacao: 'Porto',
        tipo: 'Tempo inteiro',
        categoria: 'IT',
        descricao: '',
      },
    });
    assert.equal(secondJob.status, 201);
    const tenantJobs = await request(baseUrl, '/api/rh/vagas', { cookie: adminCookie });
    assert.deepEqual(tenantJobs.payload.map((job) => job.titulo), ['Second Job']);
    const publicJobs = await request(baseUrl, '/api/vagas');
    assert.equal(publicJobs.payload.length, 2);

    const switched = await request(baseUrl, '/api/auth/tenant', {
      method: 'POST',
      cookie: adminCookie,
      body: { tenantId: defaultTenantId },
    });
    assert.equal(switched.status, 200);
    const defaultJobs = await request(baseUrl, '/api/rh/vagas', { cookie: adminCookie });
    assert.deepEqual(defaultJobs.payload.map((job) => job.titulo), ['Legacy Job']);

    const registration = await request(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: { email: 'candidate@example.com', password: 'Password123!' },
    });
    assert.equal(registration.status, 201);
    const candidateLogin = await request(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'candidate@example.com', password: 'Password123!' },
    });
    assert.equal(candidateLogin.status, 200);
    const candidateCookie = candidateLogin.cookie;
    const profile = await request(baseUrl, '/api/candidato/perfil', {
      method: 'PUT',
      cookie: candidateCookie,
      body: {
        nome: 'Candidate',
        telefone: '123456',
        localizacao: 'Lisboa',
        areaProfissional: 'IT',
        resumo: '',
      },
    });
    assert.equal(profile.status, 200);
    const application = await request(
      baseUrl,
      `/api/candidato/vagas/${legacyJobs.payload[0].id}/candidaturas`,
      { method: 'POST', cookie: candidateCookie, body: {} },
    );
    assert.equal(application.status, 201);
    const deniedClients = await request(baseUrl, '/api/clientes', { cookie: candidateCookie });
    assert.equal(deniedClients.status, 403);

    await request(baseUrl, '/api/auth/tenant', {
      method: 'POST',
      cookie: adminCookie,
      body: { tenantId: secondTenantId },
    });
    const addedMember = await request(baseUrl, '/api/tenant/members', {
      method: 'POST',
      cookie: adminCookie,
      body: { email: 'candidate@example.com', role: 'recruiter' },
    });
    assert.equal(addedMember.status, 201);
    const memberUser = await request(baseUrl, '/api/auth/me', { cookie: candidateCookie });
    assert.equal(memberUser.payload.role, 'rh');
    assert.equal(memberUser.payload.tenantId, secondTenantId);
    const memberJobs = await request(baseUrl, '/api/rh/vagas', { cookie: candidateCookie });
    assert.deepEqual(memberJobs.payload.map((job) => job.titulo), ['Second Job']);
    const memberClients = await request(baseUrl, '/api/clientes', { cookie: candidateCookie });
    assert.equal(memberClients.status, 403);
  } finally {
    if (child.exitCode === null) {
      const exited = once(child, 'exit');
      child.kill('SIGTERM');
      await exited;
    }
    rmSync(directory, { recursive: true, force: true });
  }
});
