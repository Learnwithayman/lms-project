import React from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import AdminDashboard from './pages/AdminDashboard';
import CreateUser from './pages/CreateUser';
import ScheduleClass from './pages/ScheduleClass';
import UserList from './pages/UserList';
import AdminQuizLeads from './pages/AdminQuizLeads'; // 🎯 Item 37: took the place of AdminSchedule ("Manage Classes")
import ProgressHistory from './pages/ProgressHistory'; // ✨ Updated to match the component we built
import AdminPayroll from './pages/AdminPayroll'; 
import AdminGroups from './pages/AdminGroups'; // 👥 Step 13: group courses
import AdminEnrollments from './pages/AdminEnrollments'; // 📝 the website form submissions
import ChooseTimes from './pages/ChooseTimes'; // 📅 Item 21: "choose your weekly times" (the family's sign-in link)
import TeacherHours from './pages/TeacherHours'; // 🗓️ Item 16: teacher hours week view
import BookTrial from './pages/BookTrial'; // 🎁 Item 23: the parent's page of a free-trial link
import FreeTimes from './pages/FreeTimes'; // 🔗 Row 51: a teacher's free spots (view only link)
import LoginLink from './pages/LoginLink'; // 🔗 Row 60: one-click login link (forgot password)
import Recite from './pages/Recite'; // 🎙️ Item 19 A: the Qur'an recitation counter
import Lessons from './pages/Lessons'; // 📚 Item 19 B: the lesson library (slides + teacher guide)
import MyLesson from './pages/MyLesson'; // 📤 Item 19 C: the student's lesson page
import ReviewLessons from './pages/ReviewLessons'; // 🔎 Item 47 step 1: the lesson reviewers' page
import FreshStart from './pages/FreshStart'; // 🌱 Item 47 step 2: test student, children's names, the launch
import FileTest from './pages/FileTest'; // 📎 Item 47 step 3: try a photo / PDF (admin and test student)
import Classrooms from './pages/Classrooms'; // 🏫 LWA Classroom
import Watch from './pages/Watch'; // 🎬 Item 47: the launch video (link in the message, no login)
import MyMaterials from './pages/MyMaterials'; // 🏠 Item 47 step 4: the student's homework and subjects
import Library from './pages/Library'; // 📚 Item 47 step 7: the materials teachers pick from (admin)
import ClassHistory from './pages/ClassHistory'; // 🕰 Item 47 step 9
import FileCleanup from './pages/FileCleanup'; // 🧹 Item 47 step 11 (admin)
import AdminNewsletter from './pages/AdminNewsletter'; // 📧 Item 38: every real email we have, for the newsletter
import AdminCertificates from './pages/AdminCertificates'; // 🏅 Row 48: certificates of appreciation (post to Facebook + Instagram)
import AdminReturning from './pages/AdminReturning'; // 🔙 Item 39: paused / away students and their return dates
const OwnerApp = React.lazy(() => import('./owner/OwnerApp')); // 💼 Item 10: Owner Dashboard, downloaded only when /owner is opened

function App() {
  return (
    <Router>
      <Routes>
        <Route path="/" element={<Login />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/admin" element={<AdminDashboard />} />
        <Route path="/create-user" element={<CreateUser />} />
        <Route path="/schedule-class" element={<ScheduleClass />} />
        <Route path="/users" element={<UserList />} />
        {/* 🎯 Item 37 (17 Dec): /all-classes ("Manage Classes") was retired at Ayman's request — a
            testing leftover with no use now. AdminSchedule.js is still in pages/ if it is ever wanted. */}
        <Route path="/quiz-leads" element={<AdminQuizLeads />} /> {/* 🎯 Item 37: who took a quiz on the website */}
        <Route path="/admin-payroll" element={<AdminPayroll />} /> 
        <Route path="/admin-groups" element={<AdminGroups />} /> {/* 👥 Step 13 */}
        <Route path="/enrollments" element={<AdminEnrollments />} /> {/* 📝 website form submissions */}
        <Route path="/newsletter" element={<AdminNewsletter />} /> {/* 📧 Item 38 */}
        <Route path="/certificates" element={<AdminCertificates />} /> {/* 🏅 Row 48 */}
        <Route path="/returning" element={<AdminReturning />} /> {/* 🔙 Item 39 */}
        <Route path="/progress" element={<ProgressHistory />} /> {/* ✨ New Parent Hub Route */}
        <Route path="/choose-times" element={<ChooseTimes />} /> {/* 📅 Item 21 */}
        <Route path="/teacher-hours" element={<TeacherHours />} /> {/* 🗓️ Item 16 */}
        <Route path="/book-trial" element={<BookTrial />} /> {/* 🎁 Item 23 */}
        <Route path="/free-times" element={<FreeTimes />} /> {/* 🔗 Row 51 */}
        <Route path="/login-link" element={<LoginLink />} /> {/* 🔗 Row 60 */}
        <Route path="/recite" element={<Recite />} /> {/* 🎙️ Item 19 A */}
        <Route path="/lessons" element={<Lessons />} /> {/* 📚 Item 19 B */}
        <Route path="/lessons/:lessonId" element={<Lessons />} /> {/* 📚 Item 19 B */}
        <Route path="/my-lessons/:id" element={<MyLesson />} /> {/* 📤 Item 19 C */}
        <Route path="/review" element={<ReviewLessons />} /> {/* 🔎 Item 47 step 1 */}
        <Route path="/fresh-start" element={<FreshStart />} /> {/* 🌱 Item 47 step 2 */}
        <Route path="/file-test" element={<FileTest />} /> {/* 📎 Item 47 step 3 */}
        <Route path="/my-materials" element={<MyMaterials />} /> {/* 🏠 Item 47 step 4 */}
        <Route path="/classrooms" element={<Classrooms />} /> {/* 🏫 LWA Classroom: the teacher's students */}
        <Route path="/classroom" element={<MyMaterials />} /> {/* 🏫 LWA Classroom: the same page (?class= = the teacher) */}
        <Route path="/watch/:who" element={<Watch />} /> {/* 🎬 Item 47: /watch/students, /watch/teachers */}
        <Route path="/library" element={<Library />} /> {/* 📚 Item 47 step 7 */}
        <Route path="/class-history" element={<ClassHistory />} /> {/* 🕰 Item 47 step 9 */}
        <Route path="/file-cleanup" element={<FileCleanup />} /> {/* 🧹 Item 47 step 11 */}
        <Route path="/owner" element={<React.Suspense fallback={<div style={{ minHeight: '100vh', background: '#07090B' }} />}><OwnerApp /></React.Suspense>} /> {/* 💼 Item 10: Owner Dashboard */}
      </Routes>
    </Router>
  );
}

export default App;