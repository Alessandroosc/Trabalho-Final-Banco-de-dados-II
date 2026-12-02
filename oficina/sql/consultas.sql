-- =====================================================
-- Consultas com JOIN (executar depois do schema.sql)
-- mysql -u root -p < sql\consultas.sql
-- =====================================================

USE oficina;

-- CONSULTA 1: OS com cliente, veiculo e mecanico
SELECT
  os.id_os,
  c.nome   AS cliente,
  v.placa,
  v.modelo,
  m.nome   AS mecanico,
  os.status
FROM ordem_servico os
-- Cada JOIN segue uma chave estrangeira: FK de um lado = PK do outro
INNER JOIN veiculo  v ON os.id_veiculo  = v.id_veiculo    -- OS -> veiculo
INNER JOIN cliente  c ON v.id_cliente   = c.id_cliente    -- veiculo -> cliente
INNER JOIN mecanico m ON os.id_mecanico = m.id_mecanico;  -- OS -> mecanico


-- CONSULTA 2: total de cada OS (servicos aprovados + pecas)
-- Os servicos e as pecas sao somados em separado (uma linha por OS) e depois
-- juntados, porque juntar as duas tabelas direto multiplicaria as linhas
SELECT
  os.id_os,
  COALESCE(s.total_servicos, 0) AS total_servicos,
  COALESCE(p.total_pecas, 0)    AS total_pecas,
  COALESCE(s.total_servicos, 0) + COALESCE(p.total_pecas, 0) AS total_os
FROM ordem_servico os
LEFT JOIN (
  SELECT id_os, SUM(preco_cobrado) AS total_servicos
  FROM os_servico
  WHERE status_aprovacao = 'aprovado'   -- so servicos aprovados entram no total
  GROUP BY id_os
) s ON s.id_os = os.id_os
LEFT JOIN (
  SELECT id_os, SUM(quantidade * preco_unitario) AS total_pecas
  FROM os_peca
  GROUP BY id_os
) p ON p.id_os = os.id_os;
