import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { Parser } from '@dbml/core';
import { Graphviz } from '@hpcc-js/wasm-graphviz';
import { z } from 'zod';
import sharp from 'sharp';

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function dbmlToDot(dbmlText) {
  const db = Parser.parse(dbmlText, 'dbmlv2');
  const schema = db.schemas[0];

  const colors = [
    '#4A90D9', '#7B68EE', '#20B2AA', '#CD853F',
    '#C0392B', '#27AE60', '#8E44AD', '#E67E22',
  ];

  const tableLines = schema.tables.map((table, i) => {
    const color = colors[i % colors.length];
    const rows = table.fields.map(field => {
      const prefix = field.pk ? '<B>PK</B> ' : '';
      const type = escapeHtml(field.type?.type_name ?? field.type ?? '');
      const name = escapeHtml(field.name);
      return `<TR><TD ALIGN="LEFT" PORT="${escapeHtml(field.name)}">${prefix}${name}: ${type}</TD></TR>`;
    }).join('\n    ');

    return `  ${escapeHtml(table.name)} [label=<<TABLE BORDER="0" CELLBORDER="1" CELLSPACING="0" CELLPADDING="6" BGCOLOR="white">
    <TR><TD BGCOLOR="${color}" ALIGN="CENTER"><FONT COLOR="white"><B>${escapeHtml(table.name)}</B></FONT></TD></TR>
    ${rows}
    </TABLE>>]`;
  });

  const edgeLines = schema.refs.map(ref => {
    const [ep1, ep2] = ref.endpoints;
    const from = escapeHtml(ep2.tableName);
    const fromPort = ep2.fieldNames[0] ? `:${escapeHtml(ep2.fieldNames[0])}` : '';
    const to = escapeHtml(ep1.tableName);
    const toPort = ep1.fieldNames[0] ? `:${escapeHtml(ep1.fieldNames[0])}` : '';
    // ep1 is "1" side, ep2 is "*" side
    const arrowhead = ep1.relation === '*' ? 'crow' : 'normal';
    const arrowtail = ep2.relation === '*' ? 'crow' : 'normal';
    const label = `${ep2.relation} to ${ep1.relation}`;
    return `  ${from}${fromPort} -> ${to}${toPort} [label="${label}", arrowhead=${arrowhead}, arrowtail=${arrowtail}, dir=both, color="#888888", fontsize=10, fontname="Helvetica"]`;
  });

  return `digraph ER {
  graph [rankdir=LR, fontname="Helvetica", pad="0.5", nodesep="0.6", ranksep="1.2", bgcolor="white"]
  node [shape=none, margin=0, fontname="Helvetica", fontsize=12]

${tableLines.join('\n\n')}

${edgeLines.join('\n')}
}`;
}

const server = new McpServer({ name: 'dbml-renderer', version: '1.0.0' });

server.tool(
  'render_dbml',
  'Render a DBML database schema as an entity-relationship diagram image',
  { schema: z.string().describe('DBML schema text (dbdiagram.io format)') },
  async ({ schema }) => {
    const dot = dbmlToDot(schema);
    const graphviz = await Graphviz.load();
    const svg = graphviz.dot(dot, 'svg');
    const pngBuffer = await sharp(Buffer.from(svg)).png().toBuffer();
    const base64 = pngBuffer.toString('base64');
    return {
      content: [{ type: 'image', data: base64, mimeType: 'image/png' }],
    };
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
