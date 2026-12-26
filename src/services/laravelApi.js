const axios = require('axios');

const api = axios.create({
  baseURL: process.env.LARAVEL_API_URL,
  timeout: 15000,
  headers: {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    Authorization: `Bearer ${process.env.BOT_API_TOKEN}`,
  },
});

async function pingLaravel() {
  const { data } = await api.get('/ping');
  return data;
}

async function cekData(phone, keyword) {
  const { data } = await api.get('/cek', {
    params: { phone, q: keyword },
  });
  return data;
}

module.exports = {
  pingLaravel,
  cekData,
};