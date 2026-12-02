const { MongoClient, Int32 } = require("mongodb");
const config = require("./config");

// Abre a conexão e devolve o cliente (para fechar no fim) e a coleção "laudos"
async function conectarMongo() {
  const cliente = new MongoClient(config.mongo.url);
  await cliente.connect();
  const laudos = cliente.db(config.mongo.database).collection("laudos");
  return { cliente, laudos };
}

// Opção 9: insere o laudo. O Mongo valida com o $jsonSchema e com o índice único em id_os
async function registrarLaudo(laudos, dados) {
  const documento = {
    id_os: new Int32(dados.idOS),       // Int32 para bater com bsonType "int" do schema
    data: new Date(),
    km: new Int32(dados.km),
    placa: dados.placa,
    itens_verificados: dados.itens
  };
  // Campos opcionais: só entram no documento se foram preenchidos
  if (dados.observacoes) documento.observacoes = dados.observacoes;
  if (dados.servicosPendentes) documento.servicos_pendentes = dados.servicosPendentes;
  if (dados.outros) documento.outros = dados.outros;
  await laudos.insertOne(documento);
}

// Opção 10: busca o laudo pelo id da OS (campo com índice único)
async function buscarLaudo(laudos, idOS) {
  return laudos.findOne({ id_os: idOS });
}

// Opção 11: altera só os campos recebidos ($set não mexe nos outros)
async function alterarLaudo(laudos, idOS, campos) {
  if ("km" in campos) campos.km = new Int32(campos.km);
  const resultado = await laudos.updateOne({ id_os: idOS }, { $set: campos });
  return resultado.matchedCount; // 0 = não existe laudo para essa OS
}

// Opção 12: exclui o laudo
async function excluirLaudo(laudos, idOS) {
  const resultado = await laudos.deleteOne({ id_os: idOS });
  return resultado.deletedCount;
}

module.exports = { conectarMongo, registrarLaudo, buscarLaudo, alterarLaudo, excluirLaudo };
