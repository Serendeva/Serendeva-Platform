import { describe, expect, it } from 'vitest';
import { PasswordService } from '../services/password.service';

describe('PasswordService', () => {
  const service = new PasswordService();

  it('should verify a password against its own hash', async () => {
    const hash = await service.hash('SecureP@ss123');
    await expect(service.verify(hash, 'SecureP@ss123')).resolves.toBe(true);
  });

  it('should reject an incorrect password', async () => {
    const hash = await service.hash('SecureP@ss123');
    await expect(service.verify(hash, 'wrong-password')).resolves.toBe(false);
  });

  it('should produce a different hash each time (random salt)', async () => {
    const [a, b] = await Promise.all([
      service.hash('SecureP@ss123'),
      service.hash('SecureP@ss123'),
    ]);
    expect(a).not.toBe(b);
  });
});
