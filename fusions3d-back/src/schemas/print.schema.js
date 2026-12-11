const { z } = require('zod');

const objectIdRegex = /^[a-f\d]{24}$/i;
const imageUrlSchema = z.string().trim().url('Cada imagen debe tener una URL válida').refine(
  (url) => /^https?:\/\//i.test(url),
  'La URL de la imagen debe usar HTTP o HTTPS'
);

/**
 * Imágenes de la impresión, en orden. Cada una puede ser una URL (formato antiguo) o un objeto
 * con texto alternativo y portada. Solo puede haber una portada.
 */
const imageUrlsSchema = z.array(
  z.union([
    imageUrlSchema,
    z.object({
      imageUrl: imageUrlSchema,
      altText: z.string().trim().max(150, 'El texto alternativo no puede superar los 150 caracteres').optional(),
      isCover: z.boolean().optional()
    }).strict()
  ])
).max(20, 'Máximo 20 imágenes por impresión').refine(
  (images) => images.filter((image) => typeof image === 'object' && image.isCover).length <= 1,
  'Solo puede haber una imagen de portada'
);

const createPrintSchema = z.object({
  name: z.string().min(1, 'El nombre es obligatorio').max(150, 'El nombre no puede superar los 150 caracteres'),
  description: z.string().min(1, 'La descripción es obligatoria').max(2000, 'La descripción no puede superar los 2000 caracteres'),
  categoryId: z.string().regex(objectIdRegex, 'categoryId inválido'),
  status: z.enum(['published', 'draft', 'archived', 'suspended']).optional(),
  images: imageUrlsSchema.optional()
});

const updatePrintSchema = z.object({
  name: z.string().min(1).max(150).optional(),
  description: z.string().min(1).max(2000).optional(),
  categoryId: z.string().regex(objectIdRegex, 'categoryId inválido').optional(),
  status: z.enum(['published', 'draft', 'archived', 'suspended']).optional(),
  images: imageUrlsSchema.optional()
}).refine((body) => Object.keys(body).length > 0, {
  message: 'Debes enviar al menos un campo para actualizar'
});

const describePrintSchema = z.object({
  name: z.string().trim().min(1, 'El nombre es obligatorio').max(120),
  category: z.string().trim().min(1, 'Necesitas seleccionar una categoría para generar la descripción con IA').max(80)
});

const activeSchema = z.object({
  active: z.boolean({ required_error: 'El campo active es obligatorio' })
});

const idParamSchema = z.object({
  id: z.string().regex(objectIdRegex, 'ID inválido')
});

const slugParamSchema = z.object({
  slug: z.string().min(1, 'Slug inválido')
});

module.exports = {
  createPrintSchema,
  updatePrintSchema,
  describePrintSchema,
  activeSchema,
  idParamSchema,
  slugParamSchema
};
