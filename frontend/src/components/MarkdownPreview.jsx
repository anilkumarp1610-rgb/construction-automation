import { useMemo } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';

export default function MarkdownPreview({ content, className = '' }) {
  const html = useMemo(() => DOMPurify.sanitize(marked.parse(content || '')), [content]);
  return (
    <div
      className={`prose prose-sm dark:prose-invert max-w-none text-foreground prose-headings:text-foreground prose-strong:text-foreground prose-a:text-primary ${className}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
