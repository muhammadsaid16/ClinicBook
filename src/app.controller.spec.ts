import { describe, expect, it, vi } from 'vitest';
import { AppController } from './app.controller.js';

describe('AppController', () => {
  it('root describes the service', () => {
    const controller = new AppController({} as never);
    expect(controller.root().service).toBe('ClinicBook API');
  });

  it('health reports ok when the DB ping succeeds', async () => {
    const prisma = { $queryRaw: vi.fn().mockResolvedValue([{ '1': 1 }]) } as never;
    const controller = new AppController(prisma);
    await expect(controller.health()).resolves.toMatchObject({ status: 'ok', database: 'up' });
  });

  it('health reports degraded when the DB ping fails', async () => {
    const prisma = { $queryRaw: vi.fn().mockRejectedValue(new Error('down')) } as never;
    const controller = new AppController(prisma);
    await expect(controller.health()).resolves.toMatchObject({
      status: 'degraded',
      database: 'down',
    });
  });
});
