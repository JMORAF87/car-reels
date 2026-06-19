import { z } from 'zod';
import { PRESET_ORDER } from './presets';

const nonEmpty = z.string().trim().min(1);

const presetIdSchema = z.enum(PRESET_ORDER as [string, ...string[]]);

const transitionPackIdSchema = z.enum([
  'smooth-zoom',
  'swipe-slide',
  'flash-cut',
  'blur-snap',
  'ken-burns-premium',
  'fast-punchy',
  'minimal-clean',
]);

const intensitySchema = z.enum(['subtle', 'balanced', 'bold']);

const gradientStyleSchema = z.enum(['cinematic', 'minimal', 'luxury', 'bold']);
const priceStyleSchema = z.enum(['badge', 'large-text', 'pill', 'outlined']);
const hookTextStyleSchema = z.enum(['caps', 'mixed', 'sentence']);

export const generateRequestSchema = z.object({
  year: nonEmpty,
  make: nonEmpty,
  model: nonEmpty,
  price: nonEmpty,
  mileage: z.string().trim().default(''),
  features: z.string().trim().default(''),
  notes: z.string().trim().optional(),
  dealership: z.string().trim().default(''),
  presetId: presetIdSchema,
  ctaNote: z.string().trim().optional(),
  salespersonLabel: z.string().trim().optional(),
  location: z.string().trim().optional(),
  dmKeyword: z.string().trim().optional(),
});

export const vehicleSchema = z.object({
  images: z.array(nonEmpty).min(1),
  hook: nonEmpty,
  title: nonEmpty,
  price: nonEmpty,
  features: z.array(nonEmpty).default([]),
});

export const renderRequestSchema = z.object({
  vehicles: z.array(vehicleSchema).min(1),
  cta: nonEmpty,
  hashtags: z.string().trim().optional().default(''),
  dealership: nonEmpty,
  transitionPackId: transitionPackIdSchema,
  ctaNote: z.string().trim().optional(),
  salespersonLabel: z.string().trim().optional(),
  dmKeyword: z.string().trim().optional(),
  theme: z.object({
    primary: nonEmpty,
    secondary: nonEmpty,
    accent: nonEmpty,
    intensity: intensitySchema,
  }),
  visualStyle: z.object({
    hookFontSize: z.number(),
    titleFontSize: z.number(),
    priceFontSize: z.number(),
    featureFontSize: z.number(),
    gradientStyle: gradientStyleSchema,
    priceStyle: priceStyleSchema,
    hookTextStyle: hookTextStyleSchema,
  }),
});

export const uploadRequestSchema = z.object({
  filename: nonEmpty,
  contentType: nonEmpty,
  base64: nonEmpty,
});