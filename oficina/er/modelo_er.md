# Modelo ER (MySQL)

Diagrama em Mermaid, para gerar uma imagem, cole o bloco em https://mermaid.live e exporte como PNG ou SVG.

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

    CLIENTE {
        int id_cliente PK
        string nome
        string telefone
        string email
    }
    VEICULO {
        int id_veiculo PK
        int id_cliente FK
        string placa UK
        string marca
        string modelo
        int ano
    }
    MECANICO {
        int id_mecanico PK
        string nome
        string especialidade
    }
    ORDEM_SERVICO {
        int id_os PK
        int id_veiculo FK
        int id_mecanico FK
        date data_abertura
        string status
    }
    SERVICO {
        int id_servico PK
        string descricao
        decimal preco_atual
    }
    PECA {
        int id_peca PK
        string nome
        decimal preco_atual
        int estoque
    }
    OS_SERVICO {
        int id_os PK, FK
        int id_servico PK, FK
        decimal preco_cobrado
        string status_aprovacao
    }
    OS_PECA {
        int id_os PK, FK
        int id_peca PK, FK
        int quantidade
        decimal preco_unitario
    }
    NOTA_FISCAL {
        int id_nota PK
        int id_os FK, UK
        date data_emissao
        string status_pagamento
    }
```

## Relacionamentos

| Relacionamento | Tipo | Implementação |
|---|---|---|
| Cliente possui veículos | 1:N | FK `id_cliente` em `veiculo` |
| Veículo tem ordens de serviço | 1:N | FK `id_veiculo` em `ordem_servico` |
| Mecânico é responsável por ordens de serviço | 1:N | FK `id_mecanico` em `ordem_servico` |
| Ordem de serviço contém serviços | N:N | tabela associativa `os_servico` |
| Ordem de serviço usa peças | N:N | tabela associativa `os_peca` |
| Ordem de serviço gera nota fiscal | 1:1 | FK `id_os` única em `nota_fiscal` |
