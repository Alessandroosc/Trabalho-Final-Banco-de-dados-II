const sql = require("./mysql");
const mongo = require("./mongo");

// Junta dados dos DOIS bancos para uma OS. O elo entre eles é o id_os
async function detalhesDaOS(conexao, laudos, idOS) {
  const os = await sql.buscarDetalheOS(conexao, idOS);   // MySQL: OS, cliente, veículo, mecânico
  const laudo = await mongo.buscarLaudo(laudos, idOS);   // MongoDB: laudo ligado pelo id_os
  if (!os) return { os: null, laudo };                   // OS não existe no MySQL

  const servicos = await sql.listarServicosDaOS(conexao, idOS); // MySQL
  const pecas = await sql.listarPecasDaOS(conexao, idOS);       // MySQL
  const total = await sql.totalOS(conexao, idOS);               // MySQL
  return { os, servicos, pecas, total, laudo };
}

module.exports = { detalhesDaOS };
