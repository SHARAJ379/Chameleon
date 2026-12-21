import { z } from 'zod';

/** Used by the tests, which CI runs. The app doesn't ship it. */
const strength = z.enum(['required', 'preferred']);
const count = z.number().int().positive();

const isPastDate = (text: string) => {
  const time = Date.parse(`${text}T00:00:00Z`);
  // Date.parse rolls 31 February over into March, so the text has to survive the round trip.
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(text) && time <= Date.now();
};

export const sourceSchema = z.strictObject({
  title: z.string().min(1),
  url: z.url({ protocol: /^https$/ }),
});

export const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(isPastDate, 'must be a real date that isn’t in the future');

export const presetSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string().min(1),
  body: z.string().min(1),
  category: z.string().min(1),
  document: z.enum(['photo', 'signature', 'thumbprint', 'id-proof', 'certificate', 'any']),
  formats: z.array(z.enum(['jpg', 'png', 'pdf'])).min(1),
  formatUnstated: z.boolean().optional(),
  pixels: z
    .strictObject({
      rule: strength,
      minWidth: count,
      maxWidth: count,
      minHeight: count,
      maxHeight: count,
    })
    .refine((p) => p.minWidth <= p.maxWidth && p.minHeight <= p.maxHeight, 'min is over max')
    .optional(),
  sizeKB: z
    .strictObject({ min: count.optional(), max: count.optional() })
    .refine((s) => (s.min ?? 0) < (s.max ?? Infinity), 'min must be under max')
    .optional(),
  color: z.enum(['colour', 'any']),
  dpi: z.strictObject({ value: count, rule: strength }).optional(),
  fileName: z
    .string()
    .regex(/^[\w-]+$/)
    .optional(),
  cropRatio: z.number().positive().optional(),
  source: sourceSchema,
  lastVerified: dateSchema,
  notes: z.array(z.string().min(1)),
  checkYourself: z.array(z.string().min(1)),
});
