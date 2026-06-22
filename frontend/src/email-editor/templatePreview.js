/** Curated templates highlighted on the marketing homepage. */
export const FEATURED_DESIGN_IDS = [
  'template1',
  'template3',
  'template5',
  'template9',
  'template13',
  'template14',
  'template19',
  'template21',
  'template17',
  'template7',
  'template4',
  'template43',
];

export async function renderTemplatePreviewHtml(templateData) {
  const { exportEmailFromValues } = await import('./emailExport');
  return exportEmailFromValues({
    subject: templateData.subject || '',
    subTitle: templateData.subTitle || '',
    content: templateData.content,
  }).html;
}
