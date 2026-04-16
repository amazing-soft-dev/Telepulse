import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import { TelegramClient } from 'telegram';
import { StringSession } from 'telegram/sessions/index.js';
import { Api } from 'telegram/tl/index.js';
import { addMinutes, isAfter, parseISO } from 'date-fns';
import { ActivityLog, ScheduledMessage, TelegramAccount } from './src/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const API_ID = Number(process.env.TELEGRAM_API_ID) || 0;
const API_HASH = process.env.TELEGRAM_API_HASH || '';

async function startServer() {
  const app = express();
  const httpServer = createServer(app);
  const io = new Server(httpServer, {
    cors: {
      origin: '*',
    },
  });

  app.use(express.json());

  // In-memory data (In production, use a Database)
  let accounts: TelegramAccount[] = [];
  let scheduledMessages: ScheduledMessage[] = [];
  let logs: ActivityLog[] = [];
  const activeClients: Map<string, TelegramClient> = new Map();

  // Helper: Add Log
  const addLog = (accountId: string, type: ActivityLog['type'], message: string, details?: string) => {
    const log: ActivityLog = {
      id: Math.random().toString(36).substr(2, 9),
      timestamp: new Date().toISOString(),
      type,
      accountId,
      message,
      details,
    };
    logs.push(log);
    if (logs.length > 500) logs.shift(); // Keep last 500
    io.emit('new_log', log);
    console.log(`[${type.toUpperCase()}] ${message}`);
  };

  // Telegram Login Flow (Simplified)
  app.post('/api/telegram/auth/send-code', async (req, res) => {
    const phoneNumber = req.body.phoneNumber || process.env.TELEGRAM_PHONE_NUMBER;
    try {
      if (!phoneNumber) throw new Error("Phone number is required (provide in UI or .env)");
      
      const client = new TelegramClient(new StringSession(''), API_ID, API_HASH, {
        connectionRetries: 5,
      });
      await client.connect();
      const { phoneCodeHash } = await client.sendCode({ apiId: API_ID, apiHash: API_HASH }, phoneNumber);
      
      // Store temporary client
      const tempId = Math.random().toString(36).substr(2, 9);
      activeClients.set(tempId, client);

      res.json({ tempId, phoneCodeHash });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.post('/api/telegram/auth/sign-in', async (req, res) => {
    const { tempId, phoneCodeHash, code, password } = req.body;
    const phoneNumber = req.body.phoneNumber || process.env.TELEGRAM_PHONE_NUMBER;
    try {
      if (!phoneNumber) throw new Error("Phone number is required");

      const client = activeClients.get(tempId);
      if (!client) throw new Error('Session expired');

      await (client as any).signIn({
        phoneNumber,
        phoneCodeHash,
        phoneCode: code,
        password: async () => password,
        onError: (err: any) => { throw err; },
      });

      const me = await client.getMe() as Api.User;
      const sessionString = client.session.save() as unknown as string;

      const account: TelegramAccount = {
        id: me.id.toString(),
        name: `${me.firstName || ''} ${me.lastName || ''}`.trim() || me.username || 'Unknown',
        phoneNumber,
        session: sessionString,
      };

      accounts.push(account);
      activeClients.set(account.id, client);
      activeClients.delete(tempId);

      addLog(account.id, 'success', `Account added: ${account.name}`);
      res.json(account);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get('/api/accounts', (req, res) => res.json(accounts));

  app.get('/api/accounts/:id/groups', async (req, res) => {
    const { id } = req.params;
    try {
      const client = activeClients.get(id);
      if (!client) throw new Error('Client not found or disconnected');
      
      const dialogs = await client.getDialogs();
      const groups = dialogs
        .filter(d => d.isGroup || d.isChannel)
        .map(d => ({
          id: d.id?.toString(),
          title: d.title,
          username: (d.entity as any)?.username,
        }));
      
      res.json(groups);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.post('/api/messages/schedule', (req, res) => {
    const message: ScheduledMessage = {
      ...req.body,
      id: Math.random().toString(36).substr(2, 9),
      status: 'pending',
    };
    scheduledMessages.push(message);
    res.json(message);
  });

  app.get('/api/messages', (req, res) => res.json(scheduledMessages));
  app.get('/api/logs', (req, res) => res.json(logs));

  // Scheduler Loop
  setInterval(async () => {
    const now = new Date();
    for (const msg of scheduledMessages) {
      if (msg.status === 'pending' && isAfter(now, parseISO(msg.scheduledTime))) {
        msg.status = 'running';
        
        const client = activeClients.get(msg.accountId);
        if (!client) {
          addLog(msg.accountId, 'error', `Scheduler failed: Client not found for message ${msg.id}`);
          msg.status = 'failed';
          continue;
        }

        try {
          for (const groupId of msg.groupIds) {
            // Human-like simulation: Random delay between groups
            const delay = Math.floor(Math.random() * 5000) + 2000;
            await new Promise(r => setTimeout(r, delay));

            // Bypass duplication: Add prefix/suffix
            const textToSend = `${msg.prefix}\n${msg.text || ''}\n${msg.suffix}`.trim();
            
            await client.sendMessage(groupId, { message: textToSend });
            addLog(msg.accountId, 'info', `Sent message to group ${groupId}`);
          }

          msg.lastRun = now.toISOString();
          
          if (msg.intervalMinutes > 0) {
            // Schedule next run with jitter
            const maxNegativeJitter = Math.max(msg.intervalMinutes - 1, 0);
            const safeJitterWindow = Math.min(Math.max(msg.jitterMinutes, 0), maxNegativeJitter);
            const jitter = (Math.random() * 2 - 1) * safeJitterWindow;
            const minutesUntilNextRun = Math.max(1, msg.intervalMinutes + jitter);
            const nextTime = addMinutes(now, minutesUntilNextRun);
            msg.scheduledTime = nextTime.toISOString();
            msg.status = 'pending';
            addLog(msg.accountId, 'info', `Message rescheduled for ${nextTime.toISOString()}`);
          } else {
            msg.status = 'completed';
          }
          
          io.emit('message_updated', msg);
        } catch (error: any) {
          addLog(msg.accountId, 'error', `Failed to send message: ${error.message}`);
          msg.status = 'failed';
          io.emit('message_updated', msg);
        }
      }
    }
  }, 10000); // Check every 10 seconds


  // Vite & Static assets
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => res.sendFile(path.join(distPath, 'index.html')));
  }

  const PORT = 3000;
  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
