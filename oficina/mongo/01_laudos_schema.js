// Colecao "laudos" do MongoDB: criacao, validacao $jsonSchema e indice
// Executar: mongosh "mongodb://localhost:27017" --file mongo/01_laudos_schema.js

db = db.getSiblingDB("oficina")

db.laudos.drop() // permite rodar o script varias vezes

printjson(db.createCollection("laudos", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      // Campos obrigatorios
      required: ["id_os", "data", "km", "placa"],
      properties: {
        // Elo com o MySQL: mesmo valor da chave primaria id_os da tabela ordem_servico
        id_os: { bsonType: "int" },
        data: { bsonType: "date" },
        // Regra de limite: quilometragem nunca e negativa
        km: { bsonType: "int", minimum: 0 },
        // Regra com expressao regular: placa no formato antigo (ABC1234) ou Mercosul (ABC1D23)
        placa: { bsonType: "string", pattern: "^[A-Z]{3}([0-9]{4}|[0-9][A-Z][0-9]{2})$" },
        observacoes: { bsonType: "string" },
        servicos_pendentes: { bsonType: "string" },
        outros: { bsonType: "string" },
        // Lista de itens verificados: cada item tem nome (lista fixa) e verificado (booleano)
        itens_verificados: {
          bsonType: "array",
          items: {
            bsonType: "object",
            required: ["nome", "verificado"],
            properties: {
              // Regra de limite: enum, so aceita os itens da lista oficial
              nome: { bsonType: "string", enum: ["freios", "pneus", "oleo", "bateria", "luzes", "suspensao"] },
              verificado: { bsonType: "bool" }
            }
          }
        }
      }
    }
  }
}))

// Indice unico em id_os: toda busca de laudo parte do id da OS (vindo do MySQL),
// e o "unique" garante um unico laudo por OS
printjson(db.laudos.createIndex({ id_os: 1 }, { unique: true }))
