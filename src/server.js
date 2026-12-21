const http = require('http');
const { Server } = require('socket.io');
const app = require('./app');
const notificationSocket = require('./sockets/notificationSocket');

const server = http.createServer(app);
const io = new Server(server);
io.engine.use(app.sessionMiddleware);
notificationSocket.init(io);
const port = Number(process.env.PORT || 3000);

server.io = io;

if (require.main === module) {
  server.listen(port, () => {
    console.log(`Server listening on port ${port}`);
  });
}

module.exports = server;
