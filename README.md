# TAG — Tecnologia de Acesso e Gestão

MVP de controle de ponto escolar desenvolvido pelo **NITE²** para a **ETE Deputado Afonso Ferraz**, permitindo que alunos/responsáveis consultem movimentações individuais por `tag_uid` (com download `.xlsx`), e que a administração acompanhe o histórico em tempo real, gerencie usuários e exporte relatórios estilizados em `.xlsx`.

---

## O que foi pensado

- **Arquitetura unificada e gratuita:** FrontEnd e APIs Serverless no mesmo projeto **Next.js (App Router)** hospedado na **Vercel**, conectados exclusivamente pelo servidor ao banco **Turso (libSQL)**.
- **Privacidade por definição (LGPD):** alunos são identificados exclusivamente pela `tag_uid` do cartão NFC/RFID — **nenhum** nome completo, inicial, CPF ou matrícula fica na nuvem.
- **Identidade visual oficial:** fundo preto com círculos concêntricos (`circulos.png`), cabeçalho com logos **TAG**, **NITE²** e **ETE**, fluxo **vermelho** para Acesso Individual, **verde** para Acesso Administrador e botões primários em **amarelo**.
- **Referências originais em `NewProject/`:** especificação técnica ([`plano_arquitetural_mvp_controle_de_ponto_escolar.md`](NewProject/plano_arquitetural_mvp_controle_de_ponto_escolar.md)), protótipo visual ([`tag tecnologia de acesso e gestão.pdf`](NewProject/tag%20tecnologia%20de%20acesso%20e%20gest%C3%A3o.pdf)) e assets originais (`TAG.jpeg`, `ETE.png`, `MOCKUP NITE².png`, `círculos.png`).

---

## O que já foi feito

- **Banco de dados (Turso):** schema oficial em [`db/schema.sql`](db/schema.sql) e arquivo de banco vazio pronto para portabilidade em [`db/tag-empty.db`](db/tag-empty.db) (`administradores` com `ativo`, `alunos` apenas com `tag_uid`, `leituras_nfc`, `registros_ponto` e 7 índices).
- **Backend e APIs (`src/app/api/`):**
  - Registro de ponto (`POST /api/ponto`) com `X-API-Key`, trava anti-duplicidade de 3 minutos (`429`), fuso `America/Recife` e distinção por ordem de scan (1º scan do dia = saída, 2º scan = entrada/retorno).
  - Autenticação admin (`login`, `logout`, `me`, `cadastro`) com JWT `HttpOnly`, hash `bcryptjs` e bloqueio imediato de contas pendentes, recusadas ou desativadas.
  - Gestão exclusiva do `ADMIN_PRINCIPAL` (`/api/admin/aprovacoes` e `/api/admin/usuarios`) para listar por tipo (`ADMIN_PRINCIPAL`, `ADMIN`, `ALUNO`), cadastrar admins/tags diretamente e ativar/desativar contas.
  - Histórico em tempo real (`/api/admin/historico`) e relatórios `.xlsx` estilizados com **ExcelJS** (`/api/admin/relatorio` com abas `Frequencia` e `Resumo por Tag` com colunas dinâmicas de datas sem retorno).
  - Consulta e planilha individual por `tag_uid` (`/api/responsavel/consulta` e `/api/responsavel/relatorio`).
- **FrontEnd (`src/app/` e `src/components/`):** Tela Inicial (`/`), Acesso Individual (`/responsavel` com planilha mensal, `.xlsx` e calendário), Login/Solicitação Admin (`/admin`) e Painel Administrativo (`/admin/painel` com Relatórios, Histórico em Tempo Real a cada 5s, Aprovações e Gestão de Usuários).
- **Qualidade, CI e Testes:** ESLint 9, Prettier, Husky v9 + lint-staged, GitHub Actions (`.github/workflows/ci.yml`) e suíte Vitest (unitários, integração de APIs e smoke test com `next build`).

---

## O que está faltando

- **Produção na Vercel:** cadastrar as 4 variáveis de ambiente (`TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `JWT_SECRET`, `ESP32_API_KEY`) no painel da Vercel, publicar o repositório e validar os fluxos em produção.
- **Etapa futura (hardware):** configurar e gravar o firmware do leitor RFID (**ESP32 + RC522**) apontando para `https://<seu-dominio>.vercel.app/api/ponto`.

---

## Como começar (para novos desenvolvedores ou agentes)

Leia o guia completo de configuração do ambiente em **[`AGENTS.md`](AGENTS.md)**.

```bash
npm install          # instala dependências e ativa o Husky
npm run dev          # ambiente local
npm test             # testes unitários e de integração das APIs
npm run test:smoke   # build de produção + smoke test das rotas
```

---

## Histórico de Modificações

> Atualize esta seção antes de cada `git push`.

- **2026-12-15:** Alinhamento do schema em `db/schema.sql` (aluno apenas com `tag_uid`), correção de `src/lib/auth.ts` e `src/lib/admin-session.ts`, gestão de usuários por tipo e desativação/reativação de admins pelo `ADMIN_PRINCIPAL`, histórico em tempo real no painel, planilha individual por `tag_uid`, e relatórios `.xlsx` estilizados com `exceljs` (aba `Resumo por Tag` com colunas dinâmicas de datas sem retorno).
- **2026-12-14:** Reestruturação do `AGENTS.md` com guia completo de onboarding e síntese do `README.md` em formato panorâmico.
- **2026-12-14:** Implementação completa das APIs, telas (`/`, `/responsavel`, `/admin`, `/admin/painel`), otimização de imagens, ESLint, Prettier, Husky/lint-staged, GitHub Actions CI e suíte Vitest.
- **2026-12-14:** Estrutura inicial Next.js com verificação de leitura do Turso na Vercel e documentação base do repositório.
