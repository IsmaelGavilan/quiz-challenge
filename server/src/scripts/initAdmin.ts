import '../config/env.js';
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { fileURLToPath } from 'node:url';
import { prisma } from '../plugins/prisma.js';
import { AppError } from '../utils/errors.js';
import { createInitialSuperAdmin } from '../modules/admin/initialAdmin.js';
import { assertPasswordPolicy, isValidUsername } from '../modules/admin/passwords.js';

const promptScript = fileURLToPath(new URL('../../scripts/initAdminPrompt.ps1', import.meta.url));
const usernameArg = process.argv.find((arg, index) => index >= 2 && !arg.startsWith('-'))?.trim();

function readWindowsAccount(initialUsername: string): { username: string; password: string; again: string } {
  const result = spawnSync('powershell.exe', ['-NoProfile', '-STA', '-File', promptScript], {
    encoding: 'utf8',
    windowsHide: false,
    env: { ...process.env, QUIZ_ADMIN_USER: initialUsername },
  });
  if (result.status === 2) {
    throw new Error('Alta cancelada.');
  }
  const lines = (result.stdout ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (result.error || result.status !== 0 || lines.length < 3) {
    const detail = result.stderr?.trim();
    throw new Error(detail ? `No se ha podido abrir la ventana para crear el administrador. ${detail}` : 'No se ha podido abrir la ventana para crear el administrador.');
  }
  const decode = (line: string) => Buffer.from(line, 'base64').toString('utf8');
  return {
    username: decode(lines[0] ?? '').trim(),
    password: decode(lines[1] ?? ''),
    again: decode(lines[2] ?? ''),
  };
}

async function readLine(prompt: string): Promise<string> {
  const rl = createInterface({ input, output });
  try {
    return (await rl.question(`${prompt}: `)).trim();
  } finally {
    rl.close();
  }
}

async function readHidden(prompt: string): Promise<string> {
  if (!input.isTTY) {
    console.error('Ejecuta este comando en una terminal interactiva.');
    process.exit(1);
  }
  output.write(`${prompt}: `);
  input.setRawMode(true);
  let value = '';
  return new Promise((resolve, reject) => {
    const onData = (buf: Buffer) => {
      const char = buf.toString('utf8');
      if (char === '\u0003') {
        input.setRawMode(false);
        reject(new Error('cancelado'));
        return;
      }
      if (char === '\r' || char === '\n') {
        input.setRawMode(false);
        input.off('data', onData);
        output.write('\n');
        resolve(value);
        return;
      }
      if (char === '\u007f' || char === '\b') {
        value = value.slice(0, -1);
        return;
      }
      value += char;
    };
    input.on('data', onData);
  });
}

const existing = await prisma.adminUser.count({ where: { role: 'SUPER_ADMIN' } });
if (existing > 0) {
  console.error('Ya existe un superadministrador. El alta inicial no crea otra cuenta.');
  await prisma.$disconnect();
  process.exit(1);
}

try {
  const account = process.platform === 'win32' ? readWindowsAccount(usernameArg ?? '') : null;
  const username = account?.username || usernameArg || (await readLine('Usuario'));
  const password = account?.password ?? (await readHidden('Contraseña (no se muestra)'));
  const again = account?.again ?? (await readHidden('Repite la contraseña'));
  if (!isValidUsername(username)) {
    console.error('El usuario debe tener entre 3 y 32 caracteres: letras, números, punto, guion o guion bajo.');
    process.exitCode = 1;
  } else if (password !== again) {
    console.error('Las contraseñas no coinciden.');
    process.exitCode = 1;
  } else {
    let passwordOk = true;
    try {
      assertPasswordPolicy(password);
    } catch {
      console.error('La contraseña debe tener entre 12 y 200 caracteres.');
      process.exitCode = 1;
      passwordOk = false;
    }
    if (passwordOk) {
      const created = await createInitialSuperAdmin(username, password);
      console.log(`Superadministrador ${created.username} creado. Ya puedes entrar en /admin/login.`);
    }
  }
} catch (error) {
  if (error instanceof AppError && error.code === 'SUPER_ADMIN_EXISTS') {
    console.error('Ya existe un superadministrador. El alta inicial no crea otra cuenta.');
  } else if (error instanceof AppError) {
    console.error(error.message);
  } else if (error instanceof Error) {
    console.error(error.message);
  } else {
    console.error('No se pudo crear el administrador.');
  }
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
