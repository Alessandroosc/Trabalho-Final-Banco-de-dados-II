-- =====================================================
-- Oficina mecanica: script de criacao do banco relacional (MySQL 8.0.16+)
-- Executar: mysql -u root -p < sql\schema.sql
-- Recria o banco do zero a cada execucao
-- =====================================================

DROP DATABASE IF EXISTS oficina;
CREATE DATABASE oficina CHARACTER SET utf8mb4;
USE oficina;

-- =====================================================
-- TABELAS INDEPENDENTES (catalogos e cadastros base)
-- =====================================================

CREATE TABLE cliente (
  id_cliente INT AUTO_INCREMENT PRIMARY KEY,
  nome       VARCHAR(100) NOT NULL,
  telefone   VARCHAR(20),
  email      VARCHAR(100)
);

CREATE TABLE mecanico (
  id_mecanico   INT AUTO_INCREMENT PRIMARY KEY,
  nome          VARCHAR(100) NOT NULL,
  especialidade VARCHAR(50)
);

-- Catalogo de servicos: preco_atual e o preco de tabela de hoje
CREATE TABLE servico (
  id_servico  INT AUTO_INCREMENT PRIMARY KEY,
  descricao   VARCHAR(100) NOT NULL,
  preco_atual DECIMAL(10,2) NOT NULL,
  CHECK (preco_atual >= 0)
);

-- Catalogo de pecas (pecas e produtos unificados), com estoque
CREATE TABLE peca (
  id_peca     INT AUTO_INCREMENT PRIMARY KEY,
  nome        VARCHAR(100) NOT NULL,
  preco_atual DECIMAL(10,2) NOT NULL,
  estoque     INT NOT NULL DEFAULT 0,
  CHECK (preco_atual >= 0),
  CHECK (estoque >= 0)
);

-- =====================================================
-- TABELAS COM CHAVE ESTRANGEIRA
-- =====================================================

-- Um cliente tem varios veiculos (1:N). A placa e unica
CREATE TABLE veiculo (
  id_veiculo INT AUTO_INCREMENT PRIMARY KEY,
  id_cliente INT NOT NULL,
  placa      VARCHAR(7) NOT NULL UNIQUE,
  marca      VARCHAR(50) NOT NULL,
  modelo     VARCHAR(50) NOT NULL,
  ano        INT,
  FOREIGN KEY (id_cliente) REFERENCES cliente(id_cliente)
);

-- Um veiculo tem varias OS e um mecanico responsavel por OS (1:N)
CREATE TABLE ordem_servico (
  id_os         INT AUTO_INCREMENT PRIMARY KEY,
  id_veiculo    INT NOT NULL,
  id_mecanico   INT NOT NULL,
  data_abertura DATE NOT NULL DEFAULT (CURRENT_DATE),
  status        ENUM('aberta', 'aguardando_aprovacao', 'em_execucao', 'finalizada') NOT NULL DEFAULT 'aberta',
  FOREIGN KEY (id_veiculo)  REFERENCES veiculo(id_veiculo),
  FOREIGN KEY (id_mecanico) REFERENCES mecanico(id_mecanico)
);

-- =====================================================
-- TABELAS ASSOCIATIVAS (N:N entre OS e servico/peca)
-- O preco e COPIADO do catalogo no momento em que o item entra na OS,
-- assim um reajuste de tabela nao altera as OS antigas
-- =====================================================

CREATE TABLE os_servico (
  id_os            INT NOT NULL,
  id_servico       INT NOT NULL,
  preco_cobrado    DECIMAL(10,2) NOT NULL,
  status_aprovacao ENUM('pendente', 'aprovado', 'recusado') NOT NULL DEFAULT 'pendente',
  PRIMARY KEY (id_os, id_servico),
  FOREIGN KEY (id_os)      REFERENCES ordem_servico(id_os),
  FOREIGN KEY (id_servico) REFERENCES servico(id_servico),
  CHECK (preco_cobrado >= 0)
);

CREATE TABLE os_peca (
  id_os          INT NOT NULL,
  id_peca        INT NOT NULL,
  quantidade     INT NOT NULL,
  preco_unitario DECIMAL(10,2) NOT NULL,
  PRIMARY KEY (id_os, id_peca),
  FOREIGN KEY (id_os)   REFERENCES ordem_servico(id_os),
  FOREIGN KEY (id_peca) REFERENCES peca(id_peca),
  CHECK (quantidade > 0),
  CHECK (preco_unitario >= 0)
);

-- Uma OS gera no maximo uma nota (1:1): id_os e UNIQUE
CREATE TABLE nota_fiscal (
  id_nota          INT AUTO_INCREMENT PRIMARY KEY,
  id_os            INT NOT NULL UNIQUE,
  data_emissao     DATE NOT NULL DEFAULT (CURRENT_DATE),
  status_pagamento ENUM('pendente', 'pago') NOT NULL DEFAULT 'pendente',
  FOREIGN KEY (id_os) REFERENCES ordem_servico(id_os)
);

-- =====================================================
-- DADOS DE EXEMPLO
-- =====================================================

INSERT INTO cliente (nome, telefone, email) VALUES
  ('Joao Silva',  '53999990001', 'joao@email.com'),
  ('Maria Souza', '53999990002', 'maria@email.com');

INSERT INTO veiculo (id_cliente, placa, marca, modelo, ano) VALUES
  (1, 'ABC1D23', 'Fiat',       'Uno', 2015),   -- placa Mercosul
  (2, 'QWE4567', 'Volkswagen', 'Gol', 2012);   -- placa formato antigo

INSERT INTO mecanico (nome, especialidade) VALUES
  ('Carlos', 'Motor'),
  ('Pedro',  'Freios e suspensao');

-- Preco de tabela ATUAL (a troca de oleo ja foi reajustada de 100 para 120)
INSERT INTO servico (descricao, preco_atual) VALUES
  ('Troca de oleo',               120.00),
  ('Alinhamento e balanceamento', 150.00),
  ('Troca de pastilhas de freio', 200.00),
  ('Revisao geral',               350.00);

-- Estoques ja descontando as pecas usadas nas OS de exemplo abaixo
INSERT INTO peca (nome, preco_atual, estoque) VALUES
  ('Filtro de oleo',           35.00, 18),
  ('Oleo 5W30 (litro)',        45.00, 40),
  ('Pastilha de freio (jogo)', 120.00, 10),
  ('Lampada de farol',         25.00, 30),
  ('Bateria 60Ah',            420.00,  5);

-- OS 1: finalizada e sem nota (pronta para gerar a nota na aplicacao)
-- OS 2: aberta, com servico ainda pendente de aprovacao
INSERT INTO ordem_servico (id_veiculo, id_mecanico, data_abertura, status) VALUES
  (1, 1, '2026-11-20', 'finalizada'),
  (2, 2, '2026-11-28', 'aberta');

-- A OS 1 cobrou 100.00 pela troca de oleo (preco da epoca), mesmo com a tabela em 120.00
INSERT INTO os_servico (id_os, id_servico, preco_cobrado, status_aprovacao) VALUES
  (1, 1, 100.00, 'aprovado'),
  (2, 3, 200.00, 'pendente');

INSERT INTO os_peca (id_os, id_peca, quantidade, preco_unitario) VALUES
  (1, 1, 2, 35.00),
  (1, 2, 4, 45.00),
  (2, 3, 1, 120.00);
