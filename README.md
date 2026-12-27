# Talents Connection

Plataforma web de recrutamento e formação de talentos, construída com React/Vite e
uma API Node.js. Em produção, a API e a aplicação web são servidas no mesmo domínio.

## Acesso às versões publicadas

- [Site estático (GitHub Pages)](https://gelsonmandavela.github.io/recruitment-talents/)
- [Aplicação web com login e API (Render)](https://recruitment-talents.onrender.com/)

O GitHub Pages serve a apresentação estática. Para iniciar sessão, criar uma conta,
consultar vagas atualizadas ou usar as funções da aplicação, utilize o endereço Render.

## Executar localmente

Requer Node.js 22.5 ou superior.

```bash
npm install
npm run dev
```

O comando inicia o frontend Vite e a API. Por omissão, a API usa SQLite em
`SQLITEDB/talents_connection.sqlite`. Para testar com PostgreSQL, defina `DATABASE_URL`
antes de iniciar a API.

## Base de dados

- **PostgreSQL** é a base central para o site e AppWeb em produção. A API aplica o
  esquema de `postgreDB/schema.sql` na primeira ligação. Isto não migra automaticamente
  os registos que já estejam na base SQLite.
- **SQLite** é usado apenas no desenvolvimento local quando `DATABASE_URL` não está
  definido. Em produção, a API recusa iniciar sem PostgreSQL para evitar perder dados
  em sistemas de ficheiros efémeros. O ficheiro local
  `SQLITEDB/talents_connection.sqlite` pode ser aberto no DB Browser for SQLite; não é
  versionado porque pode conter dados pessoais.
- `SQLITEDB/schema.sql` define as tabelas SQLite. `postgreDB/schema.sql` define as
  tabelas PostgreSQL; PostgreSQL é armazenado no serviço gerenciado, não num ficheiro
  local `.db`.
- Ainda não existe uma aplicação instalável nem uma camada de cache SQLite no cliente;
  isso será uma etapa própria, com sincronização e tratamento de conflitos.

As senhas são armazenadas como hash com salt e as sessões usam um cookie HTTP-only.
O código de recuperação apresentado ao criar uma conta é de utilização única: guarde-o
num local privado e use-o apenas no formulário de reposição da senha. Quem não o
guardar não consegue recuperar a conta por esse mecanismo.

## Publicação de vagas

As vagas abertas são carregadas da API e atualizadas ao abrir/retomar o site e a cada
minuto. Contas RH podem publicar vagas imediatamente e fechar/reabrir as suas
publicações. O acesso é limitado por uma lista de e-mails autorizados na variável
`HR_EMAILS`, separados por vírgulas. A API valida essa permissão em cada operação.

## Áreas e permissões

As áreas partilham a aplicação, o domínio e a API, mas têm rotas próprias:

- `/app/candidato`: resumo do perfil, candidaturas e estados, vagas guardadas,
  oportunidades abertas, edição do perfil e carregamento do currículo (PDF, DOC ou
  DOCX, até 3 MB).
- `/app/rh/vagas`: gestão de vagas para contas autorizadas por `HR_EMAILS`.
- `/app/dashboard`, `/app/clientes` e `/app/novo_cliente`: área interna de RH.

O servidor verifica as permissões e não depende apenas de esconder opções no menu.
O perfil de candidato pede apenas nome, telefone, localização e área profissional;
o resumo profissional é opcional. O currículo é guardado na base de dados, evitando
depender do disco temporário do serviço de alojamento. Em produção, o perfil, o currículo
e as candidaturas ficam na base PostgreSQL indicada por `DATABASE_URL`; localmente,
ficam na base SQLite. As duas bases não sincronizam dados automaticamente.

## GitHub Pages e bases de dados

`database/media-schema.sql` usa sintaxe SQLite e define apenas tabelas de multimédia;
os esquemas principais da aplicação estão separados em `SQLITEDB/schema.sql` e
`postgreDB/schema.sql`.

GitHub Pages publica apenas ficheiros estáticos: não executa Node.js nem disponibiliza
vagas, login ou candidaturas. Para usar essas funções, abra o endereço do serviço
Render, onde o frontend e a API são servidos no mesmo domínio. No GitHub Pages, a
interface informa que é necessário abrir a aplicação no Render e não tenta chamar a
API estática.

## Preparar publicação no Render

O ficheiro `render.yaml` configura a aplicação web Node.js, a compilação do frontend,
o endpoint de verificação `/healthz` e as variáveis `DATABASE_URL` e `HR_EMAILS`.
Configure ambas no Render; `DATABASE_URL` deve ser uma connection string PostgreSQL
com TLS (Neon fornece-a na consola). Nunca a inclua no frontend ou no repositório.
O blueprint não cria a base de dados: o serviço só ficará operacional depois de
configurar `DATABASE_URL` e `HR_EMAILS` no Render. Antes de apontá-lo a dados
existentes, faça uma cópia de segurança e planeie a migração de SQLite para PostgreSQL.
Depois de publicar o blueprint e configurar as variáveis, use o URL público mostrado
no painel Render para aceder à aplicação; o URL do GitHub Pages não suporta autenticação.

Neon Free é uma opção válida para começar, mas não representa uma rede privada: o
endpoint PostgreSQL é alcançável pela rede pública e protegido por TLS e credenciais.
A lista de IPs permitidos da Neon só está disponível no plano Scale; não exponha as
credenciais e mantenha a ligação exclusivamente no backend.

O serviço web gratuito do Render pode suspender-se quando fica inativo. O PostgreSQL
gratuito do Render tem limitações e prazo de expiração; para dados reais, use uma base
persistente com backups (por exemplo, o plano pago do Render ou outro PostgreSQL
gerenciado). Não publique a base SQLite local nem dependa do disco efémero do serviço.

## Publicação no GitHub Pages

O workflow de GitHub Actions publica somente a versão estática para demonstração.
Para login e operações com dados, use a publicação Render definida em `render.yaml`,
que mantém a API e o frontend no mesmo domínio e evita problemas com cookies entre
domínios.

## Estrutura

- `src/site/`: site público.
- `src/app/candidate/`: dashboard e perfil do candidato.
- `src/app/hr/`: ferramentas de RH.
- `src/app/dados/`: serviços de comunicação com a API.
- `server/index.js`: servidor Node.js (backend), com os endpoints da API, acesso à base
  SQLite local ou PostgreSQL em produção, e serviço dos ficheiros compilados do frontend.
- `SQLITEDB/`: base local para DB Browser for SQLite e esquema SQLite.
- `postgreDB/`: esquema aplicado à base de dados PostgreSQL gerenciada.
- `database/media-schema.sql`: esquema opcional para tabelas de multimédia.

Neste projeto, **backend** é a parte do servidor que executa regras e acede aos dados.
O `server/index.js` é o servidor Node.js que executa esse backend, disponibiliza a
**API** (os endereços `/api/...` usados pelo frontend) e serve a aplicação compilada.
Os ficheiros em `src/app/dados/` chamam essa API; não são páginas para preencher.
`src/app/hr/` contém páginas da interface de RH: entre com uma conta cujo e-mail esteja
em `HR_EMAILS` e use a rota `/app/rh/vagas` para gerir vagas.

SQLite e PostgreSQL são duas opções de armazenamento para ambientes diferentes, não
duas bases sincronizadas: SQLite (`SQLITEDB/talents_connection.sqlite`) é local para
desenvolvimento; PostgreSQL é a base de produção indicada por `DATABASE_URL` no Render.
Os perfis, currículos e candidaturas ficam na base ativa do ambiente onde foram criados.
