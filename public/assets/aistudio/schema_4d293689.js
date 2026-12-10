import { z } from 'zod';

export const IdiomaIdSchema = z.enum([
  'pt-BR',
  'en-US',
  'es-ES',
  'fr-FR',
  'de-DE',
  'it-IT',
  'ja-JP',
]);

export const DpSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{10}$/, 'DP/ASIN inválido (esperado 10 caracteres alfanuméricos)');

export const ItemBuscaSchema = z.object({
  dp: DpSchema,
  titulo: z.string().min(1),
  autor: z.string().nullable(),
  capa: z.string().url().nullable(),
  url: z.string().url(),
});

export const ListaBuscaSchema = z.array(ItemBuscaSchema);

export const OutraEdicaoSchema = z.object({
  formato: z.string().min(1),
  dp: DpSchema,
  url: z.string().url(),
  ativo: z.boolean(),
});

export const DetalhesLivroDadosSchema = z.object({
  dp: DpSchema,
  titulo: z.string().nullable(),
  autor: z.string().nullable(),
  capa: z.string().url().nullable(),
  formato: z.string().nullable(),
  numeroPaginas: z.number().int().positive().nullable(),
  idioma: z.string().nullable(),
  editora: z.string().nullable(),
  dataPublicacao: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  idadeLeitura: z.string().nullable(),
  isbn10: z
    .string()
    .regex(/^[0-9]{9}[0-9X]$/)
    .nullable(),
  isbn13: z
    .string()
    .regex(/^(978|979)[0-9]{10}$/)
    .nullable(),
  outrasEdicoes: z.array(OutraEdicaoSchema),
});

export const EnvelopeDetalhesSchema = z.object({
  dados: DetalhesLivroDadosSchema,
  meta: z.object({
    dpConsultado: DpSchema,
    urlConsultada: z.string().url().optional(),
    idiomaBusca: IdiomaIdSchema,
    dominio: z.string().min(1),
    origem: z.enum(['amazon', 'brasilapi', 'google-books']),
    fonteDetalhes: z.string().nullable(),
    camposAusentes: z.array(z.string()),
    avisos: z.array(z.string()),
  }),
});