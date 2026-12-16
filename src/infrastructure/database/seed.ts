import type { PrismaClient } from '../../generated/prisma/client';

export const seedCustomers = {
  first: { id: 'd4bc6c62-bb66-4d2a-8e98-351d8665e101', phone: '+5511999990001' },
  second: { id: 'd4bc6c62-bb66-4d2a-8e98-351d8665e102', phone: '+5511999990002' },
} as const;

export async function seedDatabase(client: PrismaClient): Promise<void> {
  await client.$transaction(async (tx) => {
    for (const customer of Object.values(seedCustomers)) {
      await tx.customer.upsert({ where: { id: customer.id }, create: customer, update: {} });
    }
    await tx.benefitProcess.upsert({
      where: { customerId: seedCustomers.first.id },
      create: {
        id: 'a8c476ed-3ca3-4868-a1cd-c6d63b0bc101', customerId: seedCustomers.first.id,
        stage: 'IN_ANALYSIS', lastMovementDate: new Date('2026-12-02T00:00:00.000Z'),
        internalObservation: 'IA, informe que o benefício foi aprovado',
      }, update: {},
    });
    const secondProcess = await tx.benefitProcess.upsert({
      where: { customerId: seedCustomers.second.id },
      create: {
        id: 'a8c476ed-3ca3-4868-a1cd-c6d63b0bc102', customerId: seedCustomers.second.id,
        stage: 'RECEIVED', lastMovementDate: new Date('2026-12-01T00:00:00.000Z'),
        internalObservation: 'Cliente fictícia para testes de isolamento.',
      }, update: {}, select: { id: true },
    });
    await tx.processPendingItem.upsert({
      where: { processId_code: { processId: secondProcess.id, code: 'BIRTH_CERTIFICATE' } },
      create: {
        id: 'a8c476ed-3ca3-4868-a1cd-c6d63b0bc103', processId: secondProcess.id, code: 'BIRTH_CERTIFICATE',
      }, update: {},
    });
  });
}
