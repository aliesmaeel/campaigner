/** Merge tags available in the Easy Email editor toolbar. */
export const MERGE_TAGS = {
  unsubscribe_url: {
    name: 'Unsubscribe URL',
    value: '{{unsubscribe_url}}',
    sample: 'https://example.com/unsubscribe',
  },
  name: {
    name: 'Name',
    value: '{{name}}',
    sample: 'Jane Doe',
  },
  email: {
    name: 'Email',
    value: '{{email}}',
    sample: 'jane@example.com',
  },
  first_name: {
    name: 'First name',
    value: '{{first_name}}',
    sample: 'Jane',
  },
  last_name: {
    name: 'Last name',
    value: '{{last_name}}',
    sample: 'Doe',
  },
};

/** Insert the correct `{{tag}}` when picking from the merge-tag tree. */
export function mergeTagGenerate(path) {
  const root = String(path || '').split('.')[0];
  const entry = MERGE_TAGS[root];
  if (entry?.value) return entry.value;
  return `{{${path}}}`;
}
