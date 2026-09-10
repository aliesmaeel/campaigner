export const MIME_NEW = 'application/x-lp-new';
export const MIME_MOVE = 'application/x-lp-move';

/** Reorder `blocks` so the block with `id` lands at `toIndex` (an index in the pre-move array). */
export function moveBlockTo(blocks, id, toIndex) {
  const from = blocks.findIndex((b) => b.id === id);
  if (from < 0) return blocks;
  const next = [...blocks];
  const [item] = next.splice(from, 1);
  const insertAt = toIndex > from ? toIndex - 1 : toIndex;
  if (insertAt === from) return blocks;
  next.splice(insertAt, 0, item);
  return next;
}

export function readDrag(e) {
  const types = Array.from(e.dataTransfer?.types || []);
  if (types.includes(MIME_NEW)) return { kind: 'new', value: e.dataTransfer.getData(MIME_NEW) };
  if (types.includes(MIME_MOVE)) return { kind: 'move', value: e.dataTransfer.getData(MIME_MOVE) };
  return null;
}

export function isDragOfOurs(e) {
  const types = Array.from(e.dataTransfer?.types || []);
  return types.includes(MIME_NEW) || types.includes(MIME_MOVE);
}
