# Talents Connection

Plataforma web de recrutamento e formação de talentos, construída com React/Vite e
uma API Node.js. Em produção, a API e a aplicação web são servidas no mesmo domínio.

## Executar localmente

Requer Node.js 22.5 ou superior.

```bash
npm install
npm run dev
```

O comando inicia o frontend Vite e a API. Por omissão, a API usa SQLite em
`data/domuns.sqlite`, preservando a base local existente. Para testar com PostgreSQL,
defina `DATABASE_URL` antes de iniciar a API.

## Base de dados

- **PostgreSQL** é a base central para o site e AppWeb em produção. A API cria as
  tabelas `clientes`, `utilizadores`, `sessoes` e `vagas` na primeira ligação. Isto não
  migra automaticamente os registos que já estejam na base SQLite.
- **SQLite** é usado apenas no desenvolvimento local quando `DATABASE_URL` não está
  definido. Em produção, a API recusa iniciar sem PostgreSQL para evitar perder dados
  em sistemas de ficheiros efémeros.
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
  DOCX, até 5 MB).
- `/app/rh/vagas`: gestão de vagas para contas autorizadas por `HR_EMAILS`.
- `/app/dashboard`, `/app/clientes` e `/app/novo_cliente`: área interna de RH.

O servidor verifica as permissões e não depende apenas de esconder opções no menu.
O perfil de candidato pede apenas nome, telefone, localização e área profissional;
o resumo profissional é opcional. O currículo é guardado na base de dados, evitando
depender do disco temporário do serviço de alojamento.

## Erro HTTP 405 e ficheiro SQL

`database/media-schema.sql` usa sintaxe SQLite e define apenas tabelas de multimédia;
abra-o com DB Browser for SQLite se quiser inspecionar/executar o esquema num ficheiro
SQLite. Não é um dump PostgreSQL. A aplicação usa `data/domuns.sqlite` localmente e
PostgreSQL quando `DATABASE_URL` está configurado.

Se a interface estiver publicada no GitHub Pages, ela é apenas estática e não executa
a API. Um pedido a `/api/...` nesse endereço pode devolver HTTP 405. Para criar contas,
iniciar sessão e usar os dados, abra a aplicação servida pela API no mesmo domínio,
por exemplo o serviço Node.js no Render descrito abaixo. Publicar apenas o frontend
no Pages não disponibiliza a base de dados nem autenticação.

## Preparar publicação no Render

O ficheiro `render.yaml` configura a aplicação web Node.js, a compilação do frontend,
o endpoint de verificação `/healthz` e as variáveis `DATABASE_URL` e `HR_EMAILS`.
Configure ambas no Render; `DATABASE_URL` deve ser uma connection string PostgreSQL
com TLS (Neon fornece-a na consola). Nunca a inclua no frontend ou no repositório.
O blueprint não cria a base de dados: o serviço só ficará operacional depois de
configurar `DATABASE_URL` e `HR_EMAILS` no Render. Antes de apontá-lo a dados
existentes, faça uma cópia de segurança e planeie a migração de SQLite para PostgreSQL.

Neon Free é uma opção válida para começar, mas não representa uma rede privada: o
endpoint PostgreSQL é alcançável pela rede pública e protegido por TLS e credenciais.
A lista de IPs permitidos da Neon só está disponível no plano Scale; não exponha as
credenciais e mantenha a ligação exclusivamente no backend.

O serviço web gratuito do Render pode suspender-se quando fica inativo. O PostgreSQL
gratuito do Render tem limitações e prazo de expiração; para dados reais, use uma base
persistente com backups (por exemplo, o plano pago do Render ou outro PostgreSQL
gerenciado). Não publique a base SQLite local nem dependa do disco efémero do serviço.

## Publicação no GitHub Pages

O workflow de GitHub Actions existente publica o frontend em GitHub Pages. A API
PostgreSQL é uma etapa de produção separada; para manter autenticação por cookie e
evitar limitações de cookies entre domínios, a configuração recomendada é servir
frontend e API no mesmo domínio, como no serviço Render definido em `render.yaml`.

## Estrutura

- `src/site/`: site público.
- `src/app/candidate/`: dashboard e perfil do candidato.
- `src/app/hr/`: ferramentas de RH.
- `src/app/dados/`: serviços de comunicação com a API.
- `server/index.js`: API, persistência SQLite local/PostgreSQL em produção e serviço
  dos ficheiros compilados do frontend.
- `database/media-schema.sql`: esquema opcional para tabelas de multimédia.
