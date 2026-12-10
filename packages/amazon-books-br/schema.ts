import { z } from 'zod';

export function isValidIsbn10Checksum(raw: string): boolean {
  const cleaned = raw.replace(/[-\s]/g, '').toUpperCase();
  if (!/^[0-9]{9}[0-9X]$/.test(cleaned)) return false;

  let sum = 0;
  for (let i = 0; i < 10; i += 1) {
    const char = cleaned[i];
    const value = char === 'X' ? 10 : Number.parseInt(char, 10);
    sum += value * (10 - i);
  }
  return sum % 11 === 0;
}

export function isValidIsbn13Checksum(raw: string): boolean {
  const cleaned = raw.replace(/[-\s]/g, '');
  if (!/^(978|979)[0-9]{10}$/.test(cleaned)) return false;

  let sum = 0;
  for (let i = 0; i < 13; i += 1) {
    const digit = Number.parseInt(cleaned[i], 10);
    sum += digit * (i % 2 === 0 ? 1 : 3);
  }
  return sum % 10 === 0;
}

export function isbn10To13(isbn10: string): string | null {
  const cleaned = isbn10.replace(/[-\s]/g, '').toUpperCase();
  if (!isValidIsbn10Checksum(cleaned)) return null;

  const core = `978${cleaned.slice(0, 9)}`;
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    sum += Number.parseInt(core[i], 10) * (i % 2 === 0 ? 1 : 3);
  }
  const check = (10 - (sum % 10)) % 10;
  return `${core}${check}`;
}

export function isbn13To10(isbn13: string): string | null {
  const cleaned = isbn13.replace(/[-\s]/g, '');
  if (!isValidIsbn13Checksum(cleaned) || !cleaned.startsWith('978')) return null;

  const core = cleaned.slice(3, 12);
  let sum = 0;
  for (let i = 0; i < 9; i += 1) {
    sum += Number.parseInt(core[i], 10) * (10 - i);
  }
  const remainder = 11 - (sum % 11);
  const check = remainder === 10 ? 'X' : remainder === 11 ? '0' : String(remainder);
  return `${core}${check}`;
}

export function isValidCalendarDate(isoDate: string): boolean {
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return false;

  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);

  if (year < 1450 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }

  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

export const IdiomaIdSchema = z.enum([
  'all',
  'pt-BR',
  'en-US',
  'es-ES',
  'fr-FR',
  'de-DE',
  'it-IT',
  'ja-JP',
  'zh-CN',
  'ko-KR',
  'ru-RU',
  'la-LA',
  'nl-NL',
  'pl-PL',
]);

export const LanguageFilterModeSchema = z.enum(['facet', 'none', 'suffix']);

export const IdiomaDisponivelSchema = z.object({
  nome: z.string().min(1),
  browseBinId: z.string().min(1),
  idiomaId: IdiomaIdSchema.nullable(),
});

export const DpSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{10}$/, 'DP/ASIN inválido (esperado 10 caracteres alfanuméricos)');

export const SafeHttpUrlSchema = z
  .string()
  .url()
  .refine((val) => {
    try {
      const u = new URL(val);
      return u.protocol === 'http:' || u.protocol === 'https:';
    } catch {
      return false;
    }
  }, 'URL deve utilizar protocolo http ou https');

export const ItemBuscaSchema = z.object({
  dp: DpSchema,
  titulo: z.string().min(1),
  autor: z.string().nullable(),
  capa: SafeHttpUrlSchema.nullable(),
  url: SafeHttpUrlSchema,
  origem: z.enum(['amazon', 'google-books', 'open-library']).optional(),
});

export const ListaBuscaSchema = z.array(ItemBuscaSchema);

export const OutraEdicaoSchema = z.object({
  formato: z.string().min(1),
  dp: DpSchema,
  url: SafeHttpUrlSchema,
  ativo: z.boolean(),
});

export const DetalhesLivroDadosSchema = z.object({
  dp: DpSchema,
  titulo: z.string().nullable(),
  autor: z.string().nullable(),
  capa: SafeHttpUrlSchema.nullable(),
  formato: z.string().nullable(),
  numeroPaginas: z.number().int().positive().nullable(),
  idioma: z.string().nullable(),
  editora: z.string().nullable(),
  dataPublicacao: z
    .string()
    .refine(isValidCalendarDate, 'Data de publicação inválida no calendário')
    .nullable(),
  idadeLeitura: z.string().nullable(),
  isbn10: z
    .string()
    .refine(isValidIsbn10Checksum, 'Dígito verificador do ISBN-10 inválido')
    .nullable(),
  isbn13: z
    .string()
    .refine(isValidIsbn13Checksum, 'Dígito verificador do ISBN-13 inválido')
    .nullable(),
  outrasEdicoes: z.array(OutraEdicaoSchema),
});

export const EnvelopeDetalhesSchema = z.object({
  dados: DetalhesLivroDadosSchema,
  meta: z.object({
    dpConsultado: DpSchema,
    urlConsultada: SafeHttpUrlSchema.optional(),
    idiomaBusca: IdiomaIdSchema,
    dominio: z.string().min(1),
    origem: z.enum(['amazon', 'brasilapi', 'google-books', 'open-library']),
    fonteDetalhes: z.string().nullable(),
    camposAusentes: z.array(z.string()),
    avisos: z.array(z.string()),
    cacheHit: z.boolean().optional(),
    tempoMs: z.number().nonnegative().optional(),
  }),
});

export type ItemBusca = z.infer<typeof ItemBuscaSchema>;
export type IdiomaDisponivel = z.infer<typeof IdiomaDisponivelSchema>;
export type OutraEdicao = z.infer<typeof OutraEdicaoSchema>;
export type DetalhesLivroDados = z.infer<typeof DetalhesLivroDadosSchema>;
export type EnvelopeDetalhes = z.infer<typeof EnvelopeDetalhesSchema>;
