'use strict';
const path = require('path');
const { createApp } = require('./src/app');
const { openDb } = require('./src/db');
const { seedIfEmpty } = require('./src/seed');
const { startReminderWorker } = require('./src/email');

const PORT = process.env.PORT || 3000;
const db = openDb(process.env.DB_PATH || path.join(__dirname, 'data', 'clinicare.db'));
seedIfEmpty(db);

const app = createApp(db);
app.listen(PORT, () => console.log(`CliniCare listening on port ${PORT}`));

startReminderWorker(db);
