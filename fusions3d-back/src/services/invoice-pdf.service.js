const PDFDocument = require('pdfkit');
const repository = require('../repositories/checkout.repository');
const checkoutService = require('./checkout.service');
const { AppError } = require('../utils/app.error');

/** Tipo de IVA general. Los precios de venta ya lo incluyen. */
const VAT_RATE = 0.21;

const roundCurrency = (value) => Math.round(value * 100) / 100;
const money = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' });
const dateFormatter = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric' });

const COLORS = { ink: '#111827', muted: '#6b7280', line: '#e5e7eb', brand: '#ff6a13' };

function companyData() {
  return {
    name: process.env.COMPANY_NAME || 'Fusions3D',
    taxId: process.env.COMPANY_TAX_ID || '',
    address: process.env.COMPANY_ADDRESS || '',
    email: process.env.COMPANY_EMAIL || ''
  };
}

/** Base imponible e IVA de un total con IVA incluido. */
function vatBreakdown(total) {
  const base = roundCurrency(total / (1 + VAT_RATE));
  return { base, vat: roundCurrency(total - base) };
}

class InvoicePdfService {
  /** PDF de la factura de un pedido. Solo existe si la factura se ha emitido (pedido pagado). */
  async build(order) {
    const ticket = await repository.findTicketByOrder(order._id);
    if (!ticket || ticket.status !== 'issued') {
      throw new AppError('La factura todavía no está emitida: el pedido no está pagado', 409, 'INVOICE_NOT_ISSUED');
    }

    const detail = await checkoutService.buildOrderDetail(order);
    const buffer = await this.render({ order: detail.order, items: detail.items, ticket, company: companyData() });
    const number = ticket.number ?? order.code;

    return { buffer, filename: `factura-${number}.pdf` };
  }

  render({ order, items, ticket, company }) {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 50, info: { Title: `Factura ${ticket.number ?? order.code}`, Author: company.name } });
      const chunks = [];
      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const left = doc.page.margins.left;
      const right = doc.page.width - doc.page.margins.right;
      const width = right - left;

      // Cabecera
      doc.fillColor(COLORS.brand).font('Helvetica-Bold').fontSize(22).text(company.name, left, 50);
      doc.fillColor(COLORS.ink).fontSize(18).text('FACTURA', left, 50, { width, align: 'right' });
      doc.font('Helvetica').fontSize(10).fillColor(COLORS.muted)
        .text(`Nº ${ticket.number ?? '—'}`, left, 74, { width, align: 'right' })
        .text(`Fecha: ${dateFormatter.format(new Date(ticket.issuedAt ?? order.createdAt))}`, { width, align: 'right' })
        .text(`Pedido: ${order.code}`, { width, align: 'right' });

      // Emisor y cliente
      const blockTop = 130;
      doc.fillColor(COLORS.muted).fontSize(9).text('EMISOR', left, blockTop);
      doc.fillColor(COLORS.ink).fontSize(10).text(
        [company.name, company.taxId && `NIF: ${company.taxId}`, company.address, company.email].filter(Boolean).join('\n'),
        left,
        blockTop + 14,
        { width: width / 2 - 10 }
      );

      const billing = ticket.billing ?? {};
      const shipping = order.shippingAddress;
      const customerLines = [
        billing.name ?? shipping?.name,
        billing.email,
        billing.address ?? (shipping ? [shipping.street, `${shipping.postalCode} ${shipping.city}`, shipping.country].join(', ') : null)
      ].filter(Boolean);

      doc.fillColor(COLORS.muted).fontSize(9).text('CLIENTE', left + width / 2, blockTop);
      doc.fillColor(COLORS.ink).fontSize(10).text(customerLines.join('\n') || '—', left + width / 2, blockTop + 14, { width: width / 2 });

      // Tabla de líneas
      const columns = [
        { label: 'Descripción', x: left, width: width * 0.52, align: 'left' },
        { label: 'Cant.', x: left + width * 0.52, width: width * 0.1, align: 'right' },
        { label: 'Precio ud.', x: left + width * 0.62, width: width * 0.18, align: 'right' },
        { label: 'Importe', x: left + width * 0.8, width: width * 0.2, align: 'right' }
      ];

      let y = 230;
      doc.font('Helvetica-Bold').fontSize(9).fillColor(COLORS.muted);
      columns.forEach((column) => doc.text(column.label.toUpperCase(), column.x, y, { width: column.width, align: column.align }));
      y += 16;
      doc.moveTo(left, y).lineTo(right, y).strokeColor(COLORS.line).stroke();
      y += 8;

      doc.font('Helvetica').fontSize(10).fillColor(COLORS.ink);
      for (const item of items) {
        const description = [
          item.printName ?? 'Impresión 3D',
          [item.materialName, item.color].filter(Boolean).join(' · '),
          item.sku ? `SKU ${item.sku}` : null
        ].filter(Boolean).join('\n');

        const rowHeight = Math.max(doc.heightOfString(description, { width: columns[0].width }), 14);
        if (y + rowHeight > doc.page.height - 200) {
          doc.addPage();
          y = 50;
        }

        doc.text(description, columns[0].x, y, { width: columns[0].width });
        doc.text(String(item.quantity), columns[1].x, y, { width: columns[1].width, align: 'right' });
        doc.text(money.format(item.price), columns[2].x, y, { width: columns[2].width, align: 'right' });
        doc.text(money.format(item.totalPrice), columns[3].x, y, { width: columns[3].width, align: 'right' });
        y += rowHeight + 10;
        doc.moveTo(left, y - 5).lineTo(right, y - 5).strokeColor(COLORS.line).stroke();
      }

      // Totales
      const { base, vat } = vatBreakdown(order.amount);
      const totals = [
        ['Subtotal', money.format(order.subtotal)],
        ...(order.discount > 0 ? [[`Descuento${order.couponCode ? ` (${order.couponCode})` : ''}`, `-${money.format(order.discount)}`]] : []),
        ['Base imponible', money.format(base)],
        [`IVA (${Math.round(VAT_RATE * 100)} %)`, money.format(vat)]
      ];

      y += 10;
      const labelX = left + width * 0.5;
      const labelWidth = width * 0.3;
      const valueX = left + width * 0.8;
      const valueWidth = width * 0.2;

      doc.fontSize(10);
      for (const [label, value] of totals) {
        doc.fillColor(COLORS.muted).text(label, labelX, y, { width: labelWidth, align: 'right' });
        doc.fillColor(COLORS.ink).text(value, valueX, y, { width: valueWidth, align: 'right' });
        y += 16;
      }

      doc.moveTo(labelX, y).lineTo(right, y).strokeColor(COLORS.ink).stroke();
      y += 8;
      doc.font('Helvetica-Bold').fontSize(13).fillColor(COLORS.ink)
        .text('TOTAL', labelX, y, { width: labelWidth, align: 'right' })
        .text(money.format(order.amount), valueX, y, { width: valueWidth, align: 'right' });

      doc.font('Helvetica').fontSize(8).fillColor(COLORS.muted).text(
        'Precios con IVA incluido. Gracias por tu compra.',
        left,
        doc.page.height - 70,
        { width, align: 'center' }
      );

      doc.end();
    });
  }
}

module.exports = new InvoicePdfService();
module.exports.vatBreakdown = vatBreakdown;
