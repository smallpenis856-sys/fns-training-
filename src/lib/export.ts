// Excel / PDF / ZIP exports. The heavy libraries are loaded on demand so the
// trainee and dashboard screens stay fast.

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export interface Sheet {
  name: string;
  rows: Record<string, unknown>[];
}

async function buildWorkbook(sheets: Sheet[]) {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  sheets.forEach((sheet) => {
    const rows = sheet.rows.length > 0 ? sheet.rows : [{ Note: 'No data' }];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), sheet.name.slice(0, 31));
  });
  return { XLSX, wb };
}

export async function downloadWorkbook(sheets: Sheet[], filename: string) {
  const { XLSX, wb } = await buildWorkbook(sheets);
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  triggerDownload(
    new Blob([out], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    filename
  );
}

export async function workbookToBase64(sheets: Sheet[]): Promise<string> {
  const { XLSX, wb } = await buildWorkbook(sheets);
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  const bytes = new Uint8Array(out);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export async function downloadCsv(rows: Record<string, unknown>[], filename: string) {
  const XLSX = await import('xlsx');
  const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Note: 'No data' }]);
  const csv = XLSX.utils.sheet_to_csv(ws);
  triggerDownload(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), filename);
}

export async function downloadPdf({
  title,
  subtitle,
  head,
  body,
  filename,
}: {
  title: string;
  subtitle?: string;
  head: string[];
  body: (string | number)[][];
  filename: string;
}) {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const doc = new jsPDF({ orientation: head.length > 5 ? 'landscape' : 'portrait' });
  doc.setFontSize(16);
  doc.text(title, 14, 16);
  if (subtitle) {
    doc.setFontSize(10);
    doc.setTextColor(90);
    doc.text(subtitle, 14, 23);
    doc.setTextColor(0);
  }
  autoTable(doc, {
    startY: subtitle ? 28 : 22,
    head: [head],
    body: body.map((row) => row.map((cell) => String(cell ?? ''))),
    styles: { fontSize: 9, cellPadding: 2.5 },
    headStyles: { fillColor: [13, 148, 136] },
  });
  doc.save(filename);
}

/** Download every stored file into a single ZIP. */
export async function downloadStorageZip(
  files: { name: string; url: string }[],
  filename: string,
  onProgress: (fraction: number) => void
) {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  for (let i = 0; i < files.length; i += 1) {
    const file = files[i];
    try {
      const res = await fetch(file.url);
      if (res.ok) zip.file(file.name, await res.blob());
    } catch {
      /* skip files that cannot be fetched */
    }
    onProgress((i + 1) / files.length);
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  triggerDownload(blob, filename);
}

export async function parseSpreadsheet(file: File): Promise<Record<string, string>[]> {
  const XLSX = await import('xlsx');
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(new Uint8Array(buffer), { type: 'array' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  return rows.map((row) => {
    const out: Record<string, string> = {};
    Object.entries(row).forEach(([key, value]) => {
      out[String(key).trim().toLowerCase()] = String(value ?? '').trim();
    });
    return out;
  });
}
