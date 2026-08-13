/**
 * Leitura de colunas JSONB.
 *
 * O cliente SQL do Bun devolve `jsonb` como **string**, não como objeto já desserializado.
 * Sem esta conversão, uma `BuildSpec` lida do banco chega como texto e só falha lá na
 * frente — dentro da engine, no meio de uma partida, com uma mensagem que não menciona
 * JSON. Toda leitura de coluna JSONB passa por aqui.
 *
 * Aceita objeto também: se o driver mudar de comportamento, nada quebra.
 */
export function parseJson<T>(value: unknown): T {
  if (typeof value === 'string') return JSON.parse(value) as T
  return value as T
}
