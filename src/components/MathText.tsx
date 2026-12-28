import React, { useMemo } from 'react';
import katex from 'katex';

interface MathTextProps {
  text: string;
  className?: string;
}

/**
 * Renders mixed Vietnamese plain text and inline/display LaTeX ($...$ or $$...$$) via offline KaTeX.
 */
export const MathText: React.FC<MathTextProps> = ({ text, className }) => {
  const html = useMemo(() => {
    const escapeHtml = (s: string) =>
      s
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/\n/g, '<br/>');

    // Split by $$...$$ or $...$
    const parts = text.split(/(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g);
    return parts
      .map((part) => {
        if (part.startsWith('$$') && part.endsWith('$$')) {
          const tex = part.slice(2, -2).trim();
          try {
            return katex.renderToString(tex, { displayMode: true, throwOnError: false });
          } catch {
            return escapeHtml(part);
          }
        }
        if (part.startsWith('$') && part.endsWith('$') && part.length > 2) {
          const tex = part.slice(1, -1).trim();
          try {
            return katex.renderToString(tex, { displayMode: false, throwOnError: false });
          } catch {
            return escapeHtml(part);
          }
        }
        return escapeHtml(part);
      })
      .join('');
  }, [text]);

  return <div className={className} dangerouslySetInnerHTML={{ __html: html }} />;
};
