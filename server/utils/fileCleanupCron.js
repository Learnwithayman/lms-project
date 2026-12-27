const cron = require('node-cron');
const { nightly } = require('./fileCleanup');

// 🧹 Item 47 step 11: every night at 4:30 AM Cairo. Does nothing until the admin turns "Clean up by itself" on.
cron.schedule('30 4 * * *', nightly, { timezone: 'Africa/Cairo' });

module.exports = { nightly };
