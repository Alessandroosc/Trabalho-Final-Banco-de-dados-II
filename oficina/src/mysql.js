const mysql = require("mysql2/promise");
const config = require("./config");

// Abre a conexão com o MySQL
async function conectar() {
  return mysql.createConnection(config.mysql);
}

// =====================================================
// CONSULTAS
// =====================================================

// Consulta com JOIN: OS + cliente + veículo + mecânico
async function listarOS(conexao) {
  const [linhas] = await conexao.query(`
    SELECT os.id_os, c.nome AS cliente, v.placa, v.modelo, m.nome AS mecanico, os.status
    FROM ordem_servico os
    INNER JOIN veiculo  v ON os.id_veiculo  = v.id_veiculo
    INNER JOIN cliente  c ON v.id_cliente   = c.id_cliente
    INNER JOIN mecanico m ON os.id_mecanico = m.id_mecanico
    ORDER BY os.id_os
  `);
  return linhas;
}

async function listarVeiculos(conexao) {
  const [linhas] = await conexao.query(`
    SELECT v.id_veiculo, v.placa, v.marca, v.modelo, c.nome AS cliente
    FROM veiculo v
    INNER JOIN cliente c ON v.id_cliente = c.id_cliente
    ORDER BY v.id_veiculo
  `);
  return linhas;
}

async function listarMecanicos(conexao) {
  const [linhas] = await conexao.query(
    "SELECT id_mecanico, nome, especialidade FROM mecanico ORDER BY id_mecanico"
  );
  return linhas;
}

async function listarServicos(conexao) {
  const [linhas] = await conexao.query(
    "SELECT id_servico, descricao, preco_atual FROM servico ORDER BY id_servico"
  );
  return linhas;
}

async function listarPecas(conexao) {
  const [linhas] = await conexao.query(
    "SELECT id_peca, nome, preco_atual, estoque FROM peca ORDER BY id_peca"
  );
  return linhas;
}

// Busca uma OS e informa se ela tem nota (tem_nota = 1 ou 0). Devolve undefined se não existe
async function buscarOS(conexao, idOS) {
  const [linhas] = await conexao.query(`
    SELECT os.id_os, os.status,
      EXISTS (SELECT 1 FROM nota_fiscal n WHERE n.id_os = os.id_os) AS tem_nota
    FROM ordem_servico os
    WHERE os.id_os = ?
  `, [idOS]);
  return linhas[0];
}

// Dados completos de UMA OS (usado na integração com o MongoDB)
async function buscarDetalheOS(conexao, idOS) {
  const [linhas] = await conexao.query(`
    SELECT os.id_os, os.data_abertura, os.status,
      c.nome AS cliente, v.placa, v.marca, v.modelo, m.nome AS mecanico,
      EXISTS (SELECT 1 FROM nota_fiscal n WHERE n.id_os = os.id_os) AS tem_nota
    FROM ordem_servico os
    INNER JOIN veiculo  v ON os.id_veiculo  = v.id_veiculo
    INNER JOIN cliente  c ON v.id_cliente   = c.id_cliente
    INNER JOIN mecanico m ON os.id_mecanico = m.id_mecanico
    WHERE os.id_os = ?
  `, [idOS]);
  return linhas[0];
}

// Serviços de uma OS, com a descrição vinda do catálogo (JOIN)
async function listarServicosDaOS(conexao, idOS) {
  const [linhas] = await conexao.query(`
    SELECT s.id_servico, s.descricao, os.preco_cobrado, os.status_aprovacao
    FROM os_servico os
    INNER JOIN servico s ON os.id_servico = s.id_servico
    WHERE os.id_os = ?
    ORDER BY s.id_servico
  `, [idOS]);
  return linhas;
}

// Peças de uma OS, com o nome vindo do catálogo (JOIN)
async function listarPecasDaOS(conexao, idOS) {
  const [linhas] = await conexao.query(`
    SELECT p.id_peca, p.nome, op.quantidade, op.preco_unitario
    FROM os_peca op
    INNER JOIN peca p ON op.id_peca = p.id_peca
    WHERE op.id_os = ?
    ORDER BY p.id_peca
  `, [idOS]);
  return linhas;
}

// Total da OS: serviços APROVADOS + peças (quantidade x preço copiado)
async function totalOS(conexao, idOS) {
  const [linhas] = await conexao.query(`
    SELECT
      (SELECT COALESCE(SUM(preco_cobrado), 0) FROM os_servico
         WHERE id_os = ? AND status_aprovacao = 'aprovado') AS total_servicos,
      (SELECT COALESCE(SUM(quantidade * preco_unitario), 0) FROM os_peca
         WHERE id_os = ?) AS total_pecas
  `, [idOS, idOS]);
  const totalServicos = Number(linhas[0].total_servicos); // DECIMAL chega como texto
  const totalPecas = Number(linhas[0].total_pecas);
  return { totalServicos, totalPecas, total: totalServicos + totalPecas };
}

// =====================================================
// ESCRITA
// =====================================================

// Opção 1: cliente + veículo numa transação (os dois entram ou nenhum entra)
async function cadastrarClienteVeiculo(conexao, cliente, veiculo) {
  try {
    await conexao.beginTransaction();
    const [resCliente] = await conexao.query(
      "INSERT INTO cliente (nome, telefone, email) VALUES (?, ?, ?)",
      [cliente.nome, cliente.telefone, cliente.email]
    );
    const idCliente = resCliente.insertId;
    await conexao.query(
      "INSERT INTO veiculo (id_cliente, placa, marca, modelo, ano) VALUES (?, ?, ?, ?, ?)",
      [idCliente, veiculo.placa, veiculo.marca, veiculo.modelo, veiculo.ano]
    );
    await conexao.commit();
    return idCliente;
  } catch (erro) {
    await conexao.rollback();
    throw erro;
  }
}

// Opção 2: abre a OS (status e data vêm dos DEFAULT da tabela)
async function abrirOS(conexao, idVeiculo, idMecanico) {
  const [resultado] = await conexao.query(
    "INSERT INTO ordem_servico (id_veiculo, id_mecanico) VALUES (?, ?)",
    [idVeiculo, idMecanico]
  );
  return resultado.insertId;
}

// Opção 5 (serviço): grava na OS COPIANDO o preço atual do catálogo
async function adicionarServicoOS(conexao, idOS, idServico) {
  const [resultado] = await conexao.query(`
    INSERT INTO os_servico (id_os, id_servico, preco_cobrado)
    SELECT ?, id_servico, preco_atual FROM servico WHERE id_servico = ?
  `, [idOS, idServico]);
  return resultado.affectedRows; // 0 = serviço inexistente
}

// Opção 5 (peça): grava na OS, copia o preço e desconta o estoque (transação)
async function adicionarPecaOS(conexao, idOS, idPeca, quantidade) {
  try {
    await conexao.beginTransaction();
    const [pecas] = await conexao.query(
      "SELECT estoque FROM peca WHERE id_peca = ? FOR UPDATE", [idPeca]
    );
    if (pecas.length === 0) throw new Error("PECA_INEXISTENTE");
    if (pecas[0].estoque < quantidade) throw new Error("ESTOQUE_INSUFICIENTE");

    await conexao.query(`
      INSERT INTO os_peca (id_os, id_peca, quantidade, preco_unitario)
      SELECT ?, id_peca, ?, preco_atual FROM peca WHERE id_peca = ?
    `, [idOS, quantidade, idPeca]);
    await conexao.query(
      "UPDATE peca SET estoque = estoque - ? WHERE id_peca = ?", [quantidade, idPeca]
    );
    await conexao.commit();
  } catch (erro) {
    await conexao.rollback();
    throw erro;
  }
}

// Opção 4: alterações da OS
async function alterarStatusOS(conexao, idOS, status) {
  await conexao.query("UPDATE ordem_servico SET status = ? WHERE id_os = ?", [status, idOS]);
}

async function trocarMecanicoOS(conexao, idOS, idMecanico) {
  await conexao.query("UPDATE ordem_servico SET id_mecanico = ? WHERE id_os = ?", [idMecanico, idOS]);
}

async function definirAprovacaoServico(conexao, idOS, idServico, status) {
  const [resultado] = await conexao.query(
    "UPDATE os_servico SET status_aprovacao = ? WHERE id_os = ? AND id_servico = ?",
    [status, idOS, idServico]
  );
  return resultado.affectedRows;
}

// Muda a quantidade da peça na OS e ajusta o estoque pela DIFERENÇA
async function alterarQuantidadePeca(conexao, idOS, idPeca, novaQtd) {
  try {
    await conexao.beginTransaction();
    const [atual] = await conexao.query(
      "SELECT quantidade FROM os_peca WHERE id_os = ? AND id_peca = ? FOR UPDATE",
      [idOS, idPeca]
    );
    if (atual.length === 0) throw new Error("PECA_NAO_NA_OS");
    const diferenca = novaQtd - atual[0].quantidade; // positivo = usa mais; negativo = devolve

    const [peca] = await conexao.query(
      "SELECT estoque FROM peca WHERE id_peca = ? FOR UPDATE", [idPeca]
    );
    if (diferenca > 0 && peca[0].estoque < diferenca) throw new Error("ESTOQUE_INSUFICIENTE");

    await conexao.query(
      "UPDATE os_peca SET quantidade = ? WHERE id_os = ? AND id_peca = ?",
      [novaQtd, idOS, idPeca]
    );
    await conexao.query(
      "UPDATE peca SET estoque = estoque - ? WHERE id_peca = ?", [diferenca, idPeca]
    );
    await conexao.commit();
  } catch (erro) {
    await conexao.rollback();
    throw erro;
  }
}

// Remove a peça da OS e devolve a quantidade ao estoque
async function removerPecaDaOS(conexao, idOS, idPeca) {
  try {
    await conexao.beginTransaction();
    const [atual] = await conexao.query(
      "SELECT quantidade FROM os_peca WHERE id_os = ? AND id_peca = ? FOR UPDATE",
      [idOS, idPeca]
    );
    if (atual.length === 0) throw new Error("PECA_NAO_NA_OS");
    await conexao.query("DELETE FROM os_peca WHERE id_os = ? AND id_peca = ?", [idOS, idPeca]);
    await conexao.query(
      "UPDATE peca SET estoque = estoque + ? WHERE id_peca = ?", [atual[0].quantidade, idPeca]
    );
    await conexao.commit();
  } catch (erro) {
    await conexao.rollback();
    throw erro;
  }
}

async function removerServicoDaOS(conexao, idOS, idServico) {
  const [resultado] = await conexao.query(
    "DELETE FROM os_servico WHERE id_os = ? AND id_servico = ?", [idOS, idServico]
  );
  return resultado.affectedRows;
}

// Opção 7: gera a nota (data e status de pagamento vêm dos DEFAULT)
async function gerarNota(conexao, idOS) {
  const [resultado] = await conexao.query(
    "INSERT INTO nota_fiscal (id_os) VALUES (?)", [idOS]
  );
  return resultado.insertId;
}

// Opção 6: exclui a OS inteira (devolve estoque, apaga filhos, apaga a OS) numa transação
async function excluirOS(conexao, idOS) {
  try {
    await conexao.beginTransaction();
    await conexao.query(`
      UPDATE peca p
      INNER JOIN os_peca op ON op.id_peca = p.id_peca
      SET p.estoque = p.estoque + op.quantidade
      WHERE op.id_os = ?
    `, [idOS]);
    await conexao.query("DELETE FROM os_peca WHERE id_os = ?", [idOS]);
    await conexao.query("DELETE FROM os_servico WHERE id_os = ?", [idOS]);
    await conexao.query("DELETE FROM ordem_servico WHERE id_os = ?", [idOS]);
    await conexao.commit();
  } catch (erro) {
    await conexao.rollback();
    throw erro;
  }
}

module.exports = {
  conectar, listarOS, listarVeiculos, listarMecanicos, listarServicos, listarPecas,
  buscarOS, buscarDetalheOS, listarServicosDaOS, listarPecasDaOS, totalOS,
  cadastrarClienteVeiculo, abrirOS, adicionarServicoOS, adicionarPecaOS,
  alterarStatusOS, trocarMecanicoOS, definirAprovacaoServico,
  alterarQuantidadePeca, removerPecaDaOS, removerServicoDaOS,
  gerarNota, excluirOS
};
