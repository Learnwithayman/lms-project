const express = require('express');
const dotenv = require('dotenv').config();
const connectDB = require('./config/db');
const cors = require('cors'); 

const port = process.env.PORT || 5000;

// Connect to MongoDB Database
connectDB();

// --- Start the WhatsApp Bot & Automated Systems ---
require('./utils/whatsappBot');
require('./utils/cronJobs'); // Turns on the automated time-based WhatsApp alerts
require('./utils/pauseCrons'); // ⏸️ Return-day alerts for paused / away students (10 AM Cairo admin, 10 AM Eastern student)
require('./utils/reportDeadlines'); // 📋 Plan & report deadline reminders + approval nudge (10 AM Cairo)
require('./utils/rescheduleCrons'); // 🗓️ Monday schedule check (10 AM Cairo) + makeup credit expiry warnings (10 AM Eastern)
require('./utils/groupIds').loadSwitchFlag(); // 🔄 Step 8: old group IDs are understood until "Switch to new IDs" is applied
require('./utils/paypalSyncCron'); // 💳 Step 17: daily PayPal cycles sync (9 AM Cairo), only when switched on in the admin panel
require('./utils/fileCleanupCron'); // 🧹 Item 47 step 11: old homework photos to the Drive bin (4:30 AM Cairo), only when switched on by the admin
require('./utils/billingAlerts'); // 📦🧾 Step 18: "package finished" (9:15 AM Cairo daily) + after-pay invoice reminder (26th, 9:30 AM Cairo)
require('./utils/owner/ownerCron'); // 💼 Item 10: Owner Dashboard daily job (9:40 AM Cairo: recurring expenses + PayPal income, read-only); does nothing until an owner account exists

// 💰 Turn on the new Monthly Payroll Robotic Accountant
const { startPayrollCron } = require('./utils/payrollCron');
startPayrollCron(); 


const app = express();

// Middleware Configuration — Robust CORS Configuration
const allowedOrigins = [
  'https://lms.learnwithayman.com',
  // 🎁 W2 26 Nov: the public website posts the free-trial form and books the trial class, so it
  // must be allowed too. Only the public /api/leads routes are open to it; everything else still
  // needs a login token.
  'https://learnwithayman.com',
  'https://www.learnwithayman.com',
  'http://localhost:3000' // Keeps it working for local tests too!
];

app.use(cors({
  origin: function (origin, callback) {
    // Allow requests with no origin (like mobile apps or curl requests)
    if (!origin) return callback(null, true);
    if (allowedOrigins.indexOf(origin) === -1) {
      const msg = 'The CORS policy for this site does not allow access from the specified Origin.';
      return callback(new Error(msg), false);
    }
    return callback(null, true);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

// 💼 Item 10 Phase 4: the personal budget app asks for its WhatsApp code here. Before express.json(), because the
// signature is checked on the exact bytes it sent.
app.use('/api/budget-link', require('./routes/budgetLinkRoutes'));

app.use(express.json());
app.use(express.urlencoded({ extended: false }));

// ✨ RENDER HEALTH CHECK ROUTE ✨
// Render requests a valid HTTP response to confirm your server booted up cleanly on their architecture!
app.get('/', (req, res) => {
  res.status(200).send('🚀 Learn With Ayman LMS Backend Engine is Live and Healthy!');
});

// API Route Handlers
app.use('/api/courses', require('./routes/courseRoutes'));
app.use('/api/users', require('./routes/userRoutes'));
app.use('/api/admin', require('./routes/adminRoutes'));
app.use('/api/schedule', require('./routes/scheduleRoutes'));
app.use('/api/leads', require('./routes/leadRoutes'));
app.use('/api/quizzes', require('./routes/quizRoutes')); // 🎯 Item 37: the free quizzes under the website sample videos
app.use('/api/subscriptions', require('./routes/subscriptionRoutes')); // Subscription & Makeup Engine
app.use('/api/paypal', require('./routes/paypalRoutes')); // 💳 PayPal webhook & manual renew
app.use('/api/progress', require('./routes/progressRoutes')); // Progress Hub Sprint Routes
app.use('/api/student', require('./routes/studentRoutes')); 
app.use('/api/groups', require('./routes/groupRoutes')); // 👥 Step 13: group courses
app.use('/api/schedule-links', require('./routes/scheduleLinkRoutes')); // 📅 Item 21: "choose your weekly times" links
app.use('/api/trial-links', require('./routes/trialLinkRoutes')); // 🎁 Item 23: free trial links
app.use('/api/free-times', require('./routes/freeTimesRoutes')); // 🔗 Row 51: a teacher's free spots link (view only)
app.use('/api/study-parts', require('./routes/studyPartRoutes')); // 📘 Item 19 A0: study parts (Hadith, Tajweed...) of students and groups
app.use('/api/recitations', require('./routes/recitationRoutes')); // 🎙️ Item 19 A: the Qur'an recitation counter
app.use('/api/lessons', require('./routes/lessonRoutes')); // 📚 Item 19 B: the lesson library (slides + teacher guide)
app.use('/api/reviews', require('./routes/reviewRoutes')); // 🔎 Item 47 step 1: the lesson reviewers (paid timer)
require('./controllers/reviewController').startCloser(); // 🔎 ends a review session whose page was closed
app.use('/api/fresh-start', require('./routes/freshStartRoutes')); // 🌱 Item 47 step 2: the hidden part (test student, children's names)
app.use('/api/files', require('./routes/fileRoutes')); // 📎 Item 47 step 3: files in Google Drive (admin and test student only for now)
app.use('/api/classroom', require('./routes/classroomRoutes')); // 📢❓ LWA Classroom: announcements, questions about homework
app.use('/api/homework', require('./routes/homeworkRoutes')); // 🏠 Item 47 step 4: homework + "My materials" (test student only for now)
app.use('/api/library', require('./routes/libraryRoutes')); // 📚 Item 47 step 7: the library + the teacher's extras (test student only for now)
app.use('/api/letters', require('./routes/letterRoutes')); // 🔤 Item 47 step 8: the pronunciation tracker (test student only for now)
app.use('/api/class-history', require('./routes/classHistoryRoutes')); // 🕰 Item 47 step 9: class history (test student only for now)
app.use('/api/passwords', require('./routes/passwordRoutes')); // 🔐 Item 47 step 12a: own passwords (after the launch)
app.use('/api/recordings', require('./routes/recordingRoutes')); // 🎥 Item 47 step 12e: recordings of group classes (after the launch)
app.use('/api/file-cleanup', require('./routes/fileCleanupRoutes')); // 🧹 Item 47 step 11: homework photos older than 90 days (admin only)
app.use('/api/certificates', require('./routes/certificateRoutes')); // 🏅 Row 48: certificates of appreciation
app.use('/api/owner', require('./routes/ownerRoutes')); // 💼 Item 10: Owner Dashboard (owner account + WhatsApp code only)

// 🚀 FIXED: Added '0.0.0.0' to explicitly open the port for Render!
app.listen(port, '0.0.0.0', () => console.log(`Server started on port ${port}`));