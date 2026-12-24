export function apiOrigin(value: string | undefined): string {
  if (!value) throw new Error('Configura o endereço da API.');
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('Endereço da API inválido.');
  }
  if (
    parsed.protocol !== 'https:' ||
    !parsed.hostname ||
    parsed.username ||
    parsed.password ||
    parsed.pathname !== '/' ||
    parsed.search ||
    parsed.hash
  )
    throw new Error('A API tem de usar uma origem HTTPS segura.');
  return parsed.origin;
}
