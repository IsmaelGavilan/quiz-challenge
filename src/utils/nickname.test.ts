import { describe, expect, it } from 'vitest';
import { validateNickname } from '../utils/nickname';

describe('apodo', () => {
  it('valida longitud, caracteres y duplicados locales', () => {
    expect(validateNickname('   ', ['Ana'])).toBe('required');
    expect(validateNickname('ab', [])).toBe('tooShort');
    expect(validateNickname('a'.repeat(21), [])).toBe('tooLong');
    expect(validateNickname('Ana!!', [])).toBe('invalidChars');
    expect(validateNickname('  Laia ', ['laia'])).toBe('duplicate');
    expect(validateNickname(' Ana María ', [])).toBeNull();
  });
});
