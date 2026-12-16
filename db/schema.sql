-- Schema oficial do banco Turso (libSQL) — Projeto TAG (ETE Deputado Afonso Ferraz / NITE²)
-- Privacidade (LGPD): alunos possuem apenas tag_uid (sem nome, iniciais ou dados pessoais).

-- 1. Administradores (ADMIN_PRINCIPAL e ADMIN com e-mail, apelido e fluxo de aprovação)
CREATE TABLE IF NOT EXISTS administradores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  apelido TEXT NOT NULL COLLATE NOCASE UNIQUE,
  senha_hash TEXT NOT NULL,
  papel TEXT NOT NULL DEFAULT 'ADMIN'
    CHECK (papel IN ('ADMIN_PRINCIPAL', 'ADMIN')),
  status TEXT NOT NULL DEFAULT 'PENDENTE'
    CHECK (status IN ('PENDENTE', 'APROVADO', 'RECUSADO')),
  ativo INTEGER NOT NULL DEFAULT 1
    CHECK (ativo IN (0, 1)),
  criado_em TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 2. Alunos identificados exclusivamente pela tag NFC/RFID
CREATE TABLE IF NOT EXISTS alunos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tag_uid TEXT NOT NULL UNIQUE,
  ativo INTEGER NOT NULL DEFAULT 1
    CHECK (ativo IN (0, 1)),
  criado_em TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 3. Leituras brutas recebidas do sensor NFC/RFID (ESP32 + RC522)
CREATE TABLE IF NOT EXISTS leituras_nfc (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tag_uid TEXT NOT NULL,
  estacao_id TEXT NOT NULL DEFAULT 'portaria-principal',
  data_hora_utc TEXT NOT NULL
    DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- 4. Movimentações processadas de saída e retorno (base para histórico em tempo real e planilhas)
CREATE TABLE IF NOT EXISTS registros_ponto (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  leitura_id INTEGER UNIQUE REFERENCES leituras_nfc(id),
  aluno_id INTEGER NOT NULL REFERENCES alunos(id),
  data_registro TEXT NOT NULL,         -- YYYY-MM-DD (America/Recife)
  hora_registro TEXT NOT NULL,         -- HH:MM:SS (America/Recife)
  tipo_evento TEXT NOT NULL
    CHECK (tipo_evento IN ('SAIDA_ALMOCO', 'RETORNO_TARDE')),
  criado_em_utc TEXT NOT NULL
    DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Índices de consulta e desempenho
CREATE INDEX IF NOT EXISTS idx_admin_status ON administradores(status);
CREATE INDEX IF NOT EXISTS idx_alunos_tag ON alunos(tag_uid);
CREATE INDEX IF NOT EXISTS idx_leituras_tag_data ON leituras_nfc(tag_uid, data_hora_utc);
CREATE INDEX IF NOT EXISTS idx_leituras_estacao_data ON leituras_nfc(estacao_id, data_hora_utc);
CREATE INDEX IF NOT EXISTS idx_ponto_aluno_data ON registros_ponto(aluno_id, data_registro);
CREATE INDEX IF NOT EXISTS idx_ponto_data ON registros_ponto(data_registro);
CREATE INDEX IF NOT EXISTS idx_ponto_criado_em ON registros_ponto(criado_em_utc DESC);
