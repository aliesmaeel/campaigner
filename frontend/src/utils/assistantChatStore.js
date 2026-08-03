/**
 * In-memory + sessionStorage chat state for the report assistant.
 * Layout remounts on every route, so React state alone cannot survive navigation.
 */

const memory = new Map();

const storageKey = (workspaceId) => `assistant_chat_${workspaceId}`;

export function loadAssistantChat(workspaceId) {
  if (!workspaceId) {
    return emptyChat();
  }
  const key = String(workspaceId);
  if (memory.has(key)) {
    return memory.get(key);
  }
  try {
    const raw = sessionStorage.getItem(storageKey(key));
    if (raw) {
      const parsed = JSON.parse(raw);
      const state = {
        messages: Array.isArray(parsed.messages) ? parsed.messages : [],
        open: !!parsed.open,
        exportJob: parsed.exportJob || null,
        question: typeof parsed.question === 'string' ? parsed.question : '',
        pendingCreate: parsed.pendingCreate || null,
      };
      memory.set(key, state);
      return state;
    }
  } catch {
    /* ignore corrupt storage */
  }
  const fresh = emptyChat();
  memory.set(key, fresh);
  return fresh;
}

export function saveAssistantChat(workspaceId, state) {
  if (!workspaceId) return;
  const key = String(workspaceId);
  const next = {
    messages: state.messages || [],
    open: !!state.open,
    exportJob: state.exportJob || null,
    question: state.question || '',
    pendingCreate: state.pendingCreate || null,
  };
  memory.set(key, next);
  try {
    sessionStorage.setItem(storageKey(key), JSON.stringify(next));
  } catch {
    /* quota / private mode */
  }
}

export function clearAssistantChat(workspaceId, { keepOpen = true } = {}) {
  if (!workspaceId) return emptyChat();
  const key = String(workspaceId);
  const next = { ...emptyChat(), open: keepOpen };
  memory.set(key, next);
  try {
    sessionStorage.setItem(storageKey(key), JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return next;
}

function emptyChat() {
  return { messages: [], open: false, exportJob: null, question: '', pendingCreate: null };
}
