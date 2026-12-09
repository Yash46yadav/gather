import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { z } from 'zod';
import { HttpError } from '../http.js';

export const ticketPath = (slug,id) => `/event/${encodeURIComponent(slug)}/ticket/${id}`;

export async function ticketReceipt(pool,slug,id) {
  if (!z.uuid().safeParse(id).success) throw new HttpError(404,'Ticket not found.');
  const {rows:[ticket]} = await pool.query(
    `SELECT e.title,e.starts_at,e.status,e.config->>'venue' AS venue,t.name AS ticket,r.id
       FROM registrations r JOIN events e ON e.id=r.event_id
       JOIN tickets t ON t.id=r.ticket_id JOIN organizations o ON o.id=e.org_id
      WHERE e.slug=$1 AND r.id=$2 AND e.status<>'draft' AND NOT e.moderated AND o.active`,[slug,id]);
  if (!ticket) throw new HttpError(404,'Ticket not found.');
  const {status,...details} = ticket;
  return {...details,valid:status==='published'};
}

const pdfText = (value,fallback) => {
  const cleaned = String(value || '').normalize('NFKD').replace(/[^\x20-\x7e]/g,'').trim();
  return cleaned || fallback;
};
export async function downloadTicket(res,receipt,verificationUrl) {
  if (!receipt.valid) throw new HttpError(409,'This ticket is cancelled.');
  const code = await QRCode.toBuffer(verificationUrl,{width:400,errorCorrectionLevel:'M'});
  const pdf = new PDFDocument({size:'A5',margin:36,info:{Title:'Gather event ticket'}});
  res.type('application/pdf').attachment(`gather-ticket-${receipt.id.slice(0,8)}.pdf`);
  pdf.pipe(res);
  pdf.fillColor('#3546ac').font('Helvetica-Bold').fontSize(12).text('GATHER  /  EVENT TICKET');
  pdf.moveDown().fillColor('#202849').fontSize(24).text(pdfText(receipt.title,'Event admission'));
  pdf.moveDown(.65).font('Helvetica').fontSize(12)
    .text(pdfText(receipt.ticket,'Event pass'))
    .text(new Date(receipt.starts_at).toISOString().replace('T',' ').slice(0,16)+' UTC')
    .text(pdfText(receipt.venue,'See the event page for venue details.'));
  pdf.moveDown().fontSize(10).text('Registration ID').text(receipt.id);
  pdf.moveDown().image(code,{width:158,align:'center'});
  pdf.moveDown().fontSize(10).text('Scan to verify your registration.',{align:'center'});
  pdf.end();
}
