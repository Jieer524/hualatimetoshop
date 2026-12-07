import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { generateVapidKeys } from '@portable/web-push';

const keyFile = resolve('.env.vapid.local');
const appEnvFile = resolve('.env.local');

if (existsSync(keyFile)) {
  throw new Error('A VAPID key pair already exists. Keep it stable so devices remain subscribed.');
}
if (!existsSync(appEnvFile)) {
  throw new Error('Create .env.local from .env.example before generating VAPID keys.');
}

const { publicKey, privateKey } = await generateVapidKeys();
const appEnv = readFileSync(appEnvFile, 'utf8');
const publicEntry = `VITE_VAPID_PUBLIC_KEY=${publicKey}`;
const updatedAppEnv = /^VITE_VAPID_PUBLIC_KEY=.*$/m.test(appEnv)
  ? appEnv.replace(/^VITE_VAPID_PUBLIC_KEY=.*$/m, publicEntry)
  : `${appEnv.trimEnd()}\n${publicEntry}\n`;

writeFileSync(keyFile, `VAPID_PUBLIC_KEY=${publicKey}\nVAPID_PRIVATE_KEY=${privateKey}\n`, {
  flag: 'wx',
  mode: 0o600,
});
writeFileSync(appEnvFile, updatedAppEnv);
console.log('Created a private VAPID backup and configured the public app key.');
