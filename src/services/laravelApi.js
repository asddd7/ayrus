const axios = require('axios');

const workerBaseUrl = process.env.WORKER_API_URL;

const workerApi = axios.create({
  baseURL: workerBaseUrl,
  timeout: 15000,
  headers: {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    Authorization: `Bearer ${process.env.BOT_API_TOKEN}`,
  },
});

async function sendInboundToWorker({ messageId, sender, jid, text }) {
  const { data } = await workerApi.post('/whatsapp/inbound', {
    message_id: messageId,
    sender,
    jid,
    text,
  });
  return data;
}

async function fetchOutboxFromWorker() {
  const { data } = await workerApi.get('/whatsapp/outbox');
  return data?.items || [];
}

async function ackOutboxMessage(messageId) {
  const { data } = await workerApi.post('/whatsapp/outbox/ack', {
    message_id: messageId,
  });
  return data;
}

module.exports = {
  sendInboundToWorker,
  fetchOutboxFromWorker,
  ackOutboxMessage,
};