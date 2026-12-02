// Testes da validacao do MongoDB: documentos validos e invalidos
// Executar depois do 01: mongosh "mongodb://localhost:27017" --file mongo/02_laudos_testes.js
// Para guardar o resultado: ... --file mongo/02_laudos_testes.js > mongo/resultado_testes.txt

db = db.getSiblingDB("oficina")

// Tenta inserir e imprime ACEITO ou RECUSADO (com o motivo), sem interromper o script
function tentar(descricao, doc) {
  try {
    db.laudos.insertOne(doc)
    print("ACEITO:   " + descricao)
  } catch (e) {
    const motivo = e.code === 121 ? " [validacao $jsonSchema]"
                 : e.code === 11000 ? " [indice unico]" : ""
    print("RECUSADO: " + descricao + motivo)
  }
}

// Documento valido base; cada teste muda so o que quer provar
function laudo(id, mudancas) {
  return Object.assign({
    id_os: NumberInt(id), data: new Date(), km: NumberInt(50000), placa: "ABC1D23",
    itens_verificados: [{ nome: "freios", verificado: true }]
  }, mudancas)
}

print("--- VALIDOS ---")
// Laudo completo da OS 1 (existe no MySQL): fica no banco para a demonstracao da integracao
tentar("laudo completo da OS 1", laudo(1, {
  observacoes: "Cliente relatou barulho ao frear",
  servicos_pendentes: "Trocar pastilhas na proxima visita",
  outros: "Estepe sem calibragem",
  itens_verificados: [
    { nome: "freios", verificado: true },
    { nome: "pneus", verificado: true },
    { nome: "oleo", verificado: true },
    { nome: "bateria", verificado: false }
  ]
}))
// So com os campos obrigatorios e placa no formato antigo
tentar("laudo minimo, placa antiga", { id_os: NumberInt(60), data: new Date(), km: NumberInt(0), placa: "QWE4567" })
db.laudos.deleteOne({ id_os: 60 }) // limpa o teste para nao deixar laudo de OS inexistente

print("--- INVALIDOS ---")
const semKm = laudo(51, {}); delete semKm.km
tentar("campo obrigatorio faltando (km)", semKm)
tentar("tipo errado (km texto)", laudo(52, { km: "muito" }))
tentar("regra minimum (km negativo)", laudo(53, { km: NumberInt(-5) }))
tentar("regex: placa em minusculas", laudo(54, { placa: "abc1d23" }))
tentar("regex: placa com hifen", laudo(55, { placa: "ABC-1234" }))
tentar("regex: formatos misturados", laudo(56, { placa: "ABC12D3" }))
tentar("enum: item fora da lista", laudo(57, { itens_verificados: [{ nome: "rodas", verificado: true }] }))
tentar("tipo errado: verificado como texto", laudo(58, { itens_verificados: [{ nome: "freios", verificado: "sim" }] }))
tentar("item sem o campo verificado", laudo(59, { itens_verificados: [{ nome: "freios" }] }))
tentar("indice unico: segundo laudo da OS 1", laudo(1, {}))
