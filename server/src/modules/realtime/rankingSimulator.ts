export function rankingDatabaseAllowed(databaseUrl: string): boolean {
  try {
    const name = new URL(databaseUrl).pathname.replace(/^\//, '');
    return name === 'quiz_challenge_test' || name === 'quiz_challenge_e2e';
  } catch {
    return false;
  }
}

export function assertRankingTestDatabase(databaseUrl: string): void {
  if (!rankingDatabaseAllowed(databaseUrl)) {
    throw new Error('El simulador solo puede usar quiz_challenge_test o quiz_challenge_e2e.');
  }
}
