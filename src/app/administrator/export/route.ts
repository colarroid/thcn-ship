import ExcelJS from 'exceljs';
import { currentAdmin } from '@/lib/auth';
import { ALL_FIELDS, OPPORTUNITIES, SHORT_LEVEL, STEPS, displayValue, isVisible, oppLabel, type Field } from '@/lib/form/rules';
import { dayKey, formatDateTime } from '@/lib/format';
import { parseListQuery } from '@/lib/list-query';
import { PLACES, STATUSES, STATUS_INFO } from '@/lib/status';
import { store, type Application } from '@/lib/store';

/* The applicants as an Excel workbook: one row per applicant with every answer, links to each
   document (they open in the dashboard, so only signed-in admins can see them), and a summary sheet.
   Takes the same filters as the applicants list, so "export these" matches what's on screen. */
export async function GET(req: Request) {
  if (!(await currentAdmin())) return new Response('Sign in to export.', { status: 401 });
  const url = new URL(req.url);
  const q = parseListQuery(url.searchParams);
  const apps = await store().exportApplications({ ...q, page: 1, pageSize: 100000 });
  const origin = url.origin;

  const wb = new ExcelJS.Workbook();
  wb.creator = 'The Hope Nation Church Scholarship admin';
  wb.created = new Date();

  /* ---------- Applicants ---------- */
  const ws = wb.addWorksheet('Applicants', { views: [{ state: 'frozen', xSplit: 2, ySplit: 1 }] });
  /* Every answer column. Labels used twice (the two referees' "Full name", "Phone number"…) get their
     section's name in front, e.g. "Referee 1: Full name". */
  const answerFields: { f: Field; header: string }[] = [];
  for (const step of STEPS) {
    let section = '';
    for (const f of step.fields) {
      if (f.type === 'heading') { section = (f.label || '').split(':')[0]; continue; }
      if (['file', 'checkboxes', 'ranking'].includes(f.type) || ['full_name', 'email', 'phone', 'level'].includes(f.id)) continue;
      const shared = ALL_FIELDS.filter((x) => x.label === f.label).length > 1;
      answerFields.push({ f, header: shared && section ? `${section}: ${f.label}` : f.label || f.id });
    }
  }
  const fileFields = ALL_FIELDS.filter((f) => f.type === 'file');

  type Col = { header: string; width: number; value: (a: Application) => string | number | { text: string; hyperlink: string } };
  const cols: Col[] = [
    { header: 'Reference', width: 12, value: (a) => a.ref },
    { header: 'Full name', width: 26, value: (a) => a.fullName },
    { header: 'Status', width: 14, value: (a) => STATUS_INFO[a.status].label },
    { header: 'Awarded category', width: 18, value: (a) => (a.status === 'awarded' && a.awardedCategory ? oppLabel(a.awardedCategory) : '') },
    { header: 'Submitted', width: 20, value: (a) => formatDateTime(a.createdAt) },
    { header: 'Email', width: 28, value: (a) => a.email },
    { header: 'Phone', width: 14, value: (a) => a.phone },
    { header: 'Level', width: 16, value: (a) => SHORT_LEVEL[a.level] || a.level },
    { header: 'Applied for (in order of preference)', width: 34, value: (a) => a.opportunities.map((o, i) => `${i + 1}. ${oppLabel(o)}`).join('\n') },
    { header: 'First choice', width: 18, value: (a) => (a.opportunities[0] ? oppLabel(a.opportunities[0]) : '') },
    ...answerFields.map(({ f, header }): Col => ({
      header,
      width: f.type === 'textarea' ? 50 : 22,
      value: (a) => (isVisible(f, a.answers) ? displayValue(f, a.answers) : ''),
    })),
    ...fileFields.map((f): Col => ({
      header: `Document: ${f.label}`,
      width: 22,
      value: (a) => (a.files[f.id] ? { text: `Open ${a.files[f.id].format.toUpperCase()}`, hyperlink: `${origin}/administrator/files/${a.ref}/${f.id}` } : ''),
    })),
    { header: 'Dashboard link', width: 22, value: (a) => ({ text: 'Open application', hyperlink: `${origin}/administrator/applicants/${a.ref}` }) },
  ];

  ws.columns = cols.map((c) => ({ header: c.header, width: c.width }));
  for (const a of apps) ws.addRow(cols.map((c) => c.value(a)));

  const head = ws.getRow(1);
  head.height = 34;
  head.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F0F0F' } };
    cell.alignment = { vertical: 'middle', wrapText: true };
  });
  ws.eachRow((row, n) => {
    if (n === 1) return;
    row.alignment = { vertical: 'top', wrapText: true };
    row.eachCell((cell) => {
      if (typeof cell.value === 'object' && cell.value && 'hyperlink' in cell.value) cell.font = { color: { argb: 'FFD40027' }, underline: true };
    });
  });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };

  /* ---------- Summary ---------- */
  const sum = wb.addWorksheet('Summary');
  sum.columns = [{ width: 34 }, { width: 14 }, { width: 14 }, { width: 14 }];
  const title = sum.addRow(['The Hope Nation Church Scholarship 2026/2027']);
  title.font = { bold: true, size: 14 };
  sum.addRow([`Exported ${formatDateTime(new Date().toISOString())}${q.q || q.status || q.category || q.level ? ' (filtered list)' : ''}`]).font = { color: { argb: 'FF6A6A6A' } };
  sum.addRow([]);
  sum.addRow(['Applications', apps.length]).font = { bold: true };
  sum.addRow([]);
  sum.addRow(['Status', 'Applicants']).font = { bold: true };
  for (const s of STATUSES) sum.addRow([STATUS_INFO[s].label, apps.filter((a) => a.status === s).length]);
  sum.addRow([]);
  sum.addRow(['Category', 'Chose it', 'First choice', `Awarded / places`]).font = { bold: true };
  for (const o of OPPORTUNITIES) {
    sum.addRow([
      o.label,
      apps.filter((a) => a.opportunities.includes(o.value)).length,
      apps.filter((a) => a.opportunities[0] === o.value).length,
      `${apps.filter((a) => a.status === 'awarded' && a.awardedCategory === o.value).length} / ${PLACES[o.value] || 0}`,
    ]);
  }
  sum.addRow([]);
  sum.addRow(['Level', 'Applicants']).font = { bold: true };
  for (const [v, l] of Object.entries(SHORT_LEVEL)) sum.addRow([l, apps.filter((a) => a.level === v).length]);

  const buf = await wb.xlsx.writeBuffer();
  const name = `thnc-scholarship-applicants-${dayKey(Date.now())}${q.status ? `-${q.status}` : ''}.xlsx`;
  return new Response(new Uint8Array(buf as ArrayBuffer), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${name}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
