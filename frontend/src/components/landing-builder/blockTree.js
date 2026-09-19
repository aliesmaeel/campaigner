import { newBlockId } from '../LandingPagePreview';

/**
 * Helpers for the block tree. Containers hold `children` (one level deep).
 * All functions are pure and return new arrays.
 */
export const CHILD_HOSTS = ['container', 'popup'];
export const isContainer = (b) => CHILD_HOSTS.includes(b?.type);
export const childrenOf = (b) => (isContainer(b) && Array.isArray(b.children) ? b.children : []);
export const isPopup = (b) => b?.type === 'popup';

/** Types that may live inside a container. */
export const CONTAINER_CHILD_TYPES = ['hero', 'text', 'image', 'button', 'form', 'video', 'features', 'testimonial', 'swiper', 'list', 'divider', 'spacer', 'html'];

/** Every block in document order with its depth and parent id. */
export function flattenBlocks(blocks) {
  const out = [];
  (blocks || []).forEach((b) => {
    out.push({ block: b, depth: 0, parentId: null });
    childrenOf(b).forEach((c) => out.push({ block: c, depth: 1, parentId: b.id }));
  });
  return out;
}

export function findBlock(blocks, id) {
  for (let i = 0; i < (blocks || []).length; i += 1) {
    const b = blocks[i];
    if (b.id === id) return { block: b, parentId: null, index: i, siblings: blocks };
    const kids = childrenOf(b);
    for (let j = 0; j < kids.length; j += 1) {
      if (kids[j].id === id) return { block: kids[j], parentId: b.id, index: j, siblings: kids };
    }
  }
  return null;
}

export function updateBlockDeep(blocks, id, fields) {
  return blocks.map((b) => {
    if (b.id === id) return { ...b, ...fields };
    if (isContainer(b) && childrenOf(b).some((c) => c.id === id)) {
      return { ...b, children: b.children.map((c) => (c.id === id ? { ...c, ...fields } : c)) };
    }
    return b;
  });
}

export function removeBlockDeep(blocks, id) {
  return blocks
    .filter((b) => b.id !== id)
    .map((b) => (isContainer(b) && childrenOf(b).some((c) => c.id === id) ? { ...b, children: b.children.filter((c) => c.id !== id) } : b));
}

/** Insert `block` into the list owned by `parentId` (null = root) at `index`. */
export function insertBlockDeep(blocks, parentId, index, block) {
  if (parentId === null) {
    const next = [...blocks];
    next.splice(Math.max(0, Math.min(index, next.length)), 0, block);
    return next;
  }
  return blocks.map((b) => {
    if (b.id !== parentId) return b;
    const kids = [...childrenOf(b)];
    kids.splice(Math.max(0, Math.min(index, kids.length)), 0, block);
    return { ...b, children: kids };
  });
}

/** Move block `id` so it lands at `index` in the list owned by `parentId` (index counted before removal). */
export function moveBlockDeep(blocks, id, parentId, index) {
  const found = findBlock(blocks, id);
  if (!found) return blocks;
  if (parentId === id) return blocks;
  if (parentId !== null && isContainer(found.block)) return blocks; // no container inside container
  let target = index;
  if (found.parentId === parentId && found.index < index) target = index - 1;
  if (found.parentId === parentId && target === found.index) return blocks;
  const without = removeBlockDeep(blocks, id);
  return insertBlockDeep(without, parentId, target, found.block);
}

/** Swap a block with its previous/next sibling. */
export function shiftBlockDeep(blocks, id, dir) {
  const found = findBlock(blocks, id);
  if (!found) return blocks;
  const j = found.index + dir;
  if (j < 0 || j >= found.siblings.length) return blocks;
  const swapped = [...found.siblings];
  [swapped[found.index], swapped[j]] = [swapped[j], swapped[found.index]];
  if (found.parentId === null) return swapped;
  return blocks.map((b) => (b.id === found.parentId ? { ...b, children: swapped } : b));
}

/** Deep copy with fresh ids for the block and any children. */
export function cloneBlockWithIds(block) {
  const copy = JSON.parse(JSON.stringify(block));
  copy.id = newBlockId(copy.type);
  if (Array.isArray(copy.children)) copy.children = copy.children.map((c) => ({ ...c, id: newBlockId(c.type) }));
  return copy;
}
