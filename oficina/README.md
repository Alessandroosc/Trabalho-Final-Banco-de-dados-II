# Oficina Mecânica — Banco de Dados II

Aplicação de terminal que gerencia ordens de serviço de uma oficina mecânica usando **dois bancos de dados**: MySQL (relacional) e MongoDB (não relacional).

## Integrantes

- [Alessandro de Souza Carvalho]

## Tema

Gerenciamento de uma oficina mecânica: cadastro de clientes e veículos, abertura de ordens de serviço (OS) com serviços e peças, controle de estoque, aprovação de serviços pelo cliente, geração de nota fiscal e laudo de inspeção do veículo.

## Tecnologias

| Item | Escolha |
|---|---|
| Linguagem | JavaScript (Node.js) |
| SGBD relacional | MySQL 8.0.16 ou superior |
| Banco não relacional | MongoDB |
| Bibliotecas | `mysql2` e `mongodb` |

## Como executar

**Pré-requisitos:** Node.js, MySQL 8.0.16+ (a versão importa por causa das restrições `CHECK`), MongoDB e o `mongosh`, todos instalados e rodando localmente.

```
git clone [URL do repositório]
cd [pasta do projeto]
npm install
```

1. Copie `src/config.example.js` para `src/config.js` e ajuste usuário e senha do MySQL. A opção `allowPublicKeyRetrieval` é usada porque o MySQL roda em `localhost`; em um servidor remoto o correto seria usar TLS.
2. Crie o banco relacional, com dados de exemplo:
   ```
   mysql -u root -p < sql\schema.sql
   ```
3. Crie a coleção do MongoDB (validação `$jsonSchema` e índice) e rode os testes de validação:
   ```
   mongosh "mongodb://localhost:27017" --file mongo/01_laudos_schema.js
   mongosh "mongodb://localhost:27017" --file mongo/02_laudos_testes.js
   ```
4. Inicie a aplicação:
   ```
   node src/index.js
   ```

## Estrutura do projeto

```
sql/schema.sql              criação do banco relacional + dados de exemplo
sql/consultas.sql           consultas com JOIN
mongo/01_laudos_schema.js   coleção, $jsonSchema e índice
mongo/02_laudos_testes.js   documentos válidos e inválidos
mongo/resultado_testes.txt  saída da execução dos testes do MongoDB
er/modelo_er.md             modelo entidade-relacionamento (Mermaid)
src/mysql.js                acesso ao MySQL (consultas, JOIN, transações)
src/mongo.js                acesso ao MongoDB (CRUD do laudo)
src/integracao.js           funcionalidade que une os dois bancos
src/index.js                menu do terminal
```

## Modelo ER (MySQL)

O diagrama completo, com todos os atributos e a tabela de relacionamentos, está em [`er/modelo_er.md`](er/modelo_er.md). Resumo:

```mermaid
erDiagram
    CLIENTE ||--o{ VEICULO : possui
    VEICULO ||--o{ ORDEM_SERVICO : "e atendido em"
    MECANICO ||--o{ ORDEM_SERVICO : responsavel
    ORDEM_SERVICO ||--o{ OS_SERVICO : contem
    SERVICO ||--o{ OS_SERVICO : "aparece em"
    ORDEM_SERVICO ||--o{ OS_PECA : usa
    PECA ||--o{ OS_PECA : "aparece em"
    ORDEM_SERVICO ||--o| NOTA_FISCAL : gera
```

## Como os dois bancos são usados

| Banco | O que guarda | Operações na aplicação |
|---|---|---|
| **MySQL** | clientes, veículos, mecânicos, catálogo de serviços e peças, ordens de serviço, serviços e peças de cada OS (com preço), notas fiscais | inclusão, consulta, alteração e exclusão de OS; consultas com `JOIN`; transações |
| **MongoDB** | laudo de inspeção de cada OS (itens verificados, observações, serviços pendentes) | inclusão, consulta, alteração e exclusão de laudos, com validação `$jsonSchema` |

## Por que cada dado está em cada banco

**MySQL (relacional):** clientes, veículos, OS, serviços, peças e notas têm estrutura fixa e relacionamentos fortes (um cliente tem vários veículos, uma OS tem vários serviços e peças). Também envolvem **valores monetários e estoque**, que exigem integridade referencial (chaves estrangeiras), restrições (`CHECK`, `UNIQUE`) e **transações** (por exemplo, adicionar uma peça à OS e descontar do estoque tem que acontecer junto ou não acontecer).

**MongoDB (não relacional):** o laudo é um documento que se lê sempre como um bloco, com uma lista de itens de tamanho variável (embutida no próprio documento), textos livres e sem relacionamentos fortes com outras entidades. Cada laudo pode ter um conjunto diferente de itens e observações, sem alterar a estrutura de tabelas.

## Integração entre os bancos

O elo é o **`id_os`**: a chave primária da OS no MySQL é guardada em cada laudo no MongoDB.

- **Detalhes completos da OS (opção 13):** busca no MySQL a OS, o cliente, o veículo, o mecânico, os serviços, as peças e o total; busca no MongoDB o laudo pelo `id_os`; e mostra tudo junto.
- **Registrar laudo (opção 9):** confere no MySQL se a OS existe e sugere a placa do veículo cadastrado.
- **Excluir OS (opção 6):** consulta o MongoDB e recusa a exclusão se a OS ainda tem laudo, evitando laudo órfão.

## Regras de negócio

- Uma OS com **nota fiscal não pode ser alterada nem excluída**.
- A nota só pode ser gerada com a OS **finalizada**, e cada OS tem no máximo uma nota.
- Só serviços **aprovados** pelo cliente entram no total.
- O preço do serviço ou da peça é **copiado do catálogo** para a OS no momento em que entra nela; reajustes de tabela não alteram OS antigas.
- O estoque é descontado ao adicionar a peça e devolvido ao remover a peça ou excluir a OS (em transação). O banco impede estoque negativo.

## Validação do MongoDB (`$jsonSchema`)

| Requisito | Onde |
|---|---|
| Campos obrigatórios | `id_os`, `data`, `km`, `placa` |
| Validação de tipos | `int`, `date`, `string`, `array`, `bool` |
| Regras de limite | `minimum: 0` no `km`; `enum` no nome dos itens verificados |
| `pattern` (regex) | placa: `^[A-Z]{3}([0-9]{4}\|[0-9][A-Z][0-9]{2})$` (formato antigo ou Mercosul) |
| Índice | `{ id_os: 1 }`, único |

**Regex da placa:** três letras maiúsculas, seguidas de quatro números (formato antigo, `ABC1234`) ou de número, letra e dois números (Mercosul, `ABC1D23`).

**Por que o índice em `id_os`:** toda busca de laudo parte do id da OS vindo do MySQL; o índice evita percorrer a coleção inteira. Por ser único, garante um laudo por OS.

## Como verificar os requisitos

| Requisito | Onde ver |
|---|---|
| 3 ou mais tabelas relacionadas, chaves primárias e estrangeiras | `sql/schema.sql` (9 tabelas) e `er/modelo_er.md` |
| Inclusão, consulta, alteração e exclusão no MySQL | `node src/index.js`: opções 1 a 8 |
| Consulta com `JOIN` | `sql/consultas.sql`; `listarOS` e `totalOS` em `src/mysql.js`; opção 3 do menu |
| Inclusão, consulta, alteração e exclusão no MongoDB | `node src/index.js`: opções 9 a 12 (`src/mongo.js`) |
| `$jsonSchema`, campos obrigatórios, tipos, `minimum`/`enum` e `pattern` | `mongo/01_laudos_schema.js` |
| Documentos inválidos recusados | `mongo/02_laudos_testes.js`; resultado em `mongo/resultado_testes.txt` |
| Índice e sua finalidade | `mongo/01_laudos_schema.js` e a seção "Validação do MongoDB" acima |
| Integração entre os bancos | opção 13 do menu (`src/integracao.js`) |

**Para ver a validação funcionando pela aplicação:** na opção 9 (registrar laudo), informe um km negativo ou a placa `ABC-123`; o MongoDB recusa o documento.

## Menu da aplicação

| Opção | Função | Banco |
|---|---|---|
| 1 | Cadastrar cliente + veículo | MySQL |
| 2 | Abrir OS | MySQL |
| 3 | Listar OS | MySQL |
| 4 | Alterar OS | MySQL |
| 5 | Adicionar serviço/peça à OS | MySQL |
| 6 | Excluir OS | MySQL (consulta o MongoDB) |
| 7 | Gerar nota fiscal | MySQL |
| 8 | Listar mecânicos, serviços e peças | MySQL |
| 9 a 12 | Registrar, consultar, alterar e excluir laudo | MongoDB |
| 13 | Detalhes completos da OS | MySQL + MongoDB |
