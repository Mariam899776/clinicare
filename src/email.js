'use strict';
// Appointment reminders by email.
// Works only when SMTP env vars are set (GMAIL_USER / GMAIL_APP_PASSWORD / NOTIFY_FROM).
// Without them the worker runs in "log only" mode, which keeps the demo free.

let transporter = null;
function getTransporter() {
  if (transporter) return transporter;
  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_APP_PASSWORD;
  if (!user || !pass) return null;
  const nodemailer = require('nodemailer');
  transporter = nodemailer.createTransport({
    service: 'gmail', auth: { user, pass }
  });
  return transporter;
}

function sendReminder(booking, doctorName, clinicName) {
  const t = getTransporter();
  const subject = `تذكير بموعدك في ${clinicName}`;
  const text = [
    `أهلًا ${booking.patient_name},`,
    ``,
    `ده تذكير بموعدك النهارده الساعة ${booking.time_label} مع ${doctorName} في ${clinicName}.`,
    `رقم الحجز: ${booking.ref}`,
    ``,
    `لو محتاج تلغي أو تغيّر الميعاد، اتصل بالعيادة أو استخدم رقم الحجز في صفحة "تابع حجزك".`
  ].join('\n');
  if (!t || !booking.patient_email) {
    console.log(`[reminder] (log only) to=${booking.patient_email || 'no-email'} ref=${booking.ref}`);
    return Promise.resolve({ sent: false });
  }
  return t.sendMail({
    from: process.env.NOTIFY_FROM || process.env.GMAIL_USER,
    to: booking.patient_email, subject, text
  }).then(() => ({ sent: true }));
}

// Every few minutes: find confirmed bookings happening in the next 24 hours
// that have not been reminded yet, and send/mark them.
function startReminderWorker(db) {
  const { fmtTime } = require('./slots');
  const tick = () => {
    try {
      const now = new Date();
      const horizon = new Date(now.getTime() + 24 * 60 * 60 * 1000);
      const rows = db.prepare(`
        SELECT b.*, d.name AS doctor_name FROM bookings b
        JOIN doctors d ON d.id = b.doctor_id
        WHERE b.status = 'confirmed' AND b.reminded_at IS NULL
          AND (b.day || 'T' || printf('%02d:%02d', b.start_min/60, b.start_min%60))
              BETWEEN ? AND ?`).all(
        toLocal(now), toLocal(horizon));
      const clinic = require('./db').getSetting(db, 'clinic_name') || 'العيادة';
      for (const b of rows) {
        b.time_label = fmtTime(b.start_min);
        Promise.resolve(sendReminder(b, b.doctor_name, clinic))
          .then(() => db.prepare('UPDATE bookings SET reminded_at = ? WHERE id = ?')
            .run(new Date().toISOString(), b.id))
          .catch(e => console.error('[reminder] failed', e.message));
      }
    } catch (e) { console.error('[reminder] tick error', e.message); }
  };
  function toLocal(d) {
    const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(d);
    const g = k => p.find(x => x.type === k).value;
    return `${g('year')}-${g('month')}-${g('day')}T${g('hour') === '24' ? '00' : g('hour')}:${g('minute')}`;
  }
  tick();
  return setInterval(tick, 5 * 60 * 1000);
}

module.exports = { sendReminder, startReminderWorker };
