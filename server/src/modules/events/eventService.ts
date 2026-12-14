import type { DepartmentDto, EventDto } from '../../../../shared/contracts.js';
import { AppError } from '../../utils/errors.js';
import { prisma } from '../../plugins/prisma.js';

const OPEN_FOR_REGISTRATION = new Set(['REGISTRATION_OPEN', 'QUALIFYING_ACTIVE']);

export async function getCurrentEvent() {
  const event = await prisma.event.findFirst({ orderBy: { createdAt: 'asc' } });
  if (!event) throw new AppError(503, 'EVENT_UNAVAILABLE', 'El evento no está preparado.');
  return event;
}

export function toEventDto(event: {
  id: string;
  name: string;
  status: string;
  numberOfQuestions: number;
  numberOfFinalists: number;
}): EventDto {
  return {
    id: event.id,
    name: event.name,
    status: event.status,
    numberOfQuestions: event.numberOfQuestions,
    numberOfFinalists: event.numberOfFinalists,
  };
}

export async function listDepartments(): Promise<DepartmentDto[]> {
  const event = await getCurrentEvent();
  const departments = await prisma.department.findMany({
    where: { eventId: event.id },
    orderBy: { name: 'asc' },
  });
  return departments
    .filter((department) => department.isActive)
    .map((department) => ({ id: department.slug, name: department.name }));
}

export function assertRegistrationOpen(status: string): void {
  if (!OPEN_FOR_REGISTRATION.has(status)) {
    throw new AppError(403, 'REGISTRATION_CLOSED', 'El registro está cerrado.');
  }
}

export function assertQualifyingActive(status: string): void {
  if (status !== 'QUALIFYING_ACTIVE') {
    throw new AppError(403, 'QUALIFYING_CLOSED', 'La clasificatoria no acepta esta operación.');
  }
}
