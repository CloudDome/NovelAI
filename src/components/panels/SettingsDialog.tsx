import React, { useState } from 'react';
import {
  Sun, Moon, Monitor, Check, Settings,
  Type, Clock, Palette, Save, Info
} from 'lucide-react';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { useTheme, type ThemeMode } from '@/contexts/ThemeContext';
import { cn } from '@/lib/utils';

// ── 存储 key ─────────────────────────────────
const SETTINGS_KEY = 'novel-agent-settings';

export interface AppSettings {
  fontSize: number;          // 编辑器字号 14-24
  autoSaveInterval: number;  // 自动保存间隔（秒）0=关闭
  lineHeight: number;        // 行高 1.4-2.2
  focusMode: boolean;        // 专注模式（隐藏侧边栏提示）
  wordCountVisible: boolean; // 显示字数统计
}

const DEFAULT_SETTINGS: AppSettings = {
  fontSize: 15,
  autoSaveInterval: 3,
  lineHeight: 1.6,
  focusMode: false,
  wordCountVisible: true,
};

export function loadSettings(): AppSettings {
  try {
    const stored = localStorage.getItem(SETTINGS_KEY);
    if (stored) return { ...DEFAULT_SETTINGS, ...JSON.parse(stored) };
  } catch { /* ignore */ }
  return DEFAULT_SETTINGS;
}

export function saveSettings(s: AppSettings) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  // 同步字号/行高到编辑器 CSS 变量
  document.documentElement.style.setProperty('--editor-font-size', `${s.fontSize}px`);
  document.documentElement.style.setProperty('--editor-line-height', `${s.lineHeight}`);
}

// ── 主题选项 ──────────────────────────────────
const THEME_OPTIONS: { id: ThemeMode; label: string; icon: React.ReactNode; desc: string }[] = [
  { id: 'dark',   label: '深色',    icon: <Moon className="w-5 h-5" />,    desc: '深蓝黑编辑风' },
  { id: 'light',  label: '浅色',    icon: <Sun  className="w-5 h-5" />,    desc: '明亮柔和风格' },
  { id: 'system', label: '跟随系统', icon: <Monitor className="w-5 h-5" />, desc: '自动切换' },
];

// ── 设置区块 ─────────────────────────────────
const Section: React.FC<{ icon: React.ReactNode; title: string; children: React.ReactNode }> = ({ icon, title, children }) => (
  <div className="space-y-3">
    <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
      {icon}
      {title}
    </div>
    {children}
  </div>
);

// ── 组件 ─────────────────────────────────────
interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export const SettingsDialog: React.FC<SettingsDialogProps> = ({ open, onOpenChange }) => {
  const { theme, setTheme } = useTheme();
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [dirty, setDirty] = useState(false);

  const update = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    setSettings(prev => ({ ...prev, [key]: value }));
    setDirty(true);
  };

  const handleSave = () => {
    saveSettings(settings);
    setDirty(false);
    toast.success('设置已保存');
    onOpenChange(false);
  };

  const handleReset = () => {
    setSettings(DEFAULT_SETTINGS);
    setDirty(true);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-lg bg-card border-border">
        <DialogHeader>
          <DialogTitle className="text-foreground flex items-center gap-2">
            <Settings className="w-4 h-4 text-primary" />
            偏好设置
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-6 py-1 max-h-[70dvh] overflow-y-auto pr-1">

          {/* 外观 / 主题 */}
          <Section icon={<Palette className="w-3.5 h-3.5" />} title="外观">
            <div className="grid grid-cols-3 gap-2">
              {THEME_OPTIONS.map(opt => (
                <button
                  key={opt.id}
                  onClick={() => setTheme(opt.id)}
                  className={cn(
                    'flex flex-col items-center gap-2 p-3 rounded-lg border transition-all',
                    theme === opt.id
                      ? 'border-primary bg-primary/10 ring-1 ring-primary/20'
                      : 'border-border bg-muted/30 hover:border-border/70 hover:bg-muted/50'
                  )}
                >
                  <div className={cn(
                    'w-9 h-9 rounded-full flex items-center justify-center border transition-colors',
                    theme === opt.id ? 'bg-primary/15 border-primary/40 text-primary' : 'bg-muted border-border text-muted-foreground'
                  )}>
                    {opt.icon}
                  </div>
                  <span className={cn('text-xs font-semibold', theme === opt.id ? 'text-primary' : 'text-foreground')}>
                    {opt.label}
                  </span>
                  <span className="text-[10px] text-muted-foreground">{opt.desc}</span>
                  {theme === opt.id && (
                    <Badge variant="outline" className="text-[10px] h-4 px-1.5 border-primary/30 text-primary bg-primary/8">
                      当前
                    </Badge>
                  )}
                </button>
              ))}
            </div>
          </Section>

          {/* 编辑器字体 */}
          <Section icon={<Type className="w-3.5 h-3.5" />} title="编辑器">
            <div className="space-y-4">
              {/* 字号 */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-sm text-foreground">字体大小</Label>
                  <span className="text-xs font-mono text-primary">{settings.fontSize}px</span>
                </div>
                <Slider
                  min={12} max={24} step={1}
                  value={[settings.fontSize]}
                  onValueChange={([v]) => update('fontSize', v)}
                  className="w-full"
                />
                <div className="flex justify-between text-[10px] text-muted-foreground">
                  <span>12px 紧凑</span><span>24px 宽松</span>
                </div>
              </div>

              {/* 行高 */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-sm text-foreground">行间距</Label>
                  <span className="text-xs font-mono text-primary">{settings.lineHeight.toFixed(1)}</span>
                </div>
                <Slider
                  min={1.4} max={2.2} step={0.1}
                  value={[settings.lineHeight]}
                  onValueChange={([v]) => update('lineHeight', parseFloat(v.toFixed(1)))}
                  className="w-full"
                />
                <div className="flex justify-between text-[10px] text-muted-foreground">
                  <span>1.4 紧凑</span><span>2.2 宽松</span>
                </div>
              </div>

              {/* 字体预览 */}
              <div className="p-3 rounded-lg border border-border bg-muted/20">
                <p className="text-muted-foreground text-[10px] mb-1.5">预览</p>
                <p style={{ fontSize: settings.fontSize, lineHeight: settings.lineHeight }}
                  className="text-foreground">
                  月光如水，洒在古老的庭院中，一位身着白衣的少年负手而立，眼神深邃而悠远……
                </p>
              </div>
            </div>
          </Section>

          {/* 自动保存 */}
          <Section icon={<Clock className="w-3.5 h-3.5" />} title="自动保存">
            <div className="space-y-3">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-sm text-foreground">保存间隔</Label>
                  <span className="text-xs font-mono text-primary">
                    {settings.autoSaveInterval === 0 ? '已关闭' : `${settings.autoSaveInterval} 秒`}
                  </span>
                </div>
                <Slider
                  min={0} max={10} step={1}
                  value={[settings.autoSaveInterval]}
                  onValueChange={([v]) => update('autoSaveInterval', v)}
                  className="w-full"
                />
                <div className="flex justify-between text-[10px] text-muted-foreground">
                  <span>关闭</span><span>1s</span><span>5s</span><span>10s</span>
                </div>
              </div>

              <div className="flex items-center justify-between py-0.5">
                <div>
                  <Label className="text-sm text-foreground cursor-pointer">显示字数统计</Label>
                  <p className="text-[11px] text-muted-foreground">在编辑器顶部显示实时字数</p>
                </div>
                <Switch
                  checked={settings.wordCountVisible}
                  onCheckedChange={v => update('wordCountVisible', v)}
                />
              </div>

              <div className="flex items-center justify-between py-0.5">
                <div>
                  <Label className="text-sm text-foreground cursor-pointer">专注模式</Label>
                  <p className="text-[11px] text-muted-foreground">编辑时弱化非活动界面元素</p>
                </div>
                <Switch
                  checked={settings.focusMode}
                  onCheckedChange={v => update('focusMode', v)}
                />
              </div>
            </div>
          </Section>

          {/* 关于 */}
          <Section icon={<Info className="w-3.5 h-3.5" />} title="关于">
            <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/30 border border-border">
              <div className="w-8 h-8 rounded bg-primary/15 flex items-center justify-center shrink-0">
                <Settings className="w-4 h-4 text-primary" />
              </div>
              <div>
                <p className="text-sm font-medium text-foreground">AI 小说创作工具</p>
                <p className="text-[11px] text-muted-foreground">v12 · 智能辅助创作平台</p>
              </div>
            </div>
          </Section>
        </div>

        {/* 底部按钮 */}
        <div className="flex items-center gap-2 pt-2 border-t border-border">
          <button onClick={handleReset} className="text-xs text-muted-foreground hover:text-foreground transition-colors mr-auto">
            恢复默认
          </button>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>取消</Button>
          <Button onClick={handleSave} className="gap-1.5" disabled={!dirty}>
            <Check className="w-3.5 h-3.5" />
            保存设置
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};
