// Copie este arquivo para config.js e ajuste usuario e senha do MySQL
module.exports = {
  mysql: {
    host: "localhost",
    user: "root",
    password: "",
    database: "oficina",
    allowPublicKeyRetrieval: true // MySQL local: permite buscar a chave de login (em servidor remoto, usar TLS)
  },
  mongo: {
    url: "mongodb://localhost:27017",
    database: "oficina"
  }
};
