const express = require('express');
const http = require('http');
const session = require('express-session');
const { Server } = require('socket.io');
const { io: createSocketClient } = require('socket.io-client');
const request = require('supertest');
const notificationSocket = require('../src/sockets/notificationSocket');

let server;
let ioServer;
let socketClients;
let sessionStore;

function connectSocket(url, cookie) {
  const socket = createSocketClient(url, {
    transports: ['websocket'],
    reconnection: false,
    extraHeaders: cookie ? { Cookie: cookie } : undefined
  });
  socketClients.push(socket);
  return socket;
}

function waitForConnect(socket) {
  return new Promise((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('connect_error', reject);
  });
}

beforeEach(async () => {
  socketClients = [];
  sessionStore = new session.MemoryStore();
  const sessionMiddleware = session({
    store: sessionStore,
    secret: 'notification socket test secret',
    resave: false,
    saveUninitialized: false
  });
  const app = express();
  app.use(sessionMiddleware);
  app.post('/login/:id', (req, res) => {
    req.session.user = {
      id: Number(req.params.id),
      role: 'student'
    };
    res.sendStatus(204);
  });

  server = http.createServer(app);
  ioServer = new Server(server);
  ioServer.engine.use(sessionMiddleware);
  notificationSocket.init(ioServer);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
});

afterEach(async () => {
  socketClients.forEach((socket) => socket.disconnect());
  await new Promise((resolve) => ioServer.close(resolve));
});

describe('notificationSocket', () => {
  test('delivers an event only to the authenticated recipient’s private room', async () => {
    const url = `http://127.0.0.1:${server.address().port}`;
    const recipientLogin = await request(server).post('/login/12');
    const otherLogin = await request(server).post('/login/13');
    const recipientCookie = recipientLogin.headers['set-cookie'][0].split(';')[0];
    const otherCookie = otherLogin.headers['set-cookie'][0].split(';')[0];
    const recipient = connectSocket(url, recipientCookie);
    const otherUser = connectSocket(url, otherCookie);
    await Promise.all([waitForConnect(recipient), waitForConnect(otherUser)]);

    const received = new Promise((resolve) => recipient.once('notification', resolve));
    const otherEvents = [];
    otherUser.on('notification', (payload) => otherEvents.push(payload));
    const payload = {
      id: 41,
      message: 'Your application was updated.',
      internshipTitle: 'Software Intern',
      status: 'Shortlisted',
      link: '/student/applications/41'
    };

    expect(notificationSocket.notifyUser(12, payload)).toBe(true);
    await expect(received).resolves.toEqual(payload);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(otherEvents).toEqual([]);
  });

  test('refuses connections without an authenticated session', async () => {
    const url = `http://127.0.0.1:${server.address().port}`;
    const socket = connectSocket(url);

    await expect(waitForConnect(socket)).rejects.toThrow('Authentication required.');
  });
});
