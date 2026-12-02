const readline = require("node:readline/promises");
const sql = require("./mysql");
const mongo = require("./mongo");
const { detalhesDaOS } = require("./integracao");

// Mesma regra de placa do MongoDB: antigo (ABC1234) ou Mercosul (ABC1D23)
const REGEX_PLACA = /^[A-Z]{3}([0-9]{4}|[0-9][A-Z][0-9]{2})$/;

// Valores aceitos (os mesmos dos ENUM do banco). O usuário escolhe pelo número
const STATUS_OS = ["aberta", "aguardando_aprovacao", "em_execucao", "finalizada"];
const APROVACAO = ["pendente", "aprovado", "recusado"];
const ITENS = ["freios", "pneus", "oleo", "bateria", "luzes", "suspensao"]; // mesma lista do enum do Mongo

const MENU = `
===== OFICINA =====
 1. Cadastrar cliente + veiculo
 2. Abrir OS
 3. Listar OS
 4. Alterar OS
 5. Adicionar servico/peca a OS
 6. Excluir OS
 7. Gerar nota fiscal
 8. Listar mecanicos, servicos e pecas
 9. Registrar laudo
10. Consultar laudo
11. Alterar laudo
12. Excluir laudo
13. Detalhes completos da OS (MySQL + MongoDB)
 0. Sair
`;

// =====================================================
// AUXILIARES
// =====================================================

// Pergunta e já tira os espaços das pontas
async function perguntar(rl, texto) {
  return (await rl.question(texto)).trim();
}

// Pergunta um número inteiro. Devolve null se vazio ou inválido
async function lerInteiro(rl, texto) {
  const t = await perguntar(rl, texto);
  if (t === "") return null;
  const n = Number(t);
  return Number.isInteger(n) ? n : null;
}

async function confirmar(rl, texto) {
  return (await perguntar(rl, texto + " (s/n): ")).toLowerCase() === "s";
}

// Mostra a lista de OS, pergunta o número e devolve a OS (ou null se inválida/inexistente)
async function escolherOS({ rl, conexao }, texto) {
  console.table(await sql.listarOS(conexao));
  const idOS = await lerInteiro(rl, texto);
  if (idOS === null) {
    console.log("Numero invalido.");
    return null;
  }
  const os = await sql.buscarOS(conexao, idOS);
  if (!os) {
    console.log("OS nao encontrada.");
    return null;
  }
  return os;
}

// Pergunta quais itens foram verificados e monta o array do laudo (todos os 6 itens)
async function perguntarItens(rl) {
  ITENS.forEach((nome, i) => console.log(` ${i + 1}. ${nome}`));
  const resp = await rl.question("Numeros dos itens VERIFICADOS, separados por virgula (Enter = nenhum): ");
  const marcados = resp.split(",").map(s => Number(s.trim()));
  return ITENS.map((nome, i) => ({ nome, verificado: marcados.includes(i + 1) }));
}

// Traduz os erros técnicos dos dois bancos em mensagens claras
function traduzirErro(erro) {
  if (erro.code === "ER_DUP_ENTRY") {
    if (erro.message.includes("placa")) return "Ja existe um veiculo com essa placa.";
    if (erro.message.includes("PRIMARY")) return "Esse servico/peca ja esta na OS. Use a opcao 4 para alterar.";
    if (erro.message.includes("nota_fiscal")) return "Esta OS ja tem nota fiscal.";
    return "Ja existe um registro igual.";
  }
  if (erro.code === "ER_NO_REFERENCED_ROW_2") return "Registro relacionado inexistente (id invalido).";
  if (erro.code === "ER_ROW_IS_REFERENCED_2") return "Nao foi possivel: existem registros ligados (ex.: nota fiscal).";
  if (erro.code === "ER_CHECK_CONSTRAINT_VIOLATED") return "Valor recusado por uma regra do banco (CHECK).";
  if (erro.code === 121) return "MongoDB recusou o documento: falhou na validacao $jsonSchema.";
  if (erro.code === 11000) return "MongoDB: ja existe um laudo para esta OS (indice unico).";
  if (erro.message === "ESTOQUE_INSUFICIENTE") return "Estoque insuficiente.";
  if (erro.message === "PECA_INEXISTENTE") return "Peca inexistente.";
  if (erro.message === "PECA_NAO_NA_OS") return "Essa peca nao esta nesta OS.";
  return "Erro: " + erro.message;
}

// =====================================================
// OPÇÕES DO MENU: MYSQL
// =====================================================

// 1. Cadastrar cliente + veículo
async function opCadastrar({ rl, conexao }) {
  const nome = await perguntar(rl, "Nome do cliente: ");
  const telefone = (await perguntar(rl, "Telefone (opcional): ")) || null; // vazio vira null
  const email = (await perguntar(rl, "Email (opcional): ")) || null;
  const placa = (await perguntar(rl, "Placa: ")).toUpperCase();
  const marca = await perguntar(rl, "Marca: ");
  const modelo = await perguntar(rl, "Modelo: ");
  const anoTexto = await perguntar(rl, "Ano (opcional): ");
  const ano = anoTexto === "" ? null : Number(anoTexto);

  if (!nome || !marca || !modelo) { console.log("Nome, marca e modelo sao obrigatorios."); return; }
  if (!REGEX_PLACA.test(placa)) { console.log("Placa invalida. Use ABC1234 ou ABC1D23."); return; }
  if (ano !== null && !Number.isInteger(ano)) { console.log("Ano invalido."); return; }

  const idCliente = await sql.cadastrarClienteVeiculo(
    conexao, { nome, telefone, email }, { placa, marca, modelo, ano }
  );
  console.log("Cadastrado com sucesso! Id do cliente:", idCliente);
}

// 2. Abrir OS
async function opAbrirOS({ rl, conexao }) {
  console.log("\n--- Veiculos ---");
  console.table(await sql.listarVeiculos(conexao));
  const idVeiculo = await lerInteiro(rl, "Id do veiculo (coluna id_veiculo): ");
  console.log("--- Mecanicos ---");
  console.table(await sql.listarMecanicos(conexao));
  const idMecanico = await lerInteiro(rl, "Id do mecanico: ");
  if (idVeiculo === null || idMecanico === null) { console.log("Id invalido. Digite apenas numeros."); return; }

  const idOS = await sql.abrirOS(conexao, idVeiculo, idMecanico);
  console.log("OS aberta com sucesso! Numero da OS:", idOS);
}

// 3. Listar OS
async function opListarOS({ conexao }) {
  console.table(await sql.listarOS(conexao));
}

// 4. Alterar OS
async function opAlterarOS(ctx) {
  const { rl, conexao } = ctx;
  const os = await escolherOS(ctx, "Numero da OS: ");
  if (!os) return;
  if (os.tem_nota) { console.log("Esta OS ja tem nota fiscal e nao pode ser alterada."); return; }
  const idOS = os.id_os;

  console.log("\nO que alterar?");
  console.log(" 1. Status da OS");
  console.log(" 2. Mecanico responsavel");
  console.log(" 3. Aprovar/recusar servico");
  console.log(" 4. Quantidade de uma peca");
  console.log(" 5. Remover servico");
  console.log(" 6. Remover peca");
  const sub = await perguntar(rl, "Escolha: ");

  if (sub === "1") {
    STATUS_OS.forEach((s, i) => console.log(` ${i + 1}. ${s}`));
    const n = await lerInteiro(rl, "Novo status: ");
    const status = STATUS_OS[n - 1];
    if (!status) { console.log("Opcao invalida."); return; }
    await sql.alterarStatusOS(conexao, idOS, status);
    console.log("Status alterado para:", status);

  } else if (sub === "2") {
    console.table(await sql.listarMecanicos(conexao));
    const idMecanico = await lerInteiro(rl, "Id do novo mecanico: ");
    if (idMecanico === null) { console.log("Id invalido."); return; }
    await sql.trocarMecanicoOS(conexao, idOS, idMecanico);
    console.log("Mecanico alterado.");

  } else if (sub === "3") {
    const servicos = await sql.listarServicosDaOS(conexao, idOS);
    if (servicos.length === 0) { console.log("Esta OS nao tem servicos."); return; }
    console.table(servicos);
    const idServico = await lerInteiro(rl, "Id do servico: ");
    APROVACAO.forEach((s, i) => console.log(` ${i + 1}. ${s}`));
    const n = await lerInteiro(rl, "Novo status: ");
    const status = APROVACAO[n - 1];
    if (idServico === null || !status) { console.log("Id ou opcao invalidos."); return; }
    const achou = await sql.definirAprovacaoServico(conexao, idOS, idServico, status);
    console.log(achou ? "Servico atualizado para: " + status : "Esse servico nao esta nesta OS.");

  } else if (sub === "4") {
    const pecas = await sql.listarPecasDaOS(conexao, idOS);
    if (pecas.length === 0) { console.log("Esta OS nao tem pecas."); return; }
    console.table(pecas);
    const idPeca = await lerInteiro(rl, "Id da peca: ");
    const novaQtd = await lerInteiro(rl, "Nova quantidade: ");
    if (idPeca === null || novaQtd === null || novaQtd <= 0) {
      console.log("Id ou quantidade invalidos (para zerar, use 'Remover peca')."); return;
    }
    await sql.alterarQuantidadePeca(conexao, idOS, idPeca, novaQtd);
    console.log("Quantidade atualizada e estoque ajustado.");

  } else if (sub === "5") {
    const servicos = await sql.listarServicosDaOS(conexao, idOS);
    if (servicos.length === 0) { console.log("Esta OS nao tem servicos."); return; }
    console.table(servicos);
    const idServico = await lerInteiro(rl, "Id do servico a remover: ");
    if (idServico === null) { console.log("Id invalido."); return; }
    const achou = await sql.removerServicoDaOS(conexao, idOS, idServico);
    console.log(achou ? "Servico removido da OS." : "Esse servico nao esta nesta OS.");

  } else if (sub === "6") {
    const pecas = await sql.listarPecasDaOS(conexao, idOS);
    if (pecas.length === 0) { console.log("Esta OS nao tem pecas."); return; }
    console.table(pecas);
    const idPeca = await lerInteiro(rl, "Id da peca a remover: ");
    if (idPeca === null) { console.log("Id invalido."); return; }
    await sql.removerPecaDaOS(conexao, idOS, idPeca);
    console.log("Peca removida da OS e estoque devolvido.");

  } else {
    console.log("Opcao invalida.");
  }
}

// 5. Adicionar serviço/peça à OS
async function opAdicionar(ctx) {
  const { rl, conexao } = ctx;
  const os = await escolherOS(ctx, "Numero da OS: ");
  if (!os) return;
  if (os.tem_nota) { console.log("Esta OS ja tem nota fiscal e nao pode ser alterada."); return; }

  const tipo = await perguntar(rl, "Adicionar (1) servico ou (2) peca? ");
  if (tipo === "1") {
    console.table(await sql.listarServicos(conexao));
    const idServico = await lerInteiro(rl, "Id do servico: ");
    if (idServico === null) { console.log("Id invalido."); return; }
    const gravou = await sql.adicionarServicoOS(conexao, os.id_os, idServico);
    console.log(gravou ? "Servico adicionado a OS (status: pendente)." : "Servico inexistente.");
  } else if (tipo === "2") {
    console.table(await sql.listarPecas(conexao));
    const idPeca = await lerInteiro(rl, "Id da peca: ");
    const quantidade = await lerInteiro(rl, "Quantidade: ");
    if (idPeca === null || quantidade === null || quantidade <= 0) {
      console.log("Id ou quantidade invalidos."); return;
    }
    await sql.adicionarPecaOS(conexao, os.id_os, idPeca, quantidade);
    console.log("Peca adicionada a OS e estoque atualizado.");
  } else {
    console.log("Opcao invalida.");
  }
}

// 6. Excluir OS
async function opExcluirOS(ctx) {
  const { rl, conexao, laudos } = ctx;
  const os = await escolherOS(ctx, "Numero da OS a excluir: ");
  if (!os) return;
  if (os.tem_nota) { console.log("Esta OS ja tem nota fiscal e nao pode ser excluida."); return; }
  // Regra de integração: não deixa laudo "órfão" no MongoDB
  if (await mongo.buscarLaudo(laudos, os.id_os)) {
    console.log("Esta OS tem laudo no MongoDB. Exclua o laudo antes (opcao 12).");
    return;
  }

  console.log("\nServicos que serao apagados:");
  console.table(await sql.listarServicosDaOS(conexao, os.id_os));
  console.log("Pecas que serao apagadas (voltam ao estoque):");
  console.table(await sql.listarPecasDaOS(conexao, os.id_os));
  if (!(await confirmar(rl, "Excluir a OS " + os.id_os + "?"))) { console.log("Cancelado."); return; }

  await sql.excluirOS(conexao, os.id_os);
  console.log("OS excluida e estoque devolvido.");
}

// 7. Gerar nota fiscal
async function opGerarNota(ctx) {
  const { rl, conexao } = ctx;
  const os = await escolherOS(ctx, "Numero da OS: ");
  if (!os) return;
  if (os.tem_nota) { console.log("Esta OS ja tem nota fiscal."); return; }
  if (os.status !== "finalizada") {
    console.log("A OS precisa estar finalizada para gerar a nota (status atual: " + os.status + ")."); return;
  }

  const t = await sql.totalOS(conexao, os.id_os);
  console.log("\nServicos aprovados: R$", t.totalServicos.toFixed(2));
  console.log("Pecas:              R$", t.totalPecas.toFixed(2));
  console.log("TOTAL:              R$", t.total.toFixed(2));
  if (!(await confirmar(rl, "Gerar a nota?"))) { console.log("Cancelado."); return; }

  const idNota = await sql.gerarNota(conexao, os.id_os);
  console.log("Nota gerada! Numero da nota:", idNota);
}

// 8. Listar cadastros fixos
async function opListarCadastros({ conexao }) {
  console.log("\n--- Mecanicos ---");
  console.table(await sql.listarMecanicos(conexao));
  console.log("--- Servicos ---");
  console.table(await sql.listarServicos(conexao));
  console.log("--- Pecas ---");
  console.table(await sql.listarPecas(conexao));
}

// =====================================================
// OPÇÕES DO MENU: MONGODB
// =====================================================

// 9. Registrar laudo
async function opRegistrarLaudo({ rl, conexao, laudos }) {
  const idOS = await lerInteiro(rl, "Numero da OS do laudo: ");
  if (idOS === null) { console.log("Numero invalido."); return; }
  // O laudo só faz sentido para uma OS que existe no MySQL
  const os = await sql.buscarDetalheOS(conexao, idOS);
  if (!os) { console.log("OS nao encontrada no MySQL."); return; }

  const km = await lerInteiro(rl, "Km do veiculo: ");
  if (km === null) { console.log("Km invalido."); return; }
  // Sugere a placa do cadastro (MySQL); o usuário pode digitar outra
  const placaDigitada = await perguntar(rl, "Placa [" + os.placa + "] (Enter para usar a do cadastro): ");
  const placa = (placaDigitada || os.placa).toUpperCase();

  console.log("\nItens verificados:");
  const itens = await perguntarItens(rl);
  const observacoes = await perguntar(rl, "Observacoes gerais (opcional): ");
  const servicosPendentes = await perguntar(rl, "Servicos pendentes (opcional): ");
  const outros = await perguntar(rl, "Outros (opcional): ");

  // Aqui NÃO validamos km negativo nem a placa: quem valida é o $jsonSchema do MongoDB
  await mongo.registrarLaudo(laudos, { idOS, km, placa, itens, observacoes, servicosPendentes, outros });
  console.log("Laudo registrado no MongoDB.");
}

// 10. Consultar laudo
async function opConsultarLaudo({ rl, laudos }) {
  const idOS = await lerInteiro(rl, "Numero da OS: ");
  if (idOS === null) { console.log("Numero invalido."); return; }
  const laudo = await mongo.buscarLaudo(laudos, idOS);
  if (!laudo) { console.log("Nenhum laudo para esta OS."); return; }
  console.dir(laudo, { depth: null });
}

// 11. Alterar laudo
async function opAlterarLaudo({ rl, laudos }) {
  const idOS = await lerInteiro(rl, "Numero da OS do laudo: ");
  if (idOS === null) { console.log("Numero invalido."); return; }
  if (!(await mongo.buscarLaudo(laudos, idOS))) { console.log("Nenhum laudo para esta OS."); return; }

  console.log("\nO que alterar?");
  console.log(" 1. Km");
  console.log(" 2. Observacoes gerais");
  console.log(" 3. Servicos pendentes");
  console.log(" 4. Outros");
  console.log(" 5. Itens verificados");
  const sub = await perguntar(rl, "Escolha: ");

  let campos;
  if (sub === "1") {
    const km = await lerInteiro(rl, "Novo km: ");
    if (km === null) { console.log("Km invalido."); return; }
    campos = { km };
  } else if (sub === "2") {
    campos = { observacoes: await perguntar(rl, "Novas observacoes: ") };
  } else if (sub === "3") {
    campos = { servicos_pendentes: await perguntar(rl, "Novos servicos pendentes: ") };
  } else if (sub === "4") {
    campos = { outros: await perguntar(rl, "Novo texto: ") };
  } else if (sub === "5") {
    campos = { itens_verificados: await perguntarItens(rl) };
  } else {
    console.log("Opcao invalida."); return;
  }

  await mongo.alterarLaudo(laudos, idOS, campos);
  console.log("Laudo alterado.");
}

// 12. Excluir laudo
async function opExcluirLaudo({ rl, laudos }) {
  const idOS = await lerInteiro(rl, "Numero da OS do laudo: ");
  if (idOS === null) { console.log("Numero invalido."); return; }
  if (!(await confirmar(rl, "Excluir o laudo da OS " + idOS + "?"))) { console.log("Cancelado."); return; }
  const apagou = await mongo.excluirLaudo(laudos, idOS);
  console.log(apagou ? "Laudo excluido." : "Nenhum laudo para esta OS.");
}

// =====================================================
// 13. INTEGRAÇÃO: dados do MySQL + MongoDB juntos
// =====================================================
async function opDetalhes({ rl, conexao, laudos }) {
  const idOS = await lerInteiro(rl, "Numero da OS: ");
  if (idOS === null) { console.log("Numero invalido."); return; }

  const { os, servicos, pecas, total, laudo } = await detalhesDaOS(conexao, laudos, idOS);
  if (!os) {
    console.log("OS nao encontrada no MySQL.");
    if (laudo) console.log("Atencao: existe um laudo no MongoDB para essa OS (laudo orfao).");
    return;
  }

  console.log("\n===== OS " + os.id_os + " (MySQL) =====");
  console.log("Data:", new Date(os.data_abertura).toLocaleDateString("pt-BR"), "| Status:", os.status);
  console.log("Cliente:", os.cliente);
  console.log("Veiculo:", os.marca, os.modelo, "-", os.placa);
  console.log("Mecanico:", os.mecanico);
  console.log("Nota fiscal:", os.tem_nota ? "emitida" : "nao emitida");
  console.log("\nServicos:");
  console.table(servicos);
  console.log("Pecas:");
  console.table(pecas);
  console.log("TOTAL DA OS: R$", total.total.toFixed(2));

  console.log("\n===== LAUDO (MongoDB) =====");
  if (!laudo) {
    console.log("Esta OS ainda nao tem laudo.");
    return;
  }
  console.log("Data do laudo:", laudo.data.toLocaleDateString("pt-BR"), "| Km:", laudo.km, "| Placa:", laudo.placa);
  console.table(laudo.itens_verificados);
  if (laudo.observacoes) console.log("Observacoes:", laudo.observacoes);
  if (laudo.servicos_pendentes) console.log("Servicos pendentes:", laudo.servicos_pendentes);
  if (laudo.outros) console.log("Outros:", laudo.outros);
}

// =====================================================
// MENU PRINCIPAL
// =====================================================

// Cada opção do menu aponta para a função que a executa
const ACOES = {
  "1": opCadastrar, "2": opAbrirOS, "3": opListarOS, "4": opAlterarOS,
  "5": opAdicionar, "6": opExcluirOS, "7": opGerarNota, "8": opListarCadastros,
  "9": opRegistrarLaudo, "10": opConsultarLaudo, "11": opAlterarLaudo,
  "12": opExcluirLaudo, "13": opDetalhes
};

async function main() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const conexao = await sql.conectar();                    // MySQL
  const { cliente, laudos } = await mongo.conectarMongo(); // MongoDB
  const ctx = { rl, conexao, laudos };                     // tudo que as opções precisam

  let opcao = "";
  while (opcao !== "0") {
    console.log(MENU);
    opcao = await perguntar(rl, "Escolha: ");

    if (opcao === "0") {
      console.log("Encerrando...");
    } else if (!Object.hasOwn(ACOES, opcao)) {
      console.log("Opcao invalida.");
    } else {
      try {
        await ACOES[opcao](ctx);
      } catch (erro) {
        console.log(traduzirErro(erro)); // qualquer erro vira mensagem; o menu volta
      }
    }
  }

  await conexao.end();
  await cliente.close();
  rl.close();
}

main().catch(erro => console.error("Erro fatal:", erro.message));
