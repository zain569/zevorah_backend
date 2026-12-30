import { describe, expect, it, vi } from 'vitest';
import { StoreOperationsService } from './store-operations.service.js';

function makeService() {
  const settingsRepository = {
    findOneBy: vi.fn().mockResolvedValue(null),
    create: vi.fn((value: unknown) => value),
    save: vi.fn(async (value: unknown) => value),
  };
  const service = Object.create(StoreOperationsService.prototype) as StoreOperationsService;
  Object.defineProperty(service, 'settingsRepository', { value: settingsRepository });
  return { service, settingsRepository };
}

describe('StoreOperationsService website settings', () => {
  it('saves normalized shipping policy for checkout', async () => {
    const { service, settingsRepository } = makeService();

    await service.saveSettings({
      shipping: { fee: '250.5', freeShippingThreshold: '5000' },
    });

    expect(settingsRepository.save).toHaveBeenCalledWith({
      key: 'shipping',
      value: { fee: 250.5, freeShippingThreshold: 5000 },
    });
  });

  it.each([
    ['not an object', []],
    ['negative fee', { fee: -1 }],
    ['negative threshold', { fee: 100, freeShippingThreshold: -1 }],
    ['fee above the supported maximum', { fee: 100_000_000 }],
  ])('rejects invalid shipping policy: %s', async (_label, shipping) => {
    const { service, settingsRepository } = makeService();

    await expect(service.saveSettings({ shipping })).rejects.toThrow();
    expect(settingsRepository.save).not.toHaveBeenCalled();
  });
});
