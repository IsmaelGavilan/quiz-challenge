import type { Language } from '@prisma/client';
import type { PlayerState } from '../../../../shared/contracts.js';
import { env } from '../../config/env.js';
import { prisma } from '../../plugins/prisma.js';
import { AppError, isUniqueViolation } from '../../utils/errors.js';
import { normalizeEmail, validateEmail } from '../../utils/email.js';
import { nicknameKey, validateNicknameShape } from '../../utils/nickname.js';
import { randomNickname } from '../../utils/randomNickname.js';
import { generateRecoveryCode, hashRecoveryCode } from '../../utils/recoveryCode.js';
import { assertRegistrationOpen, getCurrentEvent } from '../events/eventService.js';
import { scheduleRankingRefresh } from '../realtime/rankingPublisher.js';
import { readPlayerState } from '../game/playerState.js';

export async function registerParticipant(input: {
  email: string;
  departmentId: string;
  language: Language;
}): Promise<{ state: PlayerState; recoveryCode: string; participantId: string }> {
  const emailError = validateEmail(input.email);
  if (emailError) {
    throw new AppError(400, 'VALIDATION', 'Revisa el correo.', { email: emailError });
  }
  if (!input.departmentId) {
    throw new AppError(400, 'VALIDATION', 'Elige un departamento.', { department: 'required' });
  }
  const email = input.email.trim();
  const emailNormalized = normalizeEmail(email);

  const event = await getCurrentEvent();
  assertRegistrationOpen(event.status);
  const allowedLanguages = new Set(event.languages.split(',').map((item) => item.trim()));
  if (!allowedLanguages.has(input.language)) {
    throw new AppError(400, 'VALIDATION', 'Ese idioma no está disponible.');
  }
  const department = await prisma.department.findFirst({
    where: {
      eventId: event.id,
      isActive: true,
      OR: [{ id: input.departmentId }, { slug: input.departmentId }],
    },
  });
  if (!department) {
    throw new AppError(400, 'VALIDATION', 'Elige un departamento.', { department: 'required' });
  }

  const recoveryCode = await uniqueRecoveryCode();

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const nickname = randomNickname();
    const nicknameError = validateNicknameShape(nickname);
    if (nicknameError) continue;
    try {
      const participant = await prisma.$transaction(async (tx) => {
        const created = await tx.participant.create({
          data: {
            eventId: event.id,
            nickname,
            nicknameNormalized: nicknameKey(nickname),
            departmentId: department.id,
            language: input.language,
            email,
            emailNormalized,
            recoveryCodeHash: hashRecoveryCode(recoveryCode, env.RECOVERY_CODE_PEPPER),
          },
        });
        await tx.gameSession.create({
          data: {
            eventId: event.id,
            participantId: created.id,
            status: 'REGISTERED',
          },
        });
        return created;
      });
      scheduleRankingRefresh(participant.eventId);
      const state = await readPlayerState(participant.id);
      return { state, recoveryCode, participantId: participant.id };
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const existing = await prisma.participant.findFirst({
        where: { eventId: event.id, emailNormalized },
        select: { id: true },
      });
      if (existing) {
        throw new AppError(409, 'EMAIL_TAKEN', 'Este correo ya está registrado.', { email: 'duplicate' });
      }
    }
  }
  throw new AppError(500, 'INTERNAL', 'No se pudo crear el registro.');
}

async function uniqueRecoveryCode(): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = generateRecoveryCode();
    const hash = hashRecoveryCode(code, env.RECOVERY_CODE_PEPPER);
    const existing = await prisma.participant.findUnique({ where: { recoveryCodeHash: hash } });
    if (!existing) return code;
  }
  throw new AppError(500, 'INTERNAL', 'No se pudo crear el registro.');
}
