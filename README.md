<div align="center">
  <img src="public/tag-logo.jpeg" alt="Logo TAG" width="96" />
  <h1>TAG — Tecnologia de Acesso e Gestão</h1>
  <p>
    Sistema web de controle de ponto escolar desenvolvido pelo <strong>NITE²</strong> para a
    <strong>ETE Deputado Afonso Ferraz</strong>.<br />
    Privacidade por definição (LGPD), acompanhamento em tempo real e relatórios automatizados com custo zero de infraestrutura.
  </p>

  <p>
    <a href="https://tag.etedaf.com.br/">
      <img src="https://img.shields.io/badge/Produ%C3%A7%C3%A3o-tag.etedaf.com.br-1f9d45?style=for-the-badge" alt="Produção: tag.etedaf.com.br" />
    </a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 16" />
    <img src="https://img.shields.io/badge/React-19-20232a?style=flat-square&logo=react&logoColor=61dafb" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-6-3178c6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 6" />
    <img src="https://img.shields.io/badge/Tailwind%20CSS-4-0f172a?style=flat-square&logo=tailwindcss&logoColor=38bdf8" alt="Tailwind CSS 4" />
    <img src="https://img.shields.io/badge/Turso-libSQL-4ff8d2?style=flat-square&logo=turso&logoColor=000000" alt="Turso (libSQL)" />
    <img src="https://img.shields.io/badge/Node.js-24%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js 24+" />
    <img src="https://img.shields.io/badge/LGPD-Privacy%20by%20Design-ffd000?style=flat-square" alt="LGPD Privacy by Design" />
  </p>

  <p>
    <img src="public/nite2-logo.png" alt="Logo NITE²" height="44" />
    &nbsp;&nbsp;&nbsp;&nbsp;
    <img src="public/ete-logo.png" alt="Logo ETE Deputado Afonso Ferraz" height="44" />
  </p>

  <p>
    <a href="#sobre-o-projeto">Sobre</a> ·
    <a href="#funcionalidades">Funcionalidades</a> ·
    <a href="#arquitetura-e-planejamento">Arquitetura</a> ·
    <a href="#tecnologias-e-ferramentas">Tecnologias</a> ·
    <a href="#rotas-da-api">API</a> ·
    <a href="#como-executar-localmente">Como executar</a> ·
    <a href="#cr%C3%A9ditos">Créditos</a>
  </p>
</div>

---

## Sobre o Projeto

O **TAG — Tecnologia de Acesso e Gestão** nasceu da necessidade de modernizar o acompanhamento de entrada e saída de estudantes no período integral da **ETE Deputado Afonso Ferraz** — especialmente no intervalo do almoço — substituindo controles manuais por um registro digital ágil, auditável e acessível pelo celular.

Em vez de depender de servidores dedicados ou de bancos de dados com dados pessoais sensíveis expostos na nuvem, o projeto foi concebido como um **MVP unificado** em **Next.js (App Router)** hospedado na **Vercel**, integrado a um banco **Turso (libSQL)** e preparado para se conectar a um leitor físico NFC/RFID (**ESP32 + RC522**).

**Acesse em produção:** [https://tag.etedaf.com.br/](https://tag.etedaf.com.br/)

### Identidade Visual

A interface segue a identidade oficial definida em [`NewProject/tag tecnologia de acesso e gestão.pdf`](NewProject/tag%20tecnologia%20de%20acesso%20e%20gest%C3%A3o.pdf):

- **Fundo escuro** com elemento gráfico concêntrico (`public/circulos.png`) e cabeçalho institucional (**TAG**, **NITE²** e **ETE**).
- **Verde** para fluxos e componentes do **Acesso Administrador**.
- **Vermelho** para fluxos e componentes do **Acesso Individual** (estudantes e responsáveis).
- **Amarelo** com texto de alto contraste para ações primárias (`buscar`, `visualizar`, `entrar`, `download`).

---

## Funcionalidades

### Acesso Individual (`/responsavel`)

- Consulta simplificada utilizando exclusivamente o código `tag_uid` do cartão NFC/RFID.
- Visualização de calendário mensal (com bloqueio automático de datas e meses futuros no fuso `America/Recife`).
- Detalhamento diário de **saída para o almoço** e **retorno para a escola** em formato `HH:MM`.
- Exportação individual de planilha mensal estilizada em `.xlsx`.

### Acesso Administrador (`/admin` e `/admin/painel`)

- Autenticação segura com **e-mail/apelido + senha** (`bcryptjs`) e sessão via **JWT em cookie `HttpOnly`**.
- Solicitação de nova conta administrativa (criada sempre como `ADMIN` / `PENDENTE`, bloqueada até aprovação).
- **Recuperação de senha** (`/reset-password`) com envio de link temporário de uso único via **Resend**, validação por fingerprint da senha atual, rate limiting e resposta genérica contra enumeração de e-mails.
- **Histórico em tempo real** com atualização automática a cada **5 segundos**, exibindo `Aluno #<id>` e o horário da passagem.
- **Relatórios `.xlsx` estilizados** com **ExcelJS**, com filtro por mês e divisão fixa de semanas (`Semana 1` a `Semana 5` ou `Todas`), contendo `ID do Aluno` (`#<id>`) e `Tag UID` em duas abas:
  - `Frequencia`: movimentações detalhadas com destaque visual por tipo de evento.
  - `Resumo por Tag`: consolidado de saídas, retornos, quantidade de dias sem retorno e **colunas dinâmicas** com as datas exatas sem retorno.
- Lista de **Alunos Cadastrados** (somente leitura) acessível também para contas `ADMIN` comuns, e cadastro de tags em `/api/admin/alunos`.

### Gestão Exclusiva do Administrador Principal (`ADMIN_PRINCIPAL`)

- Fila de aprovação e recusa de novas contas administrativas (`/api/admin/aprovacoes`).
- Gestão completa de usuários por tipo (`ADMIN_PRINCIPAL`, `ADMIN`, `ALUNO`) em `/api/admin/usuarios`: listagem com contadores (`ID #<id>` + `Tag <tag_uid>`), cadastro direto, ativação/desativação e **exclusão** de contas e tags (com bloqueio imediato de sessão e proteção contra autoexclusão).

### Integração IoT (`POST /api/ponto`)

- Contrato HTTP pronto para receber leituras do leitor **ESP32 + RC522**, autenticado via header `X-API-Key`.
- Registro bruto de todas as leituras na tabela `leituras_nfc` (sem dados pessoais).
- Trava anti-duplicidade de **3 minutos** (retorna HTTP `429` para leituras acidentais repetidas).
- Alternância automática por ordem de scan na data corrente: 1º scan = `SAIDA_ALMOCO`, 2º scan = `RETORNO_TARDE`.

---

## Arquitetura e Planejamento

O sistema adota uma camada central de API serverless dentro do próprio projeto Next.js, evitando que o navegador ou o microcontrolador acessem o banco de dados diretamente:

```mermaid
flowchart LR
    Leitor["Leitor NFC/RFID<br/>(ESP32 + RC522)<br/><i>etapa futura</i>"]
    Web["Navegador<br/>(Responsáveis / Admins)"]
    API["Next.js App Router<br/>Vercel Serverless (/api/*)"]
    DB[("Turso Cloud<br/>(libSQL / SQLite)")]
    Email["Resend API<br/>(E-mail transacional)"]

    Leitor -- "HTTPS POST + X-API-Key" --> API
    Web -- "HTTPS + Cookie HttpOnly (JWT)" --> API
    API -- "TURSO_AUTH_TOKEN (server-side)" --> DB
    API -- "RESEND_API_KEY (server-side)" --> Email
```

### Principais Decisões de Engenharia

- **Privacidade por definição (LGPD):** a tabela `alunos` armazena exclusivamente `tag_uid`, `ativo` e `criado_em` — nenhum nome completo, inicial, CPF ou número de matrícula é persistido na nuvem.
- **Segurança em camadas:** o FrontEnd nunca vê `TURSO_AUTH_TOKEN`, `JWT_SECRET`, `JWT_RESET_SECRET`, `ESP32_API_KEY` ou `RESEND_API_KEY`. Em caso de furto do leitor físico na portaria, o microcontrolador guarda apenas uma `X-API-Key` restrita à rota `POST /api/ponto`.
- **Relógio e regras centralizados no servidor:** `data_registro` (`YYYY-MM-DD`) e `hora_registro` (`HH:MM:SS`) são carimbados no fuso oficial `America/Recife`, dispensando sincronização NTP no microcontrolador e evitando divergências de fuso horário entre UTC e horário local.
- **Banco portável:** o schema oficial está em [`db/schema.sql`](db/schema.sql) (4 tabelas: `administradores`, `alunos`, `leituras_nfc`, `registros_ponto` e 7 índices) e conta com uma cópia vazia pronta para replicação em [`db/tag-empty.db`](db/tag-empty.db).
- **Geração de relatórios no backend:** garante controle de acesso, consistência nas regras de semanas e entrega direta do `.xlsx` formatado ao navegador.
- **Testes isolados da produção:** a suíte automatizada usa bancos SQLite locais temporários (`file:`), sem jamais tocar no Turso de produção.

> **Nota sobre os documentos em `NewProject/`:** o arquivo [`plano_arquitetural_mvp_controle_de_ponto_escolar.md`](NewProject/plano_arquitetural_mvp_controle_de_ponto_escolar.md) preserva o planejamento conceitual original do MVP (onde havia `iniciais`, `chave_acesso`, `nome_completo` e `xlsx`). A implementação vigente evoluída — incluindo anonimização total apenas por `tag_uid`, login por `email`, recuperação de senha e relatórios com `exceljs` — está documentada em [`db/schema.sql`](db/schema.sql) e no código em `src/`.

---

## Tecnologias e Ferramentas

| Camada                         | Tecnologias                                                                      | Papel no Projeto                                                                                  |
| :----------------------------- | :------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------ |
| **FrontEnd**                   | Next.js 16 (App Router), React 19, TypeScript 6, Tailwind CSS v4, `lucide-react` | Interface responsiva (mobile-first), ícones e otimização de imagens (`avif`/`webp`)               |
| **Runtime & Backend**          | Node.js 24+, Next.js Route Handlers (Vercel Serverless Functions)                | APIs REST, SSR, validação de regras de negócio e fuso `America/Recife`                            |
| **Banco de Dados**             | Turso (libSQL), `@libsql/client`, SQLite local                                   | Persistência serverless em nuvem e ambiente isolado para testes locais                            |
| **Auth & Segurança**           | `bcryptjs`, `jose` (JWT), Cookie `HttpOnly`, `X-API-Key`, rate limiting          | Hash de senhas, sessões assinadas, reset com link de uso único e proteção contra enumeração/abuso |
| **E-mail Transacional**        | Resend (API REST)                                                                | Envio de links de redefinição de senha administrativa                                             |
| **Planilhas (.xlsx)**          | `exceljs` _(produção)_ · `xlsx` / SheetJS _(verificação em testes)_              | Geração server-side de relatórios estilizados com múltiplas abas e validação automatizada         |
| **Testes**                     | Vitest 5 (`tests/lib.test.ts`, `tests/api.test.ts`, `tests/smoke.test.ts`)       | 22 testes cobrindo utilitários, integração de APIs e smoke test pós-`next build`                  |
| **Qualidade & CI**             | ESLint 9 (Flat Config), Prettier 3, Husky v9, `lint-staged`, GitHub Actions      | Hook de `pre-commit` com `--max-warnings=0` e pipeline automática em PRs para `main`              |
| **Hospedagem**                 | Vercel                                                                           | Deploy contínuo unificado de FrontEnd e APIs em [tag.etedaf.com.br](https://tag.etedaf.com.br/)   |
| **Hardware _(próxima etapa)_** | ESP32 + RC522 (NFC/RFID)                                                         | Leitor físico da portaria integrado via `POST /api/ponto`                                         |

---

## Rotas da API

| Rota                         | Métodos                | Autenticação            | Descrição                                                                         |
| :--------------------------- | :--------------------- | :---------------------- | :-------------------------------------------------------------------------------- |
| `/api/ponto`                 | `POST`                 | Header `X-API-Key`      | Grava leitura bruta, bloqueia duplicidade (3 min) e alterna saída/retorno         |
| `/api/responsavel/consulta`  | `POST`                 | Pública (por `tag_uid`) | Consulta movimentações mensais ou de uma data específica                          |
| `/api/responsavel/relatorio` | `GET`                  | Pública (por `tag_uid`) | Download da planilha mensal individual em `.xlsx`                                 |
| `/api/admin/login`           | `POST`                 | Pública                 | Autentica admin aprovado/ativo e define cookie JWT `HttpOnly`                     |
| `/api/admin/logout`          | `POST`                 | Sessão                  | Encerra a sessão administrativa removendo o cookie                                |
| `/api/admin/me`              | `GET`                  | Sessão Admin            | Retorna os dados da sessão administrativa atual                                   |
| `/api/admin/cadastro`        | `POST`                 | Pública                 | Solicita nova conta (`ADMIN` / `PENDENTE`)                                        |
| `/api/auth/forgot-password`  | `POST`                 | Pública (rate-limited)  | Gera token de uso único e envia e-mail via Resend                                 |
| `/api/auth/reset-password`   | `POST`                 | Token de reset          | Valida token e fingerprint da senha atual, atualiza hash e invalida sessão        |
| `/api/admin/historico`       | `GET`                  | Sessão Admin            | Lista movimentações recentes para o painel em tempo real                          |
| `/api/admin/relatorio`       | `GET`                  | Sessão Admin            | Gera e baixa o relatório `.xlsx` mensal/semanal (`Frequencia` + `Resumo por Tag`) |
| `/api/admin/alunos`          | `GET`, `POST`          | Sessão Admin            | Lista e cadastra tags ativas de alunos (`tag_uid`)                                |
| `/api/admin/aprovacoes`      | `GET`, `PATCH`         | `ADMIN_PRINCIPAL`       | Lista e aprova/recusa solicitações pendentes de administradores                   |
| `/api/admin/usuarios` | `GET`, `POST`, `PATCH`, `DELETE` | `ADMIN_PRINCIPAL` | Lista com filtros/contagens, cria, ativa/desativa e exclui usuários/tags |

---

## Estrutura do Repositório

```text
TAG/
├── .github/workflows/ci.yml   # CI no GitHub Actions (lint + format:check)
├── .husky/pre-commit          # Hook de pré-commit (lint-staged)
├── db/
│   ├── schema.sql             # Schema oficial Turso (libSQL)
│   └── tag-empty.db           # Banco SQLite vazio pronto para portabilidade
├── NewProject/                # Especificação conceitual, protótipo PDF e assets originais
├── public/                    # Assets otimizados usados em produção (logos e fundo)
├── src/
│   ├── app/                   # Páginas (App Router) e rotas de API (/api/*)
│   ├── components/            # Componentes de UI (PageShell, AdminPanel, ResponsavelFlow, etc.)
│   └── lib/                   # Turso, auth/JWT, datas (Recife), planilhas ExcelJS, validators, rate-limit
├── tests/                     # Testes unitários, integração de API e smoke test (Vitest)
├── AGENTS.md                  # Guia completo de onboarding, ambiente e convenções
└── .env.example               # Modelo das 9 variáveis de ambiente
```

---

## Como Executar Localmente

> Para o passo a passo completo de criação do banco no Turso, geração do primeiro `ADMIN_PRINCIPAL`, deploy na Vercel e regras de contribuição, consulte o **[`AGENTS.md`](AGENTS.md)**.

### Pré-requisitos

- **Node.js 24+** e **npm**
- Conta no **Turso** (banco criado com [`db/schema.sql`](db/schema.sql) aplicado)
- Conta no **Resend** _(necessária apenas para testar o envio real de e-mail de recuperação de senha)_

### Instalação e Execução

```bash
# 1. Instalar dependências (também ativa o hook do Husky)
npm install

# 2. Criar arquivo de ambiente e preencher as variáveis abaixo
cp .env.example .env.local

# 3. Iniciar servidor de desenvolvimento
npm run dev
```

### Variáveis de Ambiente (`.env.example`)

| Variável                 | Finalidade                                                                       |
| :----------------------- | :------------------------------------------------------------------------------- |
| `TURSO_DATABASE_URL`     | URL `libsql://...` do banco Turso                                                |
| `TURSO_AUTH_TOKEN`       | Token de autenticação server-side no Turso                                       |
| `ESP32_API_KEY`          | Chave secreta validada no header `X-API-Key` em `POST /api/ponto`                |
| `JWT_SECRET`             | Segredo (mín. 16 chars) para assinatura do cookie de sessão admin                |
| `JWT_RESET_SECRET`       | Segredo exclusivo (mín. 16 chars) para tokens de redefinição de senha            |
| `RESET_TOKEN_EXPIRES_IN` | Tempo de expiração do token de reset (padrão: `1h`)                              |
| `FRONTEND_URL`           | URL base para montagem do link de redefinição (ex.: `https://tag.etedaf.com.br`) |
| `RESEND_API_KEY`         | Chave da API do Resend para envio de e-mails transacionais                       |
| `RESEND_FROM`            | Remetente autenticado usado nos e-mails do Resend                                |

### Scripts Disponíveis

```bash
npm run dev           # Servidor de desenvolvimento
npm run build         # Build de produção e checagem de tipos
npm run lint          # ESLint 9 em todo o projeto
npm run format        # Formatação com Prettier
npm run format:check  # Verificação de formatação (mesma checagem da CI)
npm test              # Testes unitários e de integração das APIs (Vitest)
npm run test:smoke    # Build de produção + smoke test das rotas principais
```

---

## Status e Próximos Passos

- **Concluído:** plataforma web em produção em **[tag.etedaf.com.br](https://tag.etedaf.com.br/)**, com banco Turso, todas as APIs, painel administrativo, histórico em tempo real, recuperação de senha, relatórios estilizados em `.xlsx`, CI e suíte de testes Vitest.
- **Próxima etapa (hardware):** montar, configurar e gravar o firmware do leitor NFC/RFID (**ESP32 + RC522**) na portaria apontando para `https://tag.etedaf.com.br/api/ponto` com a chave `X-API-Key`.

---

## Créditos

Projeto desenvolvido no âmbito do **NITE²** para a **ETE Deputado Afonso Ferraz**.

### Orientação

- **Professora orientadora:** Savita Leal

### Equipe de Estudantes

<!-- Adicione manualmente os nomes dos alunos abaixo -->

- _[Nome do(a) estudante 1 — a adicionar]_
- _[Nome do(a) estudante 2 — a adicionar]_
- _[Nome do(a) estudante 3 — a adicionar]_

> Projeto institucional e educacional — ainda sem arquivo de licença pública definido no repositório.

---

## Histórico de Modificações

- **2026-12-30:** Identificação principal de alunos por `ID #<id>` no histórico em tempo real, na lista de usuários e nas planilhas `.xlsx` (administrativa e individual); lista de alunos cadastrados para `ADMIN` comum; exclusão de usuários (`DELETE /api/admin/usuarios`) pelo `ADMIN_PRINCIPAL`; e padronização visual dos botões e textos do painel.
- **2026-12-29:** Reescrita completa do `README.md` como cartão de visita do projeto (identidade visual, diagrama de arquitetura, stack detalhada, tabela de APIs, variáveis atuais, link de produção e créditos).
- **2026-12-16:** Fluxo completo de recuperação de senha administrativa (`forgot-password`, `reset-password`, página `/reset-password`, integração com Resend, rate limiting e novos testes).
- **2026-12-15:** Alinhamento do schema em `db/schema.sql` (aluno apenas com `tag_uid`), gestão de usuários por tipo e ativação/desativação pelo `ADMIN_PRINCIPAL`, histórico em tempo real no painel, planilha individual por `tag_uid` e relatórios `.xlsx` estilizados com `exceljs` (aba `Resumo por Tag` com colunas dinâmicas).
- **2026-12-14:** Implementação do MVP completo (APIs, telas `/`, `/responsavel`, `/admin`, `/admin/painel`), otimização de imagens, ESLint, Prettier, Husky/lint-staged, GitHub Actions CI, suíte Vitest e guia `AGENTS.md`.
- **2026-12-14:** Estrutura inicial Next.js com verificação de leitura do Turso e documentação base do repositório.
