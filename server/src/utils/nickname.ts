export type NicknameError = 'required' | 'tooShort' | 'tooLong' | 'invalidChars';

const NICKNAME_PATTERN = /^[\p{L}\p{N}]+(?:[ _.'’-][\p{L}\p{N}]+)*$/u;

export function normalizeNickname(value: string): string {
  return value.trim();
}

export function nicknameKey(value: string): string {
  return normalizeNickname(value).toLocaleLowerCase('es');
}

export function validateNicknameShape(raw: string): NicknameError | null {
  const nickname = normalizeNickname(raw);
  if (!nickname) return 'required';
  if (nickname.length < 3) return 'tooShort';
  if (nickname.length > 20) return 'tooLong';
  if (!NICKNAME_PATTERN.test(nickname)) return 'invalidChars';
  return null;
}
