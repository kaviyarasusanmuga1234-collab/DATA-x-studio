import { jsPDF } from 'jspdf';
import type { DatabaseProject } from '../types/schema';
import { buildProjectBrainGraph, classifyTableModule } from './projectAuditor';
import { generateFullSql } from './sqlGenerator';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function generateMarkdownDocumentation(project: DatabaseProject): string {
  const brain = buildProjectBrainGraph(project);
  const lines: string[] = [];

  lines.push(`# ${project.name} — Database & Architecture Documentation`);
  lines.push('');
  lines.push(`- **SQL Dialect:** ${project.dialect.toUpperCase()}`);
  lines.push(`- **Tables:** ${project.tables.length}`);
  lines.push(`- **Relationships:** ${project.relationships.length}`);
  lines.push(`- **Detected Languages:** ${brain.languages.join(', ')}`);
  lines.push(`- **Updated:** ${project.updatedAt}`);
  lines.push('');

  lines.push('## Tables & Column Dictionary');
  lines.push('');
  for (const tbl of project.tables) {
    const mod = classifyTableModule(tbl);
    lines.push(`### ${tbl.name} (${mod} Module)`);
    lines.push('');
    lines.push('| Column | Type | Keys / Constraints | Notes |');
    lines.push('| --- | --- | --- | --- |');
    for (const col of tbl.columns) {
      const flags = [
        col.isPrimaryKey ? 'PRIMARY KEY' : '',
        col.isForeignKey ? 'FOREIGN KEY' : '',
        col.isUnique ? 'UNIQUE' : '',
        col.isNotNull ? 'NOT NULL' : '',
        col.isIndexed ? 'INDEXED' : '',
      ]
        .filter(Boolean)
        .join(', ');
      let refNote = '-';
      if (col.references) {
        const refT = project.tables.find((t) => t.id === col.references!.tableId);
        const refC = refT?.columns.find((c) => c.id === col.references!.columnId);
        if (refT && refC) refNote = `References ${refT.name}.${refC.name}`;
      }
      lines.push(`| ${col.name} | ${col.dataType} | ${flags || '-'} | ${refNote} |`);
    }
    lines.push('');
  }

  lines.push('## Relationships');
  lines.push('');
  if (project.relationships.length === 0) {
    lines.push('_No foreign-key relationships defined yet._');
  } else {
    for (const rel of project.relationships) {
      const srcT = project.tables.find((t) => t.id === rel.sourceTableId)?.name ?? rel.sourceTableId;
      const tgtT = project.tables.find((t) => t.id === rel.targetTableId)?.name ?? rel.targetTableId;
      lines.push(`- **${srcT}** -> **${tgtT}** (${rel.type}, ON DELETE ${rel.onDelete})`);
    }
  }
  lines.push('');

  lines.push('## API Endpoints & Pages');
  lines.push('');
  for (const api of brain.apis) {
    lines.push(`- \`${api.label}\` (${api.module}) — ${api.details}`);
  }
  lines.push('');

  lines.push('## Full SQL Schema');
  lines.push('');
  lines.push('```sql');
  lines.push(generateFullSql(project));
  lines.push('```');

  return lines.join('\n');
}

export function generateHtmlDocumentation(project: DatabaseProject): string {
  const brain = buildProjectBrainGraph(project);
  const tableBlocks = project.tables
    .map((tbl) => {
      const rows = tbl.columns
        .map((c) => {
          const flags = [
            c.isPrimaryKey ? 'PK' : '',
            c.isForeignKey ? 'FK' : '',
            c.isUnique ? 'UNIQUE' : '',
            c.isNotNull ? 'NOT NULL' : '',
            c.isIndexed ? 'INDEX' : '',
          ]
            .filter(Boolean)
            .join(' · ');
          return `<tr><td><code>${escapeHtml(c.name)}</code></td><td>${escapeHtml(c.dataType)}</td><td>${escapeHtml(flags || '-')}</td></tr>`;
        })
        .join('');
      return `<section style="margin-bottom:24px;"><h2>${escapeHtml(tbl.name)} <small>(${escapeHtml(classifyTableModule(tbl))})</small></h2><table><thead><tr><th>Column</th><th>Type</th><th>Constraints</th></tr></thead><tbody>${rows}</tbody></table></section>`;
    })
    .join('');

  const relList = project.relationships
    .map((r) => {
      const s = project.tables.find((t) => t.id === r.sourceTableId)?.name ?? r.sourceTableId;
      const tgt = project.tables.find((t) => t.id === r.targetTableId)?.name ?? r.targetTableId;
      return `<li><strong>${escapeHtml(s)}</strong> &rarr; <strong>${escapeHtml(tgt)}</strong> (${escapeHtml(r.type)})</li>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(project.name)} — Documentation</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; max-width: 960px; margin: 40px auto; padding: 0 20px; color: #0f172a; line-height: 1.5; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; }
  th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; font-size: 13px; }
  th { background: #f8fafc; }
  pre { background: #0f172a; color: #e2e8f0; padding: 16px; border-radius: 8px; overflow-x: auto; font-size: 12px; }
</style>
</head>
<body>
  <h1>${escapeHtml(project.name)} — Architecture & Database Documentation</h1>
  <p>Dialect: <strong>${escapeHtml(project.dialect.toUpperCase())}</strong> · Tables: <strong>${project.tables.length}</strong> · Relationships: <strong>${project.relationships.length}</strong> · Endpoints: <strong>${brain.apis.length}</strong></p>
  ${tableBlocks}
  <h2>Relationships</h2>
  <ul>${relList || '<li>None defined</li>'}</ul>
  <h2>SQL Schema</h2>
  <pre>${escapeHtml(generateFullSql(project))}</pre>
</body>
</html>`;
}

export function exportDocumentationPdf(project: DatabaseProject): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  let y = 48;
  doc.setFontSize(16);
  doc.text(`${project.name} — Architecture Documentation`, 40, y);
  y += 22;
  doc.setFontSize(10);
  doc.text(
    `Dialect: ${project.dialect.toUpperCase()}  |  Tables: ${project.tables.length}  |  Relationships: ${project.relationships.length}`,
    40,
    y
  );
  y += 24;

  for (const tbl of project.tables) {
    if (y > 760) {
      doc.addPage();
      y = 48;
    }
    doc.setFontSize(12);
    doc.text(`${tbl.name} (${classifyTableModule(tbl)} Module · ${tbl.rows.length} rows)`, 40, y);
    y += 16;
    doc.setFontSize(9.5);
    for (const col of tbl.columns) {
      if (y > 780) {
        doc.addPage();
        y = 48;
      }
      const flags = [
        col.isPrimaryKey ? 'PK' : '',
        col.isForeignKey ? 'FK' : '',
        col.isUnique ? 'UNIQUE' : '',
        col.isNotNull ? 'NOT NULL' : '',
      ]
        .filter(Boolean)
        .join(', ');
      doc.text(`• ${col.name} : ${col.dataType}${flags ? ` [${flags}]` : ''}`, 52, y);
      y += 13;
    }
    y += 10;
  }

  const slug = project.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'database';
  doc.save(`${slug}_documentation.pdf`);
}
