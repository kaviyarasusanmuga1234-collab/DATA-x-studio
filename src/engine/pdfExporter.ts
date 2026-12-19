import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { DatabaseProject } from '../types/schema';

export function getPdfExportFilename(projectName: string): string {
  const slug = projectName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `${slug || 'jarvis_schema'}_diagram.pdf`;
}

const UNSUPPORTED_COLOR_FN_RE = /\b(?:oklch|oklab|color-mix|lch|lab|color)\(/i;

function createColorConverter(): (expr: string) => string {
  const cache = new Map<string, string>();
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const rootStyles = getComputedStyle(document.documentElement);

  const resolveCssVars = (input: string): string => {
    let current = input;
    for (let pass = 0; pass < 3 && current.includes('var('); pass++) {
      current = current.replace(/var\(\s*(--[a-zA-Z0-9_-]+)\s*(?:,\s*([^)]+))?\)/g, (_m, name, fallback) => {
        const val = rootStyles.getPropertyValue(name).trim();
        return val || (fallback ? fallback.trim() : 'rgba(148, 163, 184, 0.4)');
      });
    }
    return current;
  };

  return (expr: string): string => {
    const cached = cache.get(expr);
    if (cached) return cached;

    if (!ctx) return 'rgba(148, 163, 184, 0.35)';

    const resolved = resolveCssVars(expr);
    if (resolved.includes('var(')) {
      const fallback = 'rgba(148, 163, 184, 0.25)';
      cache.set(expr, fallback);
      return fallback;
    }

    // Use a sentinel fillStyle so invalid expressions don't reuse prior colors
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = '#010203';
    const sentinel = ctx.fillStyle;
    try {
      ctx.fillStyle = resolved;
    } catch {
      cache.set(expr, 'rgba(148, 163, 184, 0.25)');
      return 'rgba(148, 163, 184, 0.25)';
    }

    if (ctx.fillStyle === sentinel && !resolved.includes('1, 2, 3') && !resolved.includes('#010203')) {
      const fallback = 'rgba(148, 163, 184, 0.25)';
      cache.set(expr, fallback);
      return fallback;
    }

    ctx.fillRect(0, 0, 1, 1);
    const data = ctx.getImageData(0, 0, 1, 1).data;
    const alpha = Number((data[3] / 255).toFixed(3));
    const rgba = `rgba(${data[0]}, ${data[1]}, ${data[2]}, ${alpha})`;
    cache.set(expr, rgba);
    return rgba;
  };
}

function sanitizeCssTextColorFunctions(cssText: string, convertColor: (expr: string) => string): string {
  if (!UNSUPPORTED_COLOR_FN_RE.test(cssText)) return cssText;

  let result = '';
  let i = 0;
  const lower = cssText.toLowerCase();
  const prefixes = ['color-mix(', 'oklch(', 'oklab(', 'lch(', 'lab(', 'color('];

  while (i < cssText.length) {
    let matchedPrefix: string | null = null;
    for (const prefix of prefixes) {
      if (lower.startsWith(prefix, i)) {
        const prev = i > 0 ? cssText[i - 1] : ' ';
        if (!/[a-z0-9_-]/i.test(prev)) {
          matchedPrefix = prefix;
          break;
        }
      }
    }

    if (!matchedPrefix) {
      result += cssText[i];
      i++;
      continue;
    }

    let depth = 0;
    let j = i + matchedPrefix.length - 1;
    while (j < cssText.length) {
      if (cssText[j] === '(') depth++;
      else if (cssText[j] === ')') {
        depth--;
        if (depth === 0) {
          j++;
          break;
        }
      }
      j++;
    }

    const expr = cssText.slice(i, j);
    result += convertColor(expr);
    i = j;
  }

  return result;
}

function sanitizeClonedDocumentForHtml2Canvas(clonedDoc: Document): void {
  const convertColor = createColorConverter();

  // 1. Convert extracted stylesheets (<link rel="stylesheet">) in production builds into sanitized inline <style>
  const links = Array.from(clonedDoc.querySelectorAll('link[rel="stylesheet"]'));
  for (const link of links) {
    const href = link.getAttribute('href');
    if (!href) continue;
    try {
      const sheet = Array.from(document.styleSheets).find(
        (s) => s.href && (s.href === href || s.href.endsWith(href))
      );
      if (sheet && sheet.cssRules) {
        const rawCss = Array.from(sheet.cssRules)
          .map((r) => r.cssText)
          .join('\n');
        if (UNSUPPORTED_COLOR_FN_RE.test(rawCss)) {
          const styleEl = clonedDoc.createElement('style');
          styleEl.textContent = sanitizeCssTextColorFunctions(rawCss, convertColor);
          link.parentNode?.insertBefore(styleEl, link);
          link.remove();
        }
      }
    } catch {
      // Ignore cross-origin stylesheets (e.g. external fonts)
    }
  }

  // 2. Sanitize inline <style> tags (used by Vite in dev mode and Tailwind v4 runtime)
  const styles = Array.from(clonedDoc.querySelectorAll('style'));
  for (const styleEl of styles) {
    const text = styleEl.textContent ?? '';
    if (UNSUPPORTED_COLOR_FN_RE.test(text)) {
      styleEl.textContent = sanitizeCssTextColorFunctions(text, convertColor);
    }
  }

  // 3. Sanitize any inline style attributes containing modern color functions
  const styledEls = Array.from(clonedDoc.querySelectorAll('[style]'));
  for (const el of styledEls) {
    const inlineStyle = el.getAttribute('style');
    if (inlineStyle && UNSUPPORTED_COLOR_FN_RE.test(inlineStyle)) {
      el.setAttribute('style', sanitizeCssTextColorFunctions(inlineStyle, convertColor));
    }
  }
}

export async function exportSchemaDiagramToPdf(
  containerEl: HTMLElement,
  project: DatabaseProject,
  theme: 'dark' | 'light'
): Promise<string> {
  const canvas = await html2canvas(containerEl, {
    backgroundColor: theme === 'dark' ? '#070B14' : '#f8fafc',
    scale: 2,
    useCORS: true,
    logging: false,
    onclone: (clonedDoc) => {
      sanitizeClonedDocumentForHtml2Canvas(clonedDoc);
    },
    ignoreElements: (el) => el.hasAttribute('data-export-ignore'),
  });

  const orientation = canvas.width >= canvas.height ? 'landscape' : 'portrait';
  const pdf = new jsPDF({
    orientation,
    unit: 'pt',
    format: 'a4',
    compress: true,
  });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 28;
  const headerHeight = 44;
  const footerHeight = 32;

  // Vector header block
  pdf.setFillColor(theme === 'dark' ? 11 : 248, theme === 'dark' ? 17 : 250, theme === 'dark' ? 32 : 252);
  pdf.rect(0, 0, pageWidth, pageHeight, 'F');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(13);
  pdf.setTextColor(theme === 'dark' ? 241 : 15, theme === 'dark' ? 245 : 23, theme === 'dark' ? 249 : 42);
  pdf.text(`JARVIS Schema · ${project.name}`, margin, margin + 12);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.setTextColor(theme === 'dark' ? 148 : 100, theme === 'dark' ? 163 : 116, theme === 'dark' ? 184 : 139);
  pdf.text(
    `Dialect: ${project.dialect.toUpperCase()}  |  Tables: ${project.tables.length}  |  Relationships: ${project.relationships.length}`,
    margin,
    margin + 27
  );

  // Vector divider & diagram frame
  pdf.setDrawColor(theme === 'dark' ? 30 : 203, theme === 'dark' ? 41 : 213, theme === 'dark' ? 59 : 225);
  pdf.setLineWidth(0.75);
  const frameX = margin;
  const frameY = margin + headerHeight;
  const frameW = pageWidth - margin * 2;
  const frameH = pageHeight - margin * 2 - headerHeight - footerHeight;
  pdf.roundedRect(frameX, frameY, frameW, frameH, 6, 6, 'S');

  // Scale canvas image cleanly inside vector frame
  const imgData = canvas.toDataURL('image/png');
  const ratio = Math.min((frameW - 12) / canvas.width, (frameH - 12) / canvas.height);
  const drawW = canvas.width * ratio;
  const drawH = canvas.height * ratio;
  const drawX = frameX + (frameW - drawW) / 2;
  const drawY = frameY + (frameH - drawH) / 2;
  pdf.addImage(imgData, 'PNG', drawX, drawY, drawW, drawH, undefined, 'FAST');

  // Vector relationship color legend in footer
  const legendY = pageHeight - margin - 10;
  const legendItems: Array<{ label: string; rgb: [number, number, number] }> = [
    { label: '1 : 1  One-to-One', rgb: [16, 185, 129] },
    { label: '1 : N  One-to-Many', rgb: [14, 165, 233] },
    { label: 'M : N  Many-to-Many', rgb: [245, 158, 11] },
  ];
  let cursorX = margin;
  pdf.setFontSize(8.5);
  for (const item of legendItems) {
    pdf.setFillColor(item.rgb[0], item.rgb[1], item.rgb[2]);
    pdf.circle(cursorX + 4, legendY - 3, 3.2, 'F');
    pdf.setTextColor(theme === 'dark' ? 203 : 51, theme === 'dark' ? 213 : 65, theme === 'dark' ? 225 : 85);
    pdf.text(item.label, cursorX + 12, legendY);
    cursorX += 118;
  }

  const filename = getPdfExportFilename(project.name);
  pdf.save(filename);
  return filename;
}
