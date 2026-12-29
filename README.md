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

O compilador TypeScript 7 está instalado como ferramenta de desenvolvimento. A
aplicação existente continua em JavaScript/JSX; por isso, instalar o compilador não
converte nem verifica automaticamente esses ficheiros. A adoção será gradual, ao
introduzir módulos `.ts`/`.tsx` e respetiva configuração de tipos.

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
minuto. Utilizadores com o perfil de administrador da organização, gestor de RH ou
recrutador podem publicar vagas para a organização ativa e fechar/reabrir publicações
dessa organização. As vagas abertas são públicas para candidatura; as operações de
gestão continuam limitadas à organização ativa.

## Áreas e permissões

As áreas partilham a aplicação, o domínio e a API, mas têm rotas próprias:

- `/app/candidato`: resumo do perfil, candidaturas e estados, vagas guardadas,
  oportunidades abertas, edição do perfil e carregamento do currículo (PDF, DOC ou
  DOCX, até 3 MB).
- `/app/rh/vagas`: gestão das vagas da organização ativa.
- `/app/dashboard`, `/app/clientes` e `/app/novo_cliente`: área interna de RH.
- `/app/organizacao`: criação de espaços adicionais e associação de contas existentes
  aos perfis de administrador, gestor de RH ou recrutador.

O servidor verifica a associação e o perfil no backend e filtra clientes e vagas pela
organização ativa; não depende apenas de esconder opções no menu. O primeiro arranque
cria o espaço `Talents Connection`, associa a ele os clientes e as vagas existentes e
promove a administrador desse espaço cada conta configurada em `HR_EMAILS`. A variável
é usada apenas para esta associação inicial e para criar a associação quando uma conta
com esse e-mail é registada; as permissões em cada pedido vêm da tabela
`tenant_memberships`. Um administrador pode adicionar contas já registadas e alternar
entre organizações às quais pertence. Ainda não há convites por e-mail, partilha de
candidatos com clientes, nem módulos de colaboradores, contratos, férias, assiduidade
ou salários; estes são passos futuros.

Administradores e gestores de RH podem gerir clientes; recrutadores podem gerir vagas,
mas não consultar nem alterar clientes. O PostgreSQL Row-Level Security ainda não está
ativado: nesta fase, o isolamento das operações da aplicação é imposto pela API, com
associações verificadas no servidor e filtros por organização nas consultas. RLS pode
ser acrescentado como defesa em profundidade após definir o contexto de organização em
cada transação PostgreSQL.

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
configurar `DATABASE_URL`; configure `HR_EMAILS` com os e-mails que devem iniciar como
administradores do espaço inicial. Antes de apontá-lo a dados
existentes, faça uma cópia de segurança e planeie a migração de SQLite para PostgreSQL.
Na atualização multiempresa, o servidor aplica uma migração idempotente: cria as tabelas
de organizações/associações e atribui os clientes e vagas atuais ao espaço inicial.
Faça também uma cópia de segurança do PostgreSQL antes de publicar essa atualização.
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
- `src/app/tenant/`: configuração de organizações e membros.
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
