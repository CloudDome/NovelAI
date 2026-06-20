import React, { useState } from 'react';
import {
  Download, FileText, FileCode2, FileType2, FileImage,
  Check, Loader2, ChevronDown, ChevronUp, BookMarked
} from 'lucide-react';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import type { Chapter } from '@/types/types';
import { cn } from '@/lib/utils';

// ── 类型 ──────────────────────────────────────
type ExportFormat = 'txt' | 'md' | 'docx' | 'pdf' | 'epub';

interface FormatOption {
  id: ExportFormat;
  label: string;
  ext: string;
  desc: string;
  icon: React.ReactNode;
  badge?: string;
}

const FORMAT_OPTIONS: FormatOption[] = [
  {
    id: 'txt',
    label: '纯文本',
    ext: '.txt',
    desc: '最通用的格式，任何阅读器均可打开',
    icon: <FileText className="w-5 h-5 text-chart-4" />,
  },
  {
    id: 'md',
    label: 'Markdown',
    ext: '.md',
    desc: '带章节标题标记，适合技术写作与版本管理',
    icon: <FileCode2 className="w-5 h-5 text-chart-3" />,
  },
  {
    id: 'docx',
    label: 'Word 文档',
    ext: '.docx',
    desc: '可在 Microsoft Word / WPS 中编辑的标准格式',
    icon: <FileType2 className="w-5 h-5 text-primary" />,
    badge: '推荐',
  },
  {
    id: 'epub',
    label: 'EPUB 电子书',
    ext: '.epub',
    desc: '标准电子书格式，支持 Kindle、微信读书等阅读器',
    icon: <BookMarked className="w-5 h-5 text-accent" />,
    badge: 'New',
  },
  {
    id: 'pdf',
    label: 'PDF',
    ext: '.pdf',
    desc: '排版固定，适合阅读分享与打印',
    icon: <FileImage className="w-5 h-5 text-destructive" />,
  },
];

// ── 导出逻辑 ─────────────────────────────────
function sanitize(str: string) {
  return str.replace(/[\\/:*?"<>|]/g, '_');
}

/** 章节内容拼接为纯文本 */
function buildPlainText(title: string, chapters: Chapter[]): string {
  const lines: string[] = [`《${title}》\n`];
  for (const ch of chapters) {
    lines.push(`\n\n${'─'.repeat(40)}\n${ch.title}\n${'─'.repeat(40)}\n`);
    lines.push(ch.content || '（本章暂无内容）');
  }
  return lines.join('');
}

/** 导出 TXT */
function exportTxt(title: string, chapters: Chapter[]) {
  const text = buildPlainText(title, chapters);
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  triggerDownload(blob, `${sanitize(title)}.txt`);
}

/** 导出 Markdown */
function exportMd(title: string, chapters: Chapter[]) {
  const lines: string[] = [`# 《${title}》\n`];
  for (const ch of chapters) {
    lines.push(`\n## ${ch.title}\n`);
    lines.push(ch.content || '（本章暂无内容）');
  }
  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  triggerDownload(blob, `${sanitize(title)}.md`);
}

/** 导出 DOCX */
async function exportDocx(title: string, chapters: Chapter[]) {
  const { Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType } = await import('docx');

  const children: (typeof Paragraph.prototype)[] = [];

  // 书名
  children.push(
    new Paragraph({
      text: `《${title}》`,
      heading: HeadingLevel.TITLE,
      alignment: AlignmentType.CENTER,
      spacing: { after: 400 },
    })
  );

  for (const ch of chapters) {
    // 章节标题
    children.push(
      new Paragraph({
        text: ch.title,
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 400, after: 200 },
      })
    );
    // 正文按段落分割
    const paras = (ch.content || '（本章暂无内容）').split('\n');
    for (const para of paras) {
      children.push(
        new Paragraph({
          children: [new TextRun({ text: para, size: 24 })],
          spacing: { after: 160 },
          indent: { firstLine: 480 },
        })
      );
    }
  }

  const doc = new Document({ sections: [{ children }] });
  const blob = await Packer.toBlob(doc);
  triggerDownload(blob, `${sanitize(title)}.docx`);
}

/** 导出 PDF（使用 jsPDF，中文用 UTF-8 文本模式） */
async function exportPdf(title: string, chapters: Chapter[]) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const pageW  = doc.internal.pageSize.getWidth();
  const pageH  = doc.internal.pageSize.getHeight();
  const margin = 20;
  const maxW   = pageW - margin * 2;
  let y        = margin;

  const addPage = () => { doc.addPage(); y = margin; };

  const checkY = (lineH: number) => { if (y + lineH > pageH - margin) addPage(); };

  // 书名
  doc.setFontSize(20);
  const titleLines = doc.splitTextToSize(`《${title}》`, maxW) as string[];
  titleLines.forEach((line: string) => { checkY(10); doc.text(line, pageW / 2, y, { align: 'center' }); y += 10; });
  y += 6;

  for (const ch of chapters) {
    // 章节标题
    doc.setFontSize(14);
    checkY(8);
    doc.text(ch.title, margin, y);
    y += 8;

    // 正文
    doc.setFontSize(11);
    const content = ch.content || '（本章暂无内容）';
    const wrappedLines = doc.splitTextToSize(content, maxW) as string[];
    for (const line of wrappedLines) {
      checkY(6);
      doc.text(line, margin, y);
      y += 6;
    }
    y += 6;
  }

  doc.save(`${sanitize(title)}.pdf`);
}

/** 导出 EPUB */
async function exportEpub(title: string, chapters: Chapter[]) {
  // 构建 EPUB 3 结构（ZIP 内含 OPF / NCX / HTML / CSS）
  const JSZip = (await import('jszip')).default;
  const zip = new JSZip();

  const safeTitle = sanitize(title);

  // mimetype（必须是 ZIP 第一个且不压缩）
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });

  // META-INF/container.xml
  zip.folder('META-INF')!.file('container.xml', `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:schemas:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`);

  const oebps = zip.folder('OEBPS')!;

  // CSS
  oebps.file('style.css', `body{font-family:"Noto Serif SC",serif;font-size:1em;line-height:1.8;margin:2em;color:#222}
h1{font-size:1.8em;border-bottom:1px solid #ccc;padding-bottom:.3em;margin-bottom:1em}
h2{font-size:1.3em;margin-top:2em}p{text-indent:2em;margin:.4em 0}`);

  // 封面页
  oebps.file('cover.xhtml', `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml">
<head><title>封面</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body style="text-align:center;padding-top:30%">
  <h1>《${title}》</h1>
  <p style="color:#888">由 AI 写作工作台生成</p>
</body></html>`);

  // 章节 HTML
  const chapterFiles: { id: string; href: string; title: string }[] = [];
  chapters.forEach((ch, i) => {
    const href = `chapter_${i + 1}.xhtml`;
    const id = `chapter${i + 1}`;
    const paras = (ch.content || '（本章暂无内容）')
      .split('\n')
      .filter(Boolean)
      .map(p => `  <p>${p.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')}</p>`)
      .join('\n');
    oebps.file(href, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml">
<head><title>${ch.title}</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body>
<h2>${ch.title}</h2>
${paras}
</body></html>`);
    chapterFiles.push({ id, href, title: ch.title });
  });

  // content.opf
  const manifestItems = [
    `<item id="cover" href="cover.xhtml" media-type="application/xhtml+xml"/>`,
    `<item id="css" href="style.css" media-type="text/css"/>`,
    ...chapterFiles.map(c => `<item id="${c.id}" href="${c.href}" media-type="application/xhtml+xml"/>`),
    `<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>`,
  ].join('\n    ');
  const spineItems = [
    `<itemref idref="cover"/>`,
    ...chapterFiles.map(c => `<itemref idref="${c.id}"/>`),
  ].join('\n    ');
  oebps.file('content.opf', `<?xml version="1.0" encoding="UTF-8"?>
<package version="3.0" xmlns="http://www.idpf.org/2007/opf" unique-identifier="bookid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>《${title}》</dc:title>
    <dc:language>zh-CN</dc:language>
    <dc:identifier id="bookid">urn:uuid:${crypto.randomUUID()}</dc:identifier>
  </metadata>
  <manifest>
    ${manifestItems}
  </manifest>
  <spine toc="ncx">
    ${spineItems}
  </spine>
</package>`);

  // toc.ncx
  const navPoints = [
    `<navPoint id="navcover" playOrder="1"><navLabel><text>封面</text></navLabel><content src="cover.xhtml"/></navPoint>`,
    ...chapterFiles.map((c, i) =>
      `<navPoint id="nav${i+2}" playOrder="${i+2}"><navLabel><text>${c.title}</text></navLabel><content src="${c.href}"/></navPoint>`
    ),
  ].join('\n    ');
  oebps.file('toc.ncx', `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE ncx PUBLIC "-//NISO//DTD ncx 2005-1//EN" "http://www.daisy.org/z3986/2005/ncx-2005-1.dtd">
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head><meta name="dtb:uid" content="bookid"/></head>
  <docTitle><text>《${title}》</text></docTitle>
  <navMap>
    ${navPoints}
  </navMap>
</ncx>`);

  const blob = await zip.generateAsync({ type: 'blob', mimeType: 'application/epub+zip' });
  triggerDownload(blob, `${safeTitle}.epub`);
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a   = document.createElement('a');
  a.href     = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ── 组件 ─────────────────────────────────────
interface ExportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectTitle: string;
  chapters: Chapter[];
}

export const ExportDialog: React.FC<ExportDialogProps> = ({
  open, onOpenChange, projectTitle, chapters,
}) => {
  const [selectedFormat, setSelectedFormat] = useState<ExportFormat>('docx');
  const [exporting, setExporting]           = useState(false);
  const [showPreview, setShowPreview]       = useState(false);

  const totalWords = chapters.reduce((s, c) => s + (c.word_count ?? 0), 0);

  const handleExport = async () => {
    if (!chapters.length) { toast.error('没有可导出的章节'); return; }
    setExporting(true);
    try {
      switch (selectedFormat) {
        case 'txt':  exportTxt(projectTitle, chapters); break;
        case 'md':   exportMd(projectTitle, chapters); break;
        case 'docx': await exportDocx(projectTitle, chapters); break;
        case 'pdf':  await exportPdf(projectTitle, chapters); break;
        case 'epub': await exportEpub(projectTitle, chapters); break;
      }
      toast.success(`已导出为 ${FORMAT_OPTIONS.find(f => f.id === selectedFormat)?.label}`);
      onOpenChange(false);
    } catch (e) {
      console.error(e);
      toast.error('导出失败，请重试');
    } finally {
      setExporting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-lg bg-card border-border">
        <DialogHeader>
          <DialogTitle className="text-foreground flex items-center gap-2">
            <Download className="w-4 h-4 text-primary" />
            导出小说
          </DialogTitle>
        </DialogHeader>

        {/* 统计信息 */}
        <div className="flex items-center gap-4 px-3 py-2 rounded-lg bg-muted/50 border border-border text-xs text-muted-foreground">
          <span>《{projectTitle}》</span>
          <span className="ml-auto">{chapters.length} 章</span>
          <span>{totalWords.toLocaleString()} 字</span>
        </div>

        {/* 格式选择 */}
        <div className="space-y-2">
          <p className="text-xs font-semibold text-muted-foreground">选择导出格式</p>
          {FORMAT_OPTIONS.map(fmt => (
            <button
              key={fmt.id}
              onClick={() => setSelectedFormat(fmt.id)}
              className={cn(
                'w-full flex items-center gap-3 px-3 py-3 rounded-lg border transition-all text-left',
                selectedFormat === fmt.id
                  ? 'border-primary bg-primary/8 ring-1 ring-primary/20'
                  : 'border-border bg-muted/30 hover:border-border/60 hover:bg-muted/50'
              )}
            >
              <div className={cn(
                'w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border',
                selectedFormat === fmt.id ? 'bg-primary/10 border-primary/30' : 'bg-muted border-border'
              )}>
                {fmt.icon}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-foreground">{fmt.label}</span>
                  <span className="text-[11px] text-muted-foreground font-mono">{fmt.ext}</span>
                  {fmt.badge && (
                    <Badge variant="outline" className="text-[10px] h-4 px-1.5 text-primary border-primary/30 bg-primary/8">
                      {fmt.badge}
                    </Badge>
                  )}
                </div>
                <p className="text-[11px] text-muted-foreground mt-0.5">{fmt.desc}</p>
              </div>
              <div className={cn(
                'w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0',
                selectedFormat === fmt.id ? 'border-primary bg-primary' : 'border-muted-foreground/30'
              )}>
                {selectedFormat === fmt.id && <Check className="w-2.5 h-2.5 text-primary-foreground" />}
              </div>
            </button>
          ))}
        </div>

        {/* 章节预览折叠 */}
        {chapters.length > 0 && (
          <div className="rounded-lg border border-border overflow-hidden">
            <button
              onClick={() => setShowPreview(v => !v)}
              className="w-full flex items-center justify-between px-3 py-2 text-xs text-muted-foreground hover:bg-muted/30 transition-colors"
            >
              <span className="font-medium">包含章节（{chapters.length}）</span>
              {showPreview ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
            {showPreview && (
              <div className="border-t border-border divide-y divide-border/40 max-h-36 overflow-y-auto">
                {chapters.map((ch, i) => (
                  <div key={ch.id} className="flex items-center gap-2 px-3 py-1.5">
                    <span className="text-[10px] text-muted-foreground w-5 shrink-0">{i + 1}</span>
                    <span className="text-xs text-foreground flex-1 min-w-0 truncate">{ch.title}</span>
                    <span className="text-[10px] text-muted-foreground shrink-0">{(ch.word_count ?? 0)} 字</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {chapters.length === 0 && (
          <p className="text-xs text-destructive text-center py-2">暂无章节内容可导出</p>
        )}

        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)} disabled={exporting}>取消</Button>
          <Button onClick={handleExport} disabled={exporting || !chapters.length} className="gap-2 min-w-[110px]">
            {exporting
              ? <><Loader2 className="w-3.5 h-3.5 animate-spin" />导出中...</>
              : <><Download className="w-3.5 h-3.5" />一键导出</>
            }
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
