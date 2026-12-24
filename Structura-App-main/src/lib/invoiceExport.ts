import type { Client, Invoice, InvoiceTemplateStyle, Workspace } from '../types/database';

export interface InvoiceExportOptions {
  template: InvoiceTemplateStyle;
  showLogo: boolean;
  showBankDetails: boolean;
  showTaxInfo: boolean;
  showNotes: boolean;
  accentColor?: string;
}

/** Amount in the invoice's own currency, e.g. "USD 1,250.00". */
let exportCurrency = 'NGN';
function formatNairaPlain(amount: number): string {
  const decimals = exportCurrency === 'NGN' ? 0 : 2;
  return `${exportCurrency} ${Number(amount || 0).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

function loadImageSafe(src?: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export async function renderInvoiceCanvas(
  invoice: Invoice,
  client: Client | undefined,
  workspace: Workspace,
  options: InvoiceExportOptions
): Promise<HTMLCanvasElement> {
  exportCurrency = (invoice.currency || 'NGN').toUpperCase();
  const W = 1240;
  const H = 1754;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  const profile = workspace.invoiceProfile;
  const accent = options.accentColor || workspace.brandColor || '#6F1634';
  const companyName = workspace.name;
  const companyAddress = workspace.address || '';
  const companyEmail = workspace.billingEmail || '';
  const companyPhone = profile?.phone || '';
  const logoSrc = profile?.logoUrl || workspace.logoUrl;
  const logoImg = options.showLogo ? await loadImageSafe(logoSrc) : null;

  const subtotal = invoice.items.reduce((sum, it) => sum + it.quantity * it.unitPrice, 0);
  const taxAmount = Math.round((subtotal * (invoice.taxRate || 0)) / 100);

  // White A4 background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);

  const pad = 76;
  let y = 76;

  if (options.template === 'executive') {
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, W, 240);

    let textX = pad;
    if (logoImg) {
      drawRoundedRect(ctx, pad, 56, 86, 86, 16);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.save();
      drawRoundedRect(ctx, pad + 6, 62, 74, 74, 12);
      ctx.clip();
      const ratio = Math.min(74 / logoImg.width, 74 / logoImg.height);
      const dw = logoImg.width * ratio;
      const dh = logoImg.height * ratio;
      ctx.drawImage(logoImg, pad + 6 + (74 - dw) / 2, 62 + (74 - dh) / 2, dw, dh);
      ctx.restore();
      textX = pad + 108;
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 32px Manrope, system-ui, sans-serif';
    ctx.fillText(companyName, textX, 92);

    ctx.fillStyle = 'rgba(255,255,255,0.84)';
    ctx.font = '400 18px Manrope, system-ui, sans-serif';
    if (companyAddress) ctx.fillText(companyAddress.slice(0, 56), textX, 126);
    const contactLine = [companyEmail, companyPhone].filter(Boolean).join('  ·  ');
    if (contactLine) ctx.fillText(contactLine, textX, 154);
    if (options.showTaxInfo && profile?.taxId) {
      ctx.fillText(`Tax ID: ${profile.taxId}`, textX, 182);
    }

    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '600 15px Manrope, system-ui, sans-serif';
    ctx.fillText('TAX INVOICE', W - pad, 80);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 38px Manrope, system-ui, sans-serif';
    ctx.fillText(invoice.invoiceNumber, W - pad, 128);

    const statusText = invoice.status.toUpperCase();
    ctx.font = '700 14px Manrope, system-ui, sans-serif';
    const pillW = ctx.measureText(statusText).width + 34;
    drawRoundedRect(ctx, W - pad - pillW, 148, pillW, 34, 17);
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(statusText, W - pad - 17, 170);
    ctx.textAlign = 'left';

    y = 290;
  } else if (options.template === 'modern') {
    drawRoundedRect(ctx, pad, 52, W - pad * 2, 188, 24);
    ctx.fillStyle = '#F7F3EF';
    ctx.fill();
    ctx.fillStyle = accent;
    drawRoundedRect(ctx, pad, 52, 12, 188, 6);
    ctx.fill();

    let textX = pad + 38;
    if (logoImg) {
      ctx.save();
      drawRoundedRect(ctx, textX, 82, 76, 76, 14);
      ctx.clip();
      const ratio = Math.min(76 / logoImg.width, 76 / logoImg.height);
      const dw = logoImg.width * ratio;
      const dh = logoImg.height * ratio;
      ctx.drawImage(logoImg, textX + (76 - dw) / 2, 82 + (76 - dh) / 2, dw, dh);
      ctx.restore();
      textX += 96;
    }

    ctx.fillStyle = '#23131A';
    ctx.font = '700 30px Manrope, system-ui, sans-serif';
    ctx.fillText(companyName, textX, 112);

    ctx.fillStyle = '#6A535C';
    ctx.font = '400 17px Manrope, system-ui, sans-serif';
    if (companyAddress) ctx.fillText(companyAddress.slice(0, 56), textX, 144);
    const contactLine = [companyEmail, companyPhone].filter(Boolean).join('  ·  ');
    if (contactLine) ctx.fillText(contactLine, textX, 172);
    if (options.showTaxInfo && profile?.taxId) {
      ctx.fillText(`Tax ID: ${profile.taxId}`, textX, 200);
    }

    ctx.textAlign = 'right';
    ctx.fillStyle = accent;
    ctx.font = '700 15px Manrope, system-ui, sans-serif';
    ctx.fillText('INVOICE', W - pad - 32, 102);
    ctx.fillStyle = '#23131A';
    ctx.font = '700 34px Manrope, system-ui, sans-serif';
    ctx.fillText(invoice.invoiceNumber, W - pad - 32, 146);
    ctx.fillStyle = '#6A535C';
    ctx.font = '600 15px Manrope, system-ui, sans-serif';
    ctx.fillText(`Status: ${invoice.status.toUpperCase()}`, W - pad - 32, 182);
    ctx.textAlign = 'left';

    y = 290;
  } else {
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, W, 14);

    let textX = pad;
    if (logoImg) {
      ctx.save();
      drawRoundedRect(ctx, pad, 62, 74, 74, 12);
      ctx.clip();
      const ratio = Math.min(74 / logoImg.width, 74 / logoImg.height);
      const dw = logoImg.width * ratio;
      const dh = logoImg.height * ratio;
      ctx.drawImage(logoImg, pad + (74 - dw) / 2, 62 + (74 - dh) / 2, dw, dh);
      ctx.restore();
      textX = pad + 94;
    }

    ctx.fillStyle = '#1E1418';
    ctx.font = '700 30px Manrope, system-ui, sans-serif';
    ctx.fillText(companyName, textX, 94);

    ctx.fillStyle = '#655159';
    ctx.font = '400 17px Manrope, system-ui, sans-serif';
    if (companyAddress) ctx.fillText(companyAddress.slice(0, 60), textX, 126);
    const contactLine = [companyEmail, companyPhone].filter(Boolean).join('  ·  ');
    if (contactLine) ctx.fillText(contactLine, textX, 152);
    if (options.showTaxInfo && profile?.taxId) {
      ctx.fillText(`Tax ID: ${profile.taxId}`, textX, 178);
    }

    ctx.textAlign = 'right';
    ctx.fillStyle = '#1E1418';
    ctx.font = '700 36px Manrope, system-ui, sans-serif';
    ctx.fillText('INVOICE', W - pad, 98);
    ctx.fillStyle = accent;
    ctx.font = '700 22px Manrope, system-ui, sans-serif';
    ctx.fillText(invoice.invoiceNumber, W - pad, 134);
    ctx.fillStyle = '#655159';
    ctx.font = '600 15px Manrope, system-ui, sans-serif';
    ctx.fillText(invoice.status.toUpperCase(), W - pad, 164);
    ctx.textAlign = 'left';

    ctx.strokeStyle = '#E5DCD4';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pad, 214);
    ctx.lineTo(W - pad, 214);
    ctx.stroke();

    y = 262;
  }

  // Bill To & Invoice Metadata row
  const colMid = W * 0.56;
  ctx.fillStyle = '#8C707A';
  ctx.font = '700 14px Manrope, system-ui, sans-serif';
  ctx.fillText('BILL TO', pad, y);

  ctx.fillStyle = '#1F0F16';
  ctx.font = '700 24px Manrope, system-ui, sans-serif';
  ctx.fillText(client?.businessName || 'Valued Client', pad, y + 34);

  ctx.fillStyle = '#5F4B53';
  ctx.font = '400 18px Manrope, system-ui, sans-serif';
  let billY = y + 64;
  if (client?.name) {
    ctx.fillText(`Attn: ${client.name}`, pad, billY);
    billY += 28;
  }
  if (client?.email) {
    ctx.fillText(client.email, pad, billY);
    billY += 28;
  }
  if (client?.phone) {
    ctx.fillText(client.phone, pad, billY);
  }

  drawRoundedRect(ctx, colMid, y - 16, W - pad - colMid, 146, 18);
  ctx.fillStyle = '#FAF6F1';
  ctx.fill();
  ctx.strokeStyle = '#E9DED3';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const metaRows: [string, string][] = [
    ['Issue Date', invoice.issueDate],
    ['Due Date', invoice.dueDate],
    ['Currency', invoice.currency || 'NGN'],
    ['Total Due', formatNairaPlain(invoice.totalAmount)],
  ];
  let metaY = y + 18;
  for (const [label, val] of metaRows) {
    ctx.fillStyle = '#755B64';
    ctx.font = '500 16px Manrope, system-ui, sans-serif';
    ctx.fillText(label, colMid + 24, metaY);

    ctx.textAlign = 'right';
    ctx.fillStyle = label === 'Total Due' ? accent : '#1F0F16';
    ctx.font =
      label === 'Total Due'
        ? '700 18px Manrope, system-ui, sans-serif'
        : '600 16px Manrope, system-ui, sans-serif';
    ctx.fillText(val, W - pad - 24, metaY);
    ctx.textAlign = 'left';
    metaY += 30;
  }

  y += 186;

  // Table Header
  drawRoundedRect(ctx, pad, y, W - pad * 2, 52, 12);
  ctx.fillStyle = options.template === 'classic' ? '#F3ECE5' : accent;
  ctx.fill();

  ctx.fillStyle = options.template === 'classic' ? '#2A141D' : '#FFFFFF';
  ctx.font = '700 15px Manrope, system-ui, sans-serif';
  ctx.fillText('DESCRIPTION', pad + 22, y + 32);
  ctx.textAlign = 'right';
  ctx.fillText('QTY', W - pad - 340, y + 32);
  ctx.fillText('UNIT PRICE', W - pad - 180, y + 32);
  ctx.fillText('TOTAL', W - pad - 22, y + 32);
  ctx.textAlign = 'left';

  y += 68;

  const items =
    invoice.items.length > 0
      ? invoice.items
      : [{ id: '1', description: 'Professional Services', quantity: 1, unitPrice: invoice.totalAmount }];

  items.forEach((item, idx) => {
    const descLines = wrapText(ctx, item.description, 560);
    const rowH = Math.max(54, descLines.length * 26 + 24);

    if (idx % 2 === 1) {
      drawRoundedRect(ctx, pad, y - 6, W - pad * 2, rowH, 10);
      ctx.fillStyle = '#FCF9F6';
      ctx.fill();
    }

    ctx.fillStyle = '#231018';
    ctx.font = '500 18px Manrope, system-ui, sans-serif';
    descLines.forEach((line, li) => {
      ctx.fillText(line, pad + 22, y + 26 + li * 26);
    });

    ctx.textAlign = 'right';
    ctx.fillStyle = '#5F4B53';
    ctx.font = '500 17px Manrope, system-ui, sans-serif';
    ctx.fillText(String(item.quantity), W - pad - 340, y + 26);
    ctx.fillText(formatNairaPlain(item.unitPrice), W - pad - 180, y + 26);

    ctx.fillStyle = '#1F0F16';
    ctx.font = '700 17px Manrope, system-ui, sans-serif';
    ctx.fillText(formatNairaPlain(item.quantity * item.unitPrice), W - pad - 22, y + 26);
    ctx.textAlign = 'left';

    ctx.strokeStyle = '#EFE6DD';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad, y + rowH - 6);
    ctx.lineTo(W - pad, y + rowH - 6);
    ctx.stroke();

    y += rowH;
  });

  y += 28;

  // Totals Block (Right)
  const totalsX = W - pad - 410;
  const totalsW = 410;
  const totalRows: { label: string; value: string }[] = [
    { label: 'Subtotal', value: formatNairaPlain(subtotal) },
  ];
  if (options.showTaxInfo) {
    totalRows.push({
      label: `Tax (${invoice.taxRate}%)`,
      value: formatNairaPlain(taxAmount),
    });
  }
  if (invoice.discountAmount > 0) {
    totalRows.push({
      label: 'Discount',
      value: `-${formatNairaPlain(invoice.discountAmount)}`,
    });
  }

  let ty = y;
  for (const r of totalRows) {
    ctx.fillStyle = '#6A535C';
    ctx.font = '500 17px Manrope, system-ui, sans-serif';
    ctx.fillText(r.label, totalsX + 16, ty + 20);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#1F0F16';
    ctx.font = '600 17px Manrope, system-ui, sans-serif';
    ctx.fillText(r.value, totalsX + totalsW - 16, ty + 20);
    ctx.textAlign = 'left';
    ty += 34;
  }

  ty += 8;
  drawRoundedRect(ctx, totalsX, ty, totalsW, 64, 14);
  ctx.fillStyle = accent;
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = '600 17px Manrope, system-ui, sans-serif';
  ctx.fillText('TOTAL DUE', totalsX + 22, ty + 38);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 24px Manrope, system-ui, sans-serif';
  ctx.fillText(formatNairaPlain(invoice.totalAmount), totalsX + totalsW - 22, ty + 40);
  ctx.textAlign = 'left';

  // Bank Details Box (Left of Totals)
  if (options.showBankDetails && profile && (profile.bankName || profile.accountNumber || profile.accountName)) {
    const bankW = W - pad * 2 - totalsW - 40;
    drawRoundedRect(ctx, pad, y - 4, bankW, 186, 18);
    ctx.fillStyle = '#F6F0FA';
    ctx.fill();
    ctx.strokeStyle = '#E1D5F4';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = accent;
    ctx.font = '700 14px Manrope, system-ui, sans-serif';
    ctx.fillText('PAYMENT & BANK DETAILS', pad + 24, y + 30);

    ctx.fillStyle = '#24121A';
    ctx.font = '600 17px Manrope, system-ui, sans-serif';
    let by = y + 62;
    if (profile.bankName) {
      ctx.fillText(`Bank: ${profile.bankName}`, pad + 24, by);
      by += 30;
    }
    if (profile.accountName) {
      ctx.fillText(`Account Name: ${profile.accountName}`, pad + 24, by);
      by += 30;
    }
    if (profile.accountNumber) {
      ctx.font = '700 20px Manrope, system-ui, sans-serif';
      ctx.fillText(`Account No: ${profile.accountNumber}`, pad + 24, by + 2);
      by += 32;
    }
    if (invoice.paymentReference) {
      ctx.fillStyle = '#15803D';
      ctx.font = '600 14px Manrope, system-ui, sans-serif';
      ctx.fillText(`Paid Ref: ${invoice.paymentReference}`, pad + 24, by);
    }
  }

  // Notes & Signature
  const footerTop = Math.max(ty + 110, H - 290);
  if (options.showNotes) {
    const noteText = invoice.notes || profile?.defaultNotes || 'Thank you for your business.';
    ctx.fillStyle = '#8C707A';
    ctx.font = '700 13px Manrope, system-ui, sans-serif';
    ctx.fillText('NOTES & TERMS', pad, footerTop);

    ctx.fillStyle = '#534149';
    ctx.font = '400 16px Manrope, system-ui, sans-serif';
    const noteLines = wrapText(ctx, noteText, 640).slice(0, 4);
    noteLines.forEach((line, idx) => {
      ctx.fillText(line, pad, footerTop + 28 + idx * 24);
    });

    if (profile?.signatureName) {
      ctx.strokeStyle = '#D5C7BB';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(W - pad - 280, footerTop + 62);
      ctx.lineTo(W - pad, footerTop + 62);
      ctx.stroke();

      ctx.textAlign = 'right';
      ctx.fillStyle = '#1F0F16';
      ctx.font = '700 17px Manrope, system-ui, sans-serif';
      ctx.fillText(profile.signatureName, W - pad, footerTop + 88);
      ctx.fillStyle = '#755B64';
      ctx.font = '400 14px Manrope, system-ui, sans-serif';
      ctx.fillText('Authorized Signatory', W - pad, footerTop + 110);
      ctx.textAlign = 'left';
    }
  }

  ctx.strokeStyle = '#EFE6DD';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(pad, H - 72);
  ctx.lineTo(W - pad, H - 72);
  ctx.stroke();

  ctx.fillStyle = '#8C707A';
  ctx.font = '500 14px Manrope, system-ui, sans-serif';
  ctx.fillText(`${companyName}  ·  ${invoice.invoiceNumber}`, pad, H - 40);
  ctx.textAlign = 'right';
  ctx.fillText(companyEmail || 'StructuraHQ Invoice', W - pad, H - 40);
  ctx.textAlign = 'left';

  return canvas;
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function downloadInvoicePng(
  invoice: Invoice,
  client: Client | undefined,
  workspace: Workspace,
  options: InvoiceExportOptions
): Promise<void> {
  const canvas = await renderInvoiceCanvas(invoice, client, workspace, options);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Unable to generate PNG image');
  triggerDownload(blob, `${invoice.invoiceNumber}.png`);
}

function buildSinglePagePdfFromJpeg(jpegBytes: Uint8Array, imgW: number, imgH: number): Blob {
  const pageW = 595.28;
  const pageH = 841.89;
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0];
  let byteLength = 0;

  const pushStr = (s: string) => {
    const b = encoder.encode(s);
    chunks.push(b);
    byteLength += b.length;
  };
  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    byteLength += b.length;
  };

  pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

  offsets.push(byteLength);
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  offsets.push(byteLength);
  pushStr('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

  offsets.push(byteLength);
  pushStr(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`
  );

  offsets.push(byteLength);
  pushStr(
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${imgW} /Height ${imgH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
  );
  pushBytes(jpegBytes);
  pushStr('\nendstream\nendobj\n');

  const contentStream = `q\n${pageW} 0 0 ${pageH} 0 0 cm\n/Im0 Do\nQ\n`;
  offsets.push(byteLength);
  pushStr(
    `5 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\nendobj\n`
  );

  const xrefPos = byteLength;
  pushStr(`xref\n0 ${offsets.length}\n`);
  pushStr('0000000000 65535 f \n');
  for (let i = 1; i < offsets.length; i++) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }

  pushStr(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`);
  return new Blob(chunks as BlobPart[], { type: 'application/pdf' });
}

export async function downloadInvoicePdf(
  invoice: Invoice,
  client: Client | undefined,
  workspace: Workspace,
  options: InvoiceExportOptions
): Promise<void> {
  const canvas = await renderInvoiceCanvas(invoice, client, workspace, options);
  const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.94);
  const base64 = jpegDataUrl.split(',')[1];
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const pdfBlob = buildSinglePagePdfFromJpeg(bytes, canvas.width, canvas.height);
  triggerDownload(pdfBlob, `${invoice.invoiceNumber}.pdf`);
}
