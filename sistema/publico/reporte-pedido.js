// PDF del pedido a bodega: datos y precios de cada producto, sin descripciones.
import { q, fechaCorta, plano } from './comun.js';

// La letra estándar del PDF solo conoce el alfabeto latino.
const limpio = (t) => String(t ?? '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/…/g, '...').replace(/[^\n\x20-\x7E\xA0-\xFF]/g, '');

async function logo() {
  try {
    const blob = await (await fetch('logo.png')).blob();
    const url = await new Promise((listo) => { const l = new FileReader(); l.onload = () => listo(l.result); l.readAsDataURL(blob); });
    const imagen = new Image();
    imagen.src = url;
    await imagen.decode();
    return { url, proporcion: imagen.height / imagen.width };
  } catch { return null; }
}

export async function reportePedido({ productos, cantidades, sucursalId, sucursal, fecha, genero }) {
  const { jsPDF, autoTable } = await import('./vendor/pdf.js');
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'letter' });
  const ancho = doc.internal.pageSize.getWidth();
  const alto = doc.internal.pageSize.getHeight();
  const azul = [36, 52, 68];
  const escribir = (t, x, y, opciones) => doc.text(limpio(t), x, y, opciones);

  const marca = await logo();
  if (marca) doc.addImage(marca.url, 'PNG', 12, 10, 26, 26 * marca.proporcion);
  const x = marca ? 43 : 12;
  doc.setTextColor(...azul).setFont('helvetica', 'bold').setFontSize(16);
  escribir('Librería Cristiana El Shaddai', x, 17);
  doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(90);
  escribir('Coatepeque, Guatemala', x, 23);
  doc.setTextColor(...azul).setFont('helvetica', 'bold').setFontSize(14);
  escribir('PEDIDO A BODEGA', ancho - 12, 17, { align: 'right' });
  doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(60);
  escribir(`Sucursal: ${sucursal}`, ancho - 12, 23, { align: 'right' });
  escribir(`Fecha: ${fechaCorta(fecha)}`, ancho - 12, 28, { align: 'right' });
  escribir(`Generado por: ${genero}`, ancho - 12, 33, { align: 'right' });

  let unidades = 0;
  let total = 0;
  const filas = productos.map((p) => {
    const n = cantidades.get(`${sucursalId}-${p.id}`) ?? 0;
    const precio = p.precio_vigente_centavos;
    unidades += n;
    total += n * (precio ?? 0);
    const datos = [p.autor, p.editorial, p.version, p.tipo_biblia, p.tamano_biblia, p.cubierta, p.idioma, p.categoria].filter(Boolean).join(' · ');
    return [p.id, limpio(`${p.titulo}${datos ? `\n${datos}` : ''}`), limpio(p.isbn || '-'), p[`stock_${sucursalId}`], n || '', precio == null ? 'Consultar' : q(precio), n && precio != null ? q(n * precio) : ''];
  });

  autoTable(doc, {
    startY: 40,
    margin: { left: 12, right: 12, bottom: 16 },
    head: [['ID', 'Producto', 'ISBN', 'Hay', 'Pedir', 'Precio de venta', 'Subtotal']],
    body: filas,
    foot: unidades ? [['', 'Total', '', '', unidades, '', q(total)]] : undefined,
    showFoot: 'lastPage',
    theme: 'grid',
    didParseCell: (c) => { if (c.section === 'foot') c.cell.styles.halign = c.column.index === 4 ? 'center' : c.column.index === 6 ? 'right' : 'left'; },
    styles: { font: 'helvetica', fontSize: 9, cellPadding: 2, textColor: [31, 41, 51], lineColor: [214, 222, 229], valign: 'middle' },
    headStyles: { fillColor: azul, textColor: 255, fontStyle: 'bold' },
    footStyles: { fillColor: [238, 242, 246], textColor: azul, fontStyle: 'bold' },
    columnStyles: { 0: { cellWidth: 12 }, 2: { cellWidth: 30 }, 3: { cellWidth: 12, halign: 'center' }, 4: { cellWidth: 14, halign: 'center', fontStyle: 'bold' }, 5: { cellWidth: 28, halign: 'right' }, 6: { cellWidth: 28, halign: 'right' } },
  });

  const paginas = doc.getNumberOfPages();
  for (let i = 1; i <= paginas; i++) {
    doc.setPage(i).setFont('helvetica', 'normal').setFontSize(8).setTextColor(120);
    escribir(`${productos.length} producto${productos.length === 1 ? '' : 's'}`, 12, alto - 8);
    escribir(`Página ${i} de ${paginas}`, ancho - 12, alto - 8, { align: 'right' });
  }
  doc.save(`pedido-${plano(sucursal).replace(/\s+/g, '-')}-${fecha}.pdf`);
}
