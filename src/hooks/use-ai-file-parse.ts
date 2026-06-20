import { useState, useCallback } from 'react';
import { supabase } from '@/db/supabase';
import { toast } from 'sonner';

export type ParseType = 'character' | 'world' | 'plot';

export interface ParseResult<T> {
  type: ParseType;
  count: number;
  items: T[];
}

export interface UseAiFileParseOptions {
  onSuccess?: (result: ParseResult<Record<string, unknown>>) => void;
  onError?: (error: Error) => void;
}

export function useAiFileParse(options?: UseAiFileParseOptions) {
  const [parsing, setParsing] = useState(false);
  const [parseStep, setParseStep] = useState(-1);

  const parseFile = useCallback(async <T extends Record<string, unknown>>(
    file: File,
    parseType: ParseType,
    customSteps?: string[],
  ): Promise<ParseResult<T> | null> => {
    const steps = customSteps ?? ['读取文件内容', 'AI 智能解析', '整理结果'];

    // 验证文件
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    const validExts = ['txt', 'md', 'markdown', 'docx', 'pdf'];
    if (!validExts.includes(ext)) {
      toast.error('仅支持 TXT、MD、DOCX、PDF 格式文件');
      return null;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error('文件大小不超过 10MB');
      return null;
    }

    setParsing(true);
    setParseStep(0);

    try {
      // 读取文件内容
      let text = '';
      if (ext === 'docx') {
        const mammoth = await import('mammoth');
        const ab = await file.arrayBuffer();
        const r = await mammoth.extractRawText({ arrayBuffer: ab });
        text = r.value;
      } else if (ext === 'pdf') {
        const pdfjsLib = await import('pdfjs-dist');
        pdfjsLib.GlobalWorkerOptions.workerSrc =
          `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.js`;
        const ab = await file.arrayBuffer();
        const doc = await pdfjsLib.getDocument({ data: new Uint8Array(ab) }).promise;
        let fullText = '';
        for (let i = 1; i <= Math.min(doc.numPages, 30); i++) {
          const page = await doc.getPage(i);
          const tc = await page.getTextContent();
          fullText += tc.items.map((it) => ('str' in it ? (it as { str: string }).str : '')).join(' ') + '\n\n';
        }
        text = fullText;
      } else {
        text = await file.text();
      }

      if (!text.trim()) {
        toast.error('文件内容为空');
        setParseStep(-1);
        setParsing(false);
        return null;
      }

      setParseStep(1);

      // 调用 AI 解析
      const { data, error } = await supabase.functions.invoke('parse-file', {
        body: { text, parseType },
      });

      if (error) {
        throw new Error(error.message || 'AI 解析失败');
      }

      setParseStep(2);

      if (data.error) {
        throw new Error(data.error);
      }

      const result: ParseResult<T> = {
        type: data.type,
        count: data.count,
        items: data.items as T[],
      };

      setParseStep(-1);
      setParsing(false);

      options?.onSuccess?.(result as ParseResult<Record<string, unknown>>);
      return result;

    } catch (err) {
      console.error('AI 解析失败:', err);
      const error = err instanceof Error ? err : new Error(String(err));
      toast.error(`AI 解析失败: ${error.message}`);
      setParseStep(-1);
      setParsing(false);
      options?.onError?.(error);
      return null;
    }
  }, [options]);

  const steps = ['读取文件内容', 'AI 智能解析', '整理结果'];

  return {
    parseFile,
    parsing,
    parseStep,
    steps,
  };
}
