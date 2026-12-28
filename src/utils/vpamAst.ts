/**
 * Natural-V.P.A.M. Structured Math Box AST & Cursor Engine (Casio fx-580VN X style).
 * Supports interactive fillable boxes for fractions, integrals (3 boxes), derivatives (2 boxes),
 * square/cube/nth roots, powers, log base (2 boxes), and absolute value — with full nesting!
 */

let slotSeq = 1;
export function nextSlotId(): string {
  return `sl_${slotSeq++}`;
}

export interface VpamSlot {
  id: string;
  nodes: VpamNode[];
}

export type VpamNode =
  | { kind: 'char'; value: string }
  | { kind: 'frac'; num: VpamSlot; den: VpamSlot }
  | { kind: 'sqrt'; body: VpamSlot }
  | { kind: 'cbrt'; body: VpamSlot }
  | { kind: 'nroot'; deg: VpamSlot; body: VpamSlot }
  | { kind: 'pow'; exp: VpamSlot }
  | { kind: 'logbase'; base: VpamSlot; body: VpamSlot }
  | { kind: 'abs'; body: VpamSlot }
  | { kind: 'integral'; body: VpamSlot; lower: VpamSlot; upper: VpamSlot }
  | { kind: 'deriv'; body: VpamSlot; at: VpamSlot };

export interface VpamCursor {
  slotId: string;
  index: number;
}

export interface VpamState {
  root: VpamSlot;
  cursor: VpamCursor;
}

export function createSlot(nodes: VpamNode[] = []): VpamSlot {
  return { id: nextSlotId(), nodes };
}

export function createEmptyVpam(): VpamState {
  const root = createSlot();
  return { root, cursor: { slotId: root.id, index: 0 } };
}

export function cloneVpam(state: VpamState): VpamState {
  return JSON.parse(JSON.stringify(state)) as VpamState;
}

/** Return ordered child slots of a structured node (matches Casio ► traversal order) */
export function getNodeSlots(node: VpamNode): VpamSlot[] {
  switch (node.kind) {
    case 'char':
      return [];
    case 'frac':
      return [node.num, node.den];
    case 'sqrt':
    case 'cbrt':
    case 'abs':
      return [node.body];
    case 'nroot':
      return [node.deg, node.body];
    case 'pow':
      return [node.exp];
    case 'logbase':
      return [node.base, node.body];
    case 'integral':
      // Real Casio fx-580VN X order: expression -> lower limit -> upper limit
      return [node.body, node.lower, node.upper];
    case 'deriv':
      return [node.body, node.at];
  }
}

interface SlotContext {
  slot: VpamSlot;
  parentSlot: VpamSlot | null;
  parentNode: VpamNode | null;
  nodeIndexInParent: number;
  slotIndexInNode: number;
}

function findSlotContext(
  current: VpamSlot,
  targetId: string,
  parentSlot: VpamSlot | null = null,
  parentNode: VpamNode | null = null,
  nodeIndexInParent = -1,
  slotIndexInNode = -1
): SlotContext | null {
  if (current.id === targetId) {
    return { slot: current, parentSlot, parentNode, nodeIndexInParent, slotIndexInNode };
  }
  for (let i = 0; i < current.nodes.length; i++) {
    const node = current.nodes[i];
    const children = getNodeSlots(node);
    for (let j = 0; j < children.length; j++) {
      const found = findSlotContext(children[j], targetId, current, node, i, j);
      if (found) return found;
    }
  }
  return null;
}

/** Insert a plain character/token node at cursor */
export function insertChar(state: VpamState, value: string): VpamState {
  const next = cloneVpam(state);
  const ctx = findSlotContext(next.root, next.cursor.slotId);
  if (!ctx) return next;
  const idx = Math.max(0, Math.min(ctx.slot.nodes.length, next.cursor.index));
  ctx.slot.nodes.splice(idx, 0, { kind: 'char', value });
  next.cursor = { slotId: ctx.slot.id, index: idx + 1 };
  return next;
}

export type TemplateKind =
  | 'frac'
  | 'sqrt'
  | 'cbrt'
  | 'nroot'
  | 'pow'
  | 'pow2'
  | 'pow3'
  | 'powNeg1'
  | 'exp10'
  | 'expE'
  | 'logbase'
  | 'abs'
  | 'integral'
  | 'deriv';

/** Insert a real Casio Natural-V.P.A.M. template box at cursor and place cursor inside its first empty box! */
export function insertTemplate(state: VpamState, kind: TemplateKind): VpamState {
  const next = cloneVpam(state);
  const ctx = findSlotContext(next.root, next.cursor.slotId);
  if (!ctx) return next;
  const idx = Math.max(0, Math.min(ctx.slot.nodes.length, next.cursor.index));

  if (kind === 'pow2' || kind === 'pow3' || kind === 'powNeg1') {
    const text = kind === 'pow2' ? '2' : kind === 'pow3' ? '3' : '-1';
    const exp = createSlot(text.split('').map((c) => ({ kind: 'char', value: c })));
    const node: VpamNode = { kind: 'pow', exp };
    ctx.slot.nodes.splice(idx, 0, node);
    next.cursor = { slotId: ctx.slot.id, index: idx + 1 };
    return next;
  }

  if (kind === 'exp10') {
    const exp = createSlot();
    ctx.slot.nodes.splice(
      idx,
      0,
      { kind: 'char', value: '1' },
      { kind: 'char', value: '0' },
      { kind: 'pow', exp }
    );
    next.cursor = { slotId: exp.id, index: 0 };
    return next;
  }

  if (kind === 'expE') {
    const exp = createSlot();
    ctx.slot.nodes.splice(idx, 0, { kind: 'char', value: 'e' }, { kind: 'pow', exp });
    next.cursor = { slotId: exp.id, index: 0 };
    return next;
  }

  if (kind === 'frac') {
    // Smart Casio behavior: if digits/variable immediately precede cursor, pull them into numerator!
    let start = idx;
    while (start > 0) {
      const prev = ctx.slot.nodes[start - 1];
      if (prev.kind === 'char' && /^[0-9.A-Za-zπ]$/.test(prev.value)) {
        start--;
      } else {
        break;
      }
    }
    const pulled = start < idx ? ctx.slot.nodes.splice(start, idx - start) : [];
    const num = createSlot(pulled);
    const den = createSlot();
    const node: VpamNode = { kind: 'frac', num, den };
    ctx.slot.nodes.splice(start, 0, node);
    next.cursor = pulled.length > 0 ? { slotId: den.id, index: 0 } : { slotId: num.id, index: 0 };
    return next;
  }

  let node: VpamNode;
  let focusSlot: VpamSlot;

  switch (kind) {
    case 'sqrt': {
      const body = createSlot();
      node = { kind: 'sqrt', body };
      focusSlot = body;
      break;
    }
    case 'cbrt': {
      const body = createSlot();
      node = { kind: 'cbrt', body };
      focusSlot = body;
      break;
    }
    case 'nroot': {
      const deg = createSlot();
      const body = createSlot();
      node = { kind: 'nroot', deg, body };
      focusSlot = deg;
      break;
    }
    case 'pow': {
      const exp = createSlot();
      node = { kind: 'pow', exp };
      focusSlot = exp;
      break;
    }
    case 'logbase': {
      const base = createSlot();
      const body = createSlot();
      node = { kind: 'logbase', base, body };
      focusSlot = base;
      break;
    }
    case 'abs': {
      const body = createSlot();
      node = { kind: 'abs', body };
      focusSlot = body;
      break;
    }
    case 'integral': {
      const body = createSlot();
      const lower = createSlot();
      const upper = createSlot();
      node = { kind: 'integral', body, lower, upper };
      focusSlot = body;
      break;
    }
    case 'deriv': {
      const body = createSlot();
      const at = createSlot();
      node = { kind: 'deriv', body, at };
      focusSlot = body;
      break;
    }
  }

  ctx.slot.nodes.splice(idx, 0, node);
  next.cursor = { slotId: focusSlot.id, index: 0 };
  return next;
}

/** Backspace / DEL at cursor */
export function deleteBackward(state: VpamState): VpamState {
  const next = cloneVpam(state);
  const ctx = findSlotContext(next.root, next.cursor.slotId);
  if (!ctx) return next;

  if (next.cursor.index > 0) {
    const prevNode = ctx.slot.nodes[next.cursor.index - 1];
    const children = getNodeSlots(prevNode);
    if (children.length > 0 && children.some((c) => c.nodes.length > 0)) {
      // Enter the last box of the template before deleting it so user doesn't lose work accidentally
      const lastChild = children[children.length - 1];
      next.cursor = { slotId: lastChild.id, index: lastChild.nodes.length };
      return next;
    }
    ctx.slot.nodes.splice(next.cursor.index - 1, 1);
    next.cursor = { slotId: ctx.slot.id, index: next.cursor.index - 1 };
    return next;
  }

  // Cursor is at index 0 of a child slot -> if all sibling slots are empty, delete the whole parent template!
  if (ctx.parentSlot && ctx.parentNode) {
    const siblings = getNodeSlots(ctx.parentNode);
    const allEmpty = siblings.every((s) => s.nodes.length === 0);
    if (allEmpty) {
      ctx.parentSlot.nodes.splice(ctx.nodeIndexInParent, 1);
      next.cursor = { slotId: ctx.parentSlot.id, index: ctx.nodeIndexInParent };
      return next;
    }
    // If inside first slot with content in it, unwrap content back into parent
    if (ctx.slotIndexInNode === 0 && siblings.slice(1).every((s) => s.nodes.length === 0)) {
      const inner = ctx.slot.nodes;
      ctx.parentSlot.nodes.splice(ctx.nodeIndexInParent, 1, ...inner);
      next.cursor = { slotId: ctx.parentSlot.id, index: ctx.nodeIndexInParent };
      return next;
    }
    // Otherwise step to previous sibling slot
    if (ctx.slotIndexInNode > 0) {
      const prevSib = siblings[ctx.slotIndexInNode - 1];
      next.cursor = { slotId: prevSib.id, index: prevSib.nodes.length };
      return next;
    }
  }
  return next;
}

/** D-Pad Right / ArrowRight / Tab */
export function moveCursorRight(state: VpamState): VpamState {
  const ctx = findSlotContext(state.root, state.cursor.slotId);
  if (!ctx) return state;

  if (state.cursor.index < ctx.slot.nodes.length) {
    const node = ctx.slot.nodes[state.cursor.index];
    const children = getNodeSlots(node);
    if (children.length > 0) {
      return { ...state, cursor: { slotId: children[0].id, index: 0 } };
    }
    return { ...state, cursor: { slotId: ctx.slot.id, index: state.cursor.index + 1 } };
  }

  // End of current slot -> jump to next sibling slot of parent node, or exit parent node
  if (ctx.parentSlot && ctx.parentNode) {
    const siblings = getNodeSlots(ctx.parentNode);
    if (ctx.slotIndexInNode < siblings.length - 1) {
      return { ...state, cursor: { slotId: siblings[ctx.slotIndexInNode + 1].id, index: 0 } };
    }
    return { ...state, cursor: { slotId: ctx.parentSlot.id, index: ctx.nodeIndexInParent + 1 } };
  }
  return state;
}

/** D-Pad Left / ArrowLeft */
export function moveCursorLeft(state: VpamState): VpamState {
  const ctx = findSlotContext(state.root, state.cursor.slotId);
  if (!ctx) return state;

  if (state.cursor.index > 0) {
    const prevNode = ctx.slot.nodes[state.cursor.index - 1];
    const children = getNodeSlots(prevNode);
    if (children.length > 0) {
      const last = children[children.length - 1];
      return { ...state, cursor: { slotId: last.id, index: last.nodes.length } };
    }
    return { ...state, cursor: { slotId: ctx.slot.id, index: state.cursor.index - 1 } };
  }

  if (ctx.parentSlot && ctx.parentNode) {
    const siblings = getNodeSlots(ctx.parentNode);
    if (ctx.slotIndexInNode > 0) {
      const prevSib = siblings[ctx.slotIndexInNode - 1];
      return { ...state, cursor: { slotId: prevSib.id, index: prevSib.nodes.length } };
    }
    return { ...state, cursor: { slotId: ctx.parentSlot.id, index: ctx.nodeIndexInParent } };
  }
  return state;
}

/** D-Pad Up / Down inside vertical templates (frac, integral, nroot, logbase); returns null if at root so history nav can run */
export function moveCursorVertical(state: VpamState, dir: 'up' | 'down'): VpamState | null {
  const ctx = findSlotContext(state.root, state.cursor.slotId);
  if (!ctx || !ctx.parentNode) return null;

  if (ctx.parentNode.kind === 'frac') {
    if (dir === 'down' && ctx.slotIndexInNode === 0) {
      return { ...state, cursor: { slotId: ctx.parentNode.den.id, index: ctx.parentNode.den.nodes.length } };
    }
    if (dir === 'up' && ctx.slotIndexInNode === 1) {
      return { ...state, cursor: { slotId: ctx.parentNode.num.id, index: ctx.parentNode.num.nodes.length } };
    }
  }

  if (ctx.parentNode.kind === 'integral') {
    if (dir === 'up') {
      if (ctx.slotIndexInNode === 1 || ctx.slotIndexInNode === 0) {
        return { ...state, cursor: { slotId: ctx.parentNode.upper.id, index: ctx.parentNode.upper.nodes.length } };
      }
    } else {
      if (ctx.slotIndexInNode === 2 || ctx.slotIndexInNode === 0) {
        return { ...state, cursor: { slotId: ctx.parentNode.lower.id, index: ctx.parentNode.lower.nodes.length } };
      }
    }
  }

  if (ctx.parentNode.kind === 'nroot' || ctx.parentNode.kind === 'logbase' || ctx.parentNode.kind === 'deriv') {
    const slots = getNodeSlots(ctx.parentNode);
    const target = dir === 'down' ? Math.min(slots.length - 1, ctx.slotIndexInNode + 1) : Math.max(0, ctx.slotIndexInNode - 1);
    if (target !== ctx.slotIndexInNode) {
      return { ...state, cursor: { slotId: slots[target].id, index: slots[target].nodes.length } };
    }
  }

  return null;
}

/** Convert V.P.A.M. AST into an evaluable fx580Engine expression string (supports full nesting!) */
export function vpamSlotToExpr(slot: VpamSlot): string {
  let out = '';
  for (const node of slot.nodes) {
    switch (node.kind) {
      case 'char':
        out += node.value;
        break;
      case 'frac': {
        const n = vpamSlotToExpr(node.num) || '0';
        const d = vpamSlotToExpr(node.den) || '1';
        out += `((${n})/(${d}))`;
        break;
      }
      case 'sqrt':
        out += `sqrt(${vpamSlotToExpr(node.body)})`;
        break;
      case 'cbrt':
        out += `cbrt(${vpamSlotToExpr(node.body)})`;
        break;
      case 'nroot':
        out += `nthRoot(${vpamSlotToExpr(node.deg)},${vpamSlotToExpr(node.body)})`;
        break;
      case 'pow':
        out += `^(${vpamSlotToExpr(node.exp)})`;
        break;
      case 'logbase':
        out += `logB(${vpamSlotToExpr(node.base)},${vpamSlotToExpr(node.body)})`;
        break;
      case 'abs':
        out += `abs(${vpamSlotToExpr(node.body)})`;
        break;
      case 'integral': {
        const body = vpamSlotToExpr(node.body);
        const lo = vpamSlotToExpr(node.lower);
        const hi = vpamSlotToExpr(node.upper);
        out += `int(${body},${lo},${hi})`;
        break;
      }
      case 'deriv': {
        const body = vpamSlotToExpr(node.body);
        const at = vpamSlotToExpr(node.at);
        out += `deriv(${body},${at})`;
        break;
      }
    }
  }
  return out;
}

export function isVpamEmpty(root: VpamSlot): boolean {
  return root.nodes.length === 0;
}
