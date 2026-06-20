import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Plus, Trash2, X, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue
} from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import type { Character } from '@/types/types';

// ── 数据类型 ─────────────────────────────────
interface GNode {
  id: string;
  label: string;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  color: string;
  radius: number;
}

interface GLink {
  id: string;
  source: string;
  target: string;
  label: string;
}

// 关系种类
const RELATION_TYPES = ['朋友', '敌人', '恋人', '师徒', '兄弟', '主仆', '竞争', '家人', '同盟'];

// 节点颜色池（对应角色）
const NODE_COLORS = [
  '#C9863A', '#3A8BC9', '#5CC9A0', '#C9525A', '#9B6CC9',
  '#C9A13A', '#3AC9C0', '#C97B3A', '#6CC952', '#C93A8B',
];

// ── 矩阵工具 ────────────────────────────────
type Mat3 = [number, number, number, number, number, number, number, number, number];

function identity(): Mat3 {
  return [1, 0, 0, 0, 1, 0, 0, 0, 1];
}

function multiplyMat3(a: Mat3, b: Mat3): Mat3 {
  return [
    a[0]*b[0]+a[1]*b[3]+a[2]*b[6], a[0]*b[1]+a[1]*b[4]+a[2]*b[7], a[0]*b[2]+a[1]*b[5]+a[2]*b[8],
    a[3]*b[0]+a[4]*b[3]+a[5]*b[6], a[3]*b[1]+a[4]*b[4]+a[5]*b[7], a[3]*b[2]+a[4]*b[5]+a[5]*b[8],
    a[6]*b[0]+a[7]*b[3]+a[8]*b[6], a[6]*b[1]+a[7]*b[4]+a[8]*b[7], a[6]*b[2]+a[7]*b[5]+a[8]*b[8],
  ];
}

function rotateX(angle: number): Mat3 {
  const c = Math.cos(angle), s = Math.sin(angle);
  return [1,0,0, 0,c,-s, 0,s,c];
}

function rotateY(angle: number): Mat3 {
  const c = Math.cos(angle), s = Math.sin(angle);
  return [c,0,s, 0,1,0, -s,0,c];
}

function applyMat3(m: Mat3, x: number, y: number, z: number): [number, number, number] {
  return [
    m[0]*x + m[1]*y + m[2]*z,
    m[3]*x + m[4]*y + m[5]*z,
    m[6]*x + m[7]*y + m[8]*z,
  ];
}

// ── 透视投影 ──────────────────────────────────
const FOV_DIST = 600;

function project(x: number, y: number, z: number, cx: number, cy: number, zoom: number) {
  const scale = (FOV_DIST / (FOV_DIST - z * zoom * 0.3)) * zoom;
  return { px: cx + x * scale, py: cy + y * scale, scale };
}

// ── 初始化节点位置（球面均匀分布） ────────────────
function initNodes(chars: Character[], colorMap: Map<string, string>): GNode[] {
  return chars.map((ch, i) => {
    const phi   = Math.acos(1 - (2 * (i + 0.5)) / chars.length);
    const theta = Math.PI * (1 + Math.sqrt(5)) * i;
    const r     = 120;
    return {
      id: ch.id,
      label: ch.name,
      x: r * Math.sin(phi) * Math.cos(theta),
      y: r * Math.sin(phi) * Math.sin(theta),
      z: r * Math.cos(phi),
      vx: 0, vy: 0, vz: 0,
      color: colorMap.get(ch.id) ?? NODE_COLORS[i % NODE_COLORS.length],
      radius: 18,
    };
  });
}

// ── 组件 Props ───────────────────────────────
interface RelationGraph3DProps {
  characters: Character[];
}

// 持久化存储 key
const LINKS_KEY_PREFIX = 'novel-relations-';

export const RelationGraph3D: React.FC<RelationGraph3DProps> = ({ characters }) => {
  const canvasRef  = useRef<HTMLCanvasElement>(null);
  const animRef    = useRef<number>(0);
  const rotMat     = useRef<Mat3>(identity());
  const nodesRef   = useRef<GNode[]>([]);
  const linksRef   = useRef<GLink[]>([]);
  const colorMap   = useRef<Map<string, string>>(new Map());

  const zoom       = useRef(1);
  const dragging   = useRef<{ type: 'rotate' | 'node'; nodeId?: string; lastX: number; lastY: number } | null>(null);
  const hovered    = useRef<string | null>(null);

  const [, forceUpdate] = useState(0);
  const tick = () => forceUpdate(n => n + 1);

  // 关系弹窗
  const [addOpen, setAddOpen]   = useState(false);
  const [relSrc, setRelSrc]     = useState('');
  const [relTgt, setRelTgt]     = useState('');
  const [relType, setRelType]   = useState(RELATION_TYPES[0]);
  const [links, setLinks]       = useState<GLink[]>(() => {
    try {
      const key = LINKS_KEY_PREFIX + characters[0]?.id?.slice(0, 8);
      return JSON.parse(localStorage.getItem(key) ?? '[]');
    } catch { return []; }
  });

  // 持久化
  const persistLinks = (ls: GLink[]) => {
    const key = LINKS_KEY_PREFIX + characters[0]?.id?.slice(0, 8);
    localStorage.setItem(key, JSON.stringify(ls));
  };

  // 初始化节点
  useEffect(() => {
    characters.forEach((ch, i) => {
      if (!colorMap.current.has(ch.id))
        colorMap.current.set(ch.id, NODE_COLORS[i % NODE_COLORS.length]);
    });
    nodesRef.current = initNodes(characters, colorMap.current);
  }, [characters]);

  useEffect(() => { linksRef.current = links; }, [links]);

  // ── 力模拟 ───────────────────────────────────
  const simulate = useCallback(() => {
    const nodes = nodesRef.current;
    const lnks  = linksRef.current;
    if (nodes.length === 0) return;

    const K_REPEL  = 18000;
    const K_SPRING = 0.008;
    const L_REST   = 130;
    const DAMP     = 0.82;
    const CENTER   = 0.004;

    // Repulsion
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const dx = nodes[i].x - nodes[j].x;
        const dy = nodes[i].y - nodes[j].y;
        const dz = nodes[i].z - nodes[j].z;
        const d2 = Math.max(dx*dx + dy*dy + dz*dz, 1);
        const f  = K_REPEL / d2;
        const d  = Math.sqrt(d2);
        nodes[i].vx += f * dx / d; nodes[i].vy += f * dy / d; nodes[i].vz += f * dz / d;
        nodes[j].vx -= f * dx / d; nodes[j].vy -= f * dy / d; nodes[j].vz -= f * dz / d;
      }
    }
    // Spring
    const nodeMap = new Map(nodes.map(n => [n.id, n]));
    for (const lk of lnks) {
      const a = nodeMap.get(lk.source), b = nodeMap.get(lk.target);
      if (!a || !b) continue;
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
      const d  = Math.sqrt(dx*dx + dy*dy + dz*dz) || 1;
      const f  = K_SPRING * (d - L_REST);
      a.vx += f * dx/d; a.vy += f * dy/d; a.vz += f * dz/d;
      b.vx -= f * dx/d; b.vy -= f * dy/d; b.vz -= f * dz/d;
    }
    // Centering + integrate
    for (const n of nodes) {
      n.vx += -n.x * CENTER; n.vy += -n.y * CENTER; n.vz += -n.z * CENTER;
      n.vx *= DAMP; n.vy *= DAMP; n.vz *= DAMP;
      n.x  += n.vx; n.y  += n.vy; n.z  += n.vz;
    }
  }, []);

  // ── 绘制 ─────────────────────────────────────
  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const W = canvas.width, H = canvas.height;
    const cx = W / 2, cy = H / 2;
    const z = zoom.current;

    ctx.clearRect(0, 0, W, H);

    const nodes = nodesRef.current;
    const lnks  = linksRef.current;
    const mat   = rotMat.current;

    // 投影所有节点
    const projected = nodes.map(n => {
      const [rx, ry, rz] = applyMat3(mat, n.x, n.y, n.z);
      return { n, ...project(rx, ry, rz, cx, cy, z), rz };
    });

    // 按 Z 排序（后往前）
    projected.sort((a, b) => a.rz - b.rz);

    const projMap = new Map(projected.map(p => [p.n.id, p]));

    // 绘制连线
    for (const lk of lnks) {
      const a = projMap.get(lk.source), b = projMap.get(lk.target);
      if (!a || !b) continue;
      const alpha = 0.3 + 0.4 * ((a.rz + b.rz) / 2 / 200 + 0.5);
      ctx.beginPath();
      ctx.moveTo(a.px, a.py);
      ctx.lineTo(b.px, b.py);
      ctx.strokeStyle = `rgba(180,180,200,${Math.min(0.8, Math.max(0.15, alpha))})`;
      ctx.lineWidth   = 1.2 * z;
      ctx.stroke();

      // 关系标签
      const mx = (a.px + b.px) / 2, my = (a.py + b.py) / 2;
      ctx.font        = `${Math.max(9, 10 * z)}px sans-serif`;
      ctx.fillStyle   = `rgba(160,160,180,${Math.min(0.9, Math.max(0.3, alpha + 0.1))})`;
      ctx.textAlign   = 'center';
      ctx.fillText(lk.label, mx, my - 4);
    }

    // 绘制节点
    for (const { n, px, py, scale, rz } of projected) {
      const depth   = (rz + 200) / 400;  // 0~1 深度因子
      const r       = n.radius * scale;
      const isHov   = hovered.current === n.id;
      const alpha   = 0.55 + 0.45 * depth;

      // 外发光
      if (isHov) {
        ctx.beginPath();
        ctx.arc(px, py, r + 5 * scale, 0, Math.PI * 2);
        ctx.fillStyle = n.color + '44';
        ctx.fill();
      }

      // 节点圆
      const grad = ctx.createRadialGradient(px - r*0.3, py - r*0.3, r*0.1, px, py, r);
      grad.addColorStop(0, lighten(n.color, 40));
      grad.addColorStop(1, n.color);
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.globalAlpha = alpha;
      ctx.fillStyle   = grad;
      ctx.fill();
      ctx.strokeStyle = isHov ? '#fff' : 'rgba(255,255,255,0.25)';
      ctx.lineWidth   = isHov ? 2 : 1;
      ctx.stroke();
      ctx.globalAlpha = 1;

      // 节点文字
      const fontSize = Math.max(10, 12 * scale);
      ctx.font      = `600 ${fontSize}px 'PingFang SC', sans-serif`;
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = alpha;
      ctx.textAlign   = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(n.label.slice(0, 2), px, py);
      ctx.globalAlpha = 1;

      // 全名标签（hover 或 scale 够大时）
      if (isHov || scale > 1.2) {
        ctx.font      = `${Math.max(9, 11 * scale)}px 'PingFang SC', sans-serif`;
        ctx.fillStyle = '#dde0ea';
        ctx.textBaseline = 'top';
        ctx.fillText(n.label, px, py + r + 3 * scale);
        ctx.textBaseline = 'middle';
      }
    }
  }, []);

  // ── 动画循环 ─────────────────────────────────
  useEffect(() => {
    const loop = () => {
      simulate();
      draw();
      animRef.current = requestAnimationFrame(loop);
    };
    animRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animRef.current);
  }, [simulate, draw]);

  // ── 画布尺寸自适应 ───────────────────────────
  useEffect(() => {
    const resize = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.width  = canvas.offsetWidth;
      canvas.height = canvas.offsetHeight;
    };
    resize();
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);

  // ── 鼠标交互 ─────────────────────────────────
  const getNodeAtPos = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const mx = clientX - rect.left, my = clientY - rect.top;
    const cx = canvas.width / 2, cy = canvas.height / 2;
    const z  = zoom.current, mat = rotMat.current;

    let closest: GNode | null = null, closestD = Infinity;
    for (const n of nodesRef.current) {
      const [rx, ry, rz] = applyMat3(mat, n.x, n.y, n.z);
      const { px, py, scale } = project(rx, ry, rz, cx, cy, z);
      const d = Math.hypot(mx - px, my - py);
      if (d < n.radius * scale + 8 && d < closestD) { closest = n; closestD = d; }
    }
    return closest;
  };

  const onMouseDown = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const node = getNodeAtPos(e.clientX, e.clientY);
    if (node) {
      dragging.current = { type: 'node', nodeId: node.id, lastX: e.clientX, lastY: e.clientY };
    } else {
      dragging.current = { type: 'rotate', lastX: e.clientX, lastY: e.clientY };
    }
  }, []);

  const onMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const d = dragging.current;
    if (!d) {
      const node = getNodeAtPos(e.clientX, e.clientY);
      hovered.current = node?.id ?? null;
      canvasRef.current!.style.cursor = node ? 'pointer' : 'grab';
      return;
    }
    const dx = e.clientX - d.lastX, dy = e.clientY - d.lastY;
    d.lastX = e.clientX; d.lastY = e.clientY;

    if (d.type === 'rotate') {
      const speed = 0.007;
      rotMat.current = multiplyMat3(rotateY(dx * speed), multiplyMat3(rotateX(dy * speed), rotMat.current));
    } else if (d.type === 'node' && d.nodeId) {
      const canvas = canvasRef.current!;
      const cx = canvas.width / 2, cy = canvas.height / 2;
      const z = zoom.current, mat = rotMat.current;
      const n = nodesRef.current.find(nd => nd.id === d.nodeId);
      if (!n) return;
      const [, , rz] = applyMat3(mat, n.x, n.y, n.z);
      const { scale } = project(0, 0, rz, cx, cy, z);
      // Move in screen space, project back via inverse scale
      n.x += dx / scale; n.y += dy / scale;
      n.vx = 0; n.vy = 0; n.vz = 0;
    }
  }, []);

  const onMouseUp   = useCallback(() => { dragging.current = null; canvasRef.current!.style.cursor = 'grab'; }, []);
  const onMouseLeave = useCallback(() => { dragging.current = null; hovered.current = null; }, []);

  const onWheel = useCallback((e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    zoom.current = Math.min(3, Math.max(0.3, zoom.current * (e.deltaY > 0 ? 0.92 : 1.09)));
  }, []);

  // 触摸支持
  const touchStart = useRef<{ x: number; y: number; dist?: number } | null>(null);
  const onTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 1) {
      const node = getNodeAtPos(e.touches[0].clientX, e.touches[0].clientY);
      touchStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      dragging.current = { type: node ? 'node' : 'rotate', nodeId: node?.id, lastX: e.touches[0].clientX, lastY: e.touches[0].clientY };
    } else if (e.touches.length === 2) {
      const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      touchStart.current = { x: 0, y: 0, dist: d };
      dragging.current = null;
    }
  };
  const onTouchMove = (e: React.TouchEvent) => {
    e.preventDefault();
    if (e.touches.length === 1) {
      const synth = { clientX: e.touches[0].clientX, clientY: e.touches[0].clientY } as React.MouseEvent<HTMLCanvasElement>;
      onMouseMove(synth);
    } else if (e.touches.length === 2 && touchStart.current?.dist != null) {
      const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      zoom.current = Math.min(3, Math.max(0.3, zoom.current * (d / touchStart.current.dist)));
      touchStart.current.dist = d;
    }
  };
  const onTouchEnd = () => { dragging.current = null; };

  // ── 关系管理 ─────────────────────────────────
  const addLink = () => {
    if (!relSrc || !relTgt || relSrc === relTgt) { toast.error('请选择两个不同的角色'); return; }
    const exists = links.some(l => (l.source === relSrc && l.target === relTgt) || (l.source === relTgt && l.target === relSrc));
    if (exists) { toast.error('这两个角色之间的关系已存在'); return; }
    const nl: GLink = { id: `${relSrc}-${relTgt}-${Date.now()}`, source: relSrc, target: relTgt, label: relType };
    const updated = [...links, nl];
    setLinks(updated);
    persistLinks(updated);
    setAddOpen(false);
    toast.success('关系已添加');
  };

  const deleteLink = (id: string) => {
    const updated = links.filter(l => l.id !== id);
    setLinks(updated);
    persistLinks(updated);
    tick();
  };

  const resetView = () => {
    rotMat.current = identity();
    zoom.current   = 1;
    nodesRef.current = initNodes(characters, colorMap.current);
  };

  return (
    <div className="flex flex-col h-full bg-background relative">
      {/* 工具栏 */}
      <div className="flex items-center gap-2 px-4 py-2.5 border-b border-border shrink-0 flex-wrap">
        <span className="text-xs font-semibold text-muted-foreground mr-auto">
          角色关系网 · {characters.length} 个节点 · {links.length} 条关系
        </span>
        <span className="text-[11px] text-muted-foreground hidden md:block">拖动旋转 · 滚轮缩放 · 拖拽移动节点</span>
        <Button size="sm" variant="outline" className="h-7 text-xs gap-1.5" onClick={resetView}>
          <RotateCcw className="w-3 h-3" />重置视图
        </Button>
        <Button size="sm" className="h-7 text-xs gap-1.5" onClick={() => setAddOpen(true)}>
          <Plus className="w-3 h-3" />添加关系
        </Button>
      </div>

      {/* 3D 画布 */}
      <div className="flex-1 relative min-h-0">
        {characters.length === 0 ? (
          <div className="flex items-center justify-center h-full text-muted-foreground text-sm">
            请先添加角色，再查看关系网图
          </div>
        ) : (
          <canvas
            ref={canvasRef}
            className="w-full h-full touch-none"
            style={{ cursor: 'grab' }}
            onMouseDown={onMouseDown}
            onMouseMove={onMouseMove}
            onMouseUp={onMouseUp}
            onMouseLeave={onMouseLeave}
            onWheel={onWheel}
            onTouchStart={onTouchStart}
            onTouchMove={onTouchMove}
            onTouchEnd={onTouchEnd}
          />
        )}

        {/* 关系列表悬浮面板 */}
        {links.length > 0 && (
          <div className="absolute top-3 right-3 w-44 max-h-56 overflow-y-auto rounded-lg border border-border bg-card/90 backdrop-blur-sm p-2 space-y-1 shadow-lg">
            <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide mb-1.5 px-1">关系列表</p>
            {links.map(lk => {
              const srcName = characters.find(c => c.id === lk.source)?.name ?? lk.source;
              const tgtName = characters.find(c => c.id === lk.target)?.name ?? lk.target;
              return (
                <div key={lk.id} className="flex items-center gap-1.5 group px-1 py-0.5 rounded hover:bg-muted/50">
                  <div className="flex-1 min-w-0">
                    <p className="text-[10px] text-foreground truncate">{srcName} → {tgtName}</p>
                    <Badge variant="outline" className="text-[9px] h-3.5 px-1 mt-0.5">{lk.label}</Badge>
                  </div>
                  <button onClick={() => deleteLink(lk.id)}
                    className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive transition-all shrink-0">
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* 颜色图例 */}
        <div className="absolute bottom-3 left-3 flex flex-col gap-1 max-h-48 overflow-y-auto">
          {characters.slice(0, 10).map((ch, i) => (
            <div key={ch.id} className="flex items-center gap-1.5">
              <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: NODE_COLORS[i % NODE_COLORS.length] }} />
              <span className="text-[10px] text-muted-foreground/80">{ch.name}</span>
            </div>
          ))}
        </div>
      </div>

      {/* 添加关系弹窗（内联展开条） */}
      {addOpen && (
        <div className="shrink-0 border-t border-border bg-card px-4 py-3 flex items-center gap-2 flex-wrap">
          <span className="text-xs font-semibold text-foreground shrink-0">新增关系：</span>
          <Select value={relSrc} onValueChange={setRelSrc}>
            <SelectTrigger className="h-7 w-28 text-xs bg-muted border-border">
              <SelectValue placeholder="角色A" />
            </SelectTrigger>
            <SelectContent className="bg-card border-border">
              {characters.map(c => <SelectItem key={c.id} value={c.id} className="text-xs">{c.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={relType} onValueChange={setRelType}>
            <SelectTrigger className="h-7 w-20 text-xs bg-muted border-border">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-card border-border">
              {RELATION_TYPES.map(t => <SelectItem key={t} value={t} className="text-xs">{t}</SelectItem>)}
            </SelectContent>
          </Select>
          <span className="text-muted-foreground text-xs shrink-0">→</span>
          <Select value={relTgt} onValueChange={setRelTgt}>
            <SelectTrigger className="h-7 w-28 text-xs bg-muted border-border">
              <SelectValue placeholder="角色B" />
            </SelectTrigger>
            <SelectContent className="bg-card border-border">
              {characters.filter(c => c.id !== relSrc).map(c => <SelectItem key={c.id} value={c.id} className="text-xs">{c.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button size="sm" className="h-7 text-xs" onClick={addLink}>确认添加</Button>
          <Button size="sm" variant="secondary" className="h-7 text-xs" onClick={() => setAddOpen(false)}>取消</Button>
        </div>
      )}
    </div>
  );
};

// ── 颜色工具 ─────────────────────────────────
function lighten(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, (n >> 16) + amount);
  const g = Math.min(255, ((n >> 8) & 0xff) + amount);
  const b = Math.min(255, (n & 0xff) + amount);
  return `rgb(${r},${g},${b})`;
}
