/**
 * 轻量级文本 diff 工具
 * - 先做行级 LCS 找出相同/不同行
 * - 对差异行再做字符级 LCS 精细高亮
 */

export type DiffSegment =
  | { type: 'eq';  text: string }
  | { type: 'del'; text: string }
  | { type: 'ins'; text: string };

// LCS 回溯，返回 diff 操作序列
function lcs<T>(
  a: T[],
  b: T[],
  eq: (x: T, y: T) => boolean,
): Array<{ type: 'eq' | 'del' | 'ins'; a?: T; b?: T }> {
  const m = a.length;
  const n = b.length;
  // 限制规模，防止大文本卡顿
  if (m * n > 500_000) {
    // 降级：整块视为删除+插入
    return [
      ...a.map(x => ({ type: 'del' as const, a: x })),
      ...b.map(x => ({ type: 'ins' as const, b: x })),
    ];
  }
  // dp 表
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = eq(a[i - 1], b[j - 1])
        ? dp[i - 1][j - 1] + 1
        : Math.max(dp[i - 1][j], dp[i][j - 1]);
    }
  }
  // 回溯
  const ops: Array<{ type: 'eq' | 'del' | 'ins'; a?: T; b?: T }> = [];
  let i = m, j = n;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && eq(a[i - 1], b[j - 1])) {
      ops.push({ type: 'eq', a: a[i - 1], b: b[j - 1] });
      i--; j--;
    } else if (j > 0 && (i === 0 || dp[i][j - 1] >= dp[i - 1][j])) {
      ops.push({ type: 'ins', b: b[j - 1] });
      j--;
    } else {
      ops.push({ type: 'del', a: a[i - 1] });
      i--;
    }
  }
  return ops.reverse();
}

/** 字符级 diff，返回高亮片段 */
function charDiff(oldLine: string, newLine: string): { old: DiffSegment[]; new: DiffSegment[] } {
  const ops = lcs(oldLine.split(''), newLine.split(''), (x, y) => x === y);

  const oldSegs: DiffSegment[] = [];
  const newSegs: DiffSegment[] = [];

  for (const op of ops) {
    if (op.type === 'eq') {
      const ch = op.a as string;
      if (oldSegs.length > 0 && oldSegs[oldSegs.length - 1].type === 'eq') {
        (oldSegs[oldSegs.length - 1] as { type: 'eq'; text: string }).text += ch;
      } else { oldSegs.push({ type: 'eq', text: ch }); }
      if (newSegs.length > 0 && newSegs[newSegs.length - 1].type === 'eq') {
        (newSegs[newSegs.length - 1] as { type: 'eq'; text: string }).text += ch;
      } else { newSegs.push({ type: 'eq', text: ch }); }
    } else if (op.type === 'del') {
      const ch = op.a as string;
      if (oldSegs.length > 0 && oldSegs[oldSegs.length - 1].type === 'del') {
        (oldSegs[oldSegs.length - 1] as { type: 'del'; text: string }).text += ch;
      } else { oldSegs.push({ type: 'del', text: ch }); }
    } else {
      const ch = op.b as string;
      if (newSegs.length > 0 && newSegs[newSegs.length - 1].type === 'ins') {
        (newSegs[newSegs.length - 1] as { type: 'ins'; text: string }).text += ch;
      } else { newSegs.push({ type: 'ins', text: ch }); }
    }
  }
  return { old: oldSegs, new: newSegs };
}

export interface DiffLine {
  /** 行号（原文/新文，未匹配行为 null） */
  oldNo: number | null;
  newNo: number | null;
  type: 'eq' | 'del' | 'ins' | 'mod';
  /** 'eq'/'del' 时的原文片段，'ins' 时为空 */
  oldSegs: DiffSegment[];
  /** 'eq'/'ins' 时的新文片段，'del' 时为空 */
  newSegs: DiffSegment[];
}

const MAX_LINES = 600; // 超出只显示前 N 行

/**
 * 主入口：对比两段文本，返回逐行结构化 diff
 */
export function computeLineDiff(oldText: string, newText: string): DiffLine[] {
  const oldLines = oldText.split('\n').slice(0, MAX_LINES);
  const newLines = newText.split('\n').slice(0, MAX_LINES);

  const ops = lcs(oldLines, newLines, (x, y) => x === y);

  const result: DiffLine[] = [];
  let oi = 1, ni = 1;

  // 连续的 del 后跟 ins 合并成 mod
  const pending: typeof ops = [];
  const flush = () => {
    const dels = pending.filter(o => o.type === 'del');
    const inss = pending.filter(o => o.type === 'ins');
    const maxLen = Math.max(dels.length, inss.length);
    for (let k = 0; k < maxLen; k++) {
      const d = dels[k];
      const ins = inss[k];
      if (d && ins) {
        const { old: oldSegs, new: newSegs } = charDiff(d.a as string, ins.b as string);
        result.push({ oldNo: oi++, newNo: ni++, type: 'mod', oldSegs, newSegs });
      } else if (d) {
        result.push({ oldNo: oi++, newNo: null, type: 'del', oldSegs: [{ type: 'del', text: d.a as string }], newSegs: [] });
      } else if (ins) {
        result.push({ oldNo: null, newNo: ni++, type: 'ins', oldSegs: [], newSegs: [{ type: 'ins', text: ins.b as string }] });
      }
    }
    pending.length = 0;
  };

  for (const op of ops) {
    if (op.type === 'eq') {
      flush();
      const text = op.a as string;
      result.push({ oldNo: oi++, newNo: ni++, type: 'eq', oldSegs: [{ type: 'eq', text }], newSegs: [{ type: 'eq', text }] });
    } else {
      pending.push(op);
    }
  }
  flush();

  return result;
}
