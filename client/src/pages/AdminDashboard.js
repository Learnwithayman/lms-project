import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import '../App.css';
import AdminManageWindow from '../components/AdminManageWindow'; // 🛠️ Step 11: one window to postpone / cancel / add credits / book 

const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';

function AdminDashboard() {
  const navigate = useNavigate();
  const [user, setUser] = useState({});
  const [liveClasses, setLiveClasses] = useState([]);
  const [loading, setLoading] = useState(true);
  
  // Message Log States
  const [messageLogs, setMessageLogs] = useState([]);
  const [loadingLogs, setLoadingLogs] = useState(true);

  // Pending Makeups States
  const [pendingMakeups, setPendingMakeups] = useState([]);
  const [loadingMakeups, setLoadingMakeups] = useState(true);

  // Pending Reports States (Approval Gate)
  const [pendingReports, setPendingReports] = useState([]);
  const [loadingReports, setLoadingReports] = useState(true);
  
  // Rejection Modal State
  const [isRejectModalOpen, setIsRejectModalOpen] = useState(false);
  const [selectedReport, setSelectedReport] = useState(null);
  const [adminNotes, setAdminNotes] = useState('');
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);

  // Edit & Approve Modal State
  const [isEditApproveModalOpen, setIsEditApproveModalOpen] = useState(false);
  const [editedNote, setEditedNote] = useState('');
  const [editedScores, setEditedScores] = useState({}); // ✏️ Row 63: { quran, arabic, islamicStudies } on a report

  // Legacy PDF Vault States
  const [studentsList, setStudentsList] = useState([]);
  const [legacyForm, setLegacyForm] = useState({ studentId: '', monthYear: '', pdfLink: '' });
  const [isSubmittingLegacy, setIsSubmittingLegacy] = useState(false);

  // State to handle the View Notes Modal
  const [viewNotesModal, setViewNotesModal] = useState({ isOpen: false, text: '', student: '' });

  // Honor List Generator States
  const [selectedHonorMonth, setSelectedHonorMonth] = useState('');
  const [honorList, setHonorList] = useState([]);
  const [loadingHonorList, setLoadingHonorList] = useState(false);

  // ✨ NEW: School-Wide Tracker States
  const [trackMonth, setTrackMonth] = useState('');
  const [trackData, setTrackData] = useState({ summary: null, trackingData: [] });
  const [loadingTrack, setLoadingTrack] = useState(false);
  const [trackTeacher, setTrackTeacher] = useState(''); // 📋 Step 5: filter the tracker by teacher

  // 📋 Step 5: Preview plan / report reminders (sends nothing)
  const [previewDate, setPreviewDate] = useState(new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' }));
  const [previewData, setPreviewData] = useState(null);
  const [loadingPreview, setLoadingPreview] = useState(false);

  // 🛠️ Step 11: the class opened in the Manage window (postpone / cancel / credits / book)
  const [manageTarget, setManageTarget] = useState(null); // { cls } or { studentId }
  const [managePickerOpen, setManagePickerOpen] = useState(false); // 🛠️ Step 11b: "Manage a student" search
  const [manageSearch, setManageSearch] = useState('');

  // 🔄 Step 8: Switch to new IDs (preview → choices → apply) + old-ID warning
  const [idPlan, setIdPlan] = useState(null);
  const [idChoices, setIdChoices] = useState({});
  const [idPeople, setIdPeople] = useState({});
  const [loadingIds, setLoadingIds] = useState(false);
  const [idCheck, setIdCheck] = useState(null);

  // ✨ NEW: WhatsApp Bot Test State
  const [isTestingBot, setIsTestingBot] = useState(false);

  // 📣 Step 9: Send updates (bottom of the page)
  const [bcRecipients, setBcRecipients] = useState(null);
  const [bcMessage, setBcMessage] = useState('');
  const [bcSelected, setBcSelected] = useState({});
  const [bcTeacherFilter, setBcTeacherFilter] = useState('');
  const [bcBusy, setBcBusy] = useState(false);
  const [bcPaused, setBcPaused] = useState(false); // 28 Dec: this message also to paused / away students (the tick goes off after sending)

  // 💳 Step 17: PayPal cycles (preview → apply, daily switch)
  const [ppStatus, setPpStatus] = useState(null);
  const [ppPreview, setPpPreview] = useState(null);
  const [ppBusy, setPpBusy] = useState(false);

  // Helper to generate recent months for the dropdown
  const getRecentMonths = () => {
    const months = [];
    const date = new Date();
    date.setMonth(date.getMonth() + 1); 
    for (let i = 0; i < 12; i++) {
      months.push(date.toLocaleString('default', { month: 'long', year: 'numeric' }));
      date.setMonth(date.getMonth() - 1);
    }
    return months;
  };
  const recentMonths = getRecentMonths();

  useEffect(() => {
    const token = localStorage.getItem('token');
    const userData = localStorage.getItem('user');

    if (!token || !userData) {
      navigate('/');
      return;
    }

    const parsedUser = JSON.parse(userData);
    setUser(parsedUser);
    
    // Set defaults
    const currentMonth = new Date().toLocaleString('default', { month: 'long', year: 'numeric' });
    setSelectedHonorMonth(currentMonth);
    setTrackMonth(currentMonth);

    if (parsedUser.role !== 'admin') {
      alert('Access Denied');
      navigate('/dashboard');
    } else {
      fetchLiveClasses(token);
      fetchMessageLogs(token);
      fetchPendingMakeups(token); 
      fetchPendingReports(token);
      fetchStudents(token);
      fetchIdCheck(token);
      fetchBroadcastRecipients(token);
      fetchPaypalStatus(token);
    }
  }, [navigate]);

  const fetchStudents = async (token) => {
    try {
      const response = await fetch(`${API_URL}/api/users`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (response.ok) {
        const data = await response.json();
        setStudentsList(data.filter(u => u.role === 'student'));
      }
    } catch (error) {
      console.error('Error fetching students:', error);
    }
  };

  // ✨ NEW: Fetch Tracking Data
  const fetchTrackingData = async () => {
    if (!trackMonth) return;
    setLoadingTrack(true);
    try {
      const token = localStorage.getItem('token');
      const res = await axios.get(`${API_URL}/api/admin/report-tracking/${trackMonth}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setTrackData(res.data);
    } catch (error) {
      console.error('Error fetching tracker:', error);
      alert('Failed to load tracking data.');
    } finally {
      setLoadingTrack(false);
    }
  };

  // 📋 Step 5: Preview who would get a plan / report reminder on a day (nothing is sent)
  const fetchReminderPreview = async () => {
    setLoadingPreview(true);
    try {
      const token = localStorage.getItem('token');
      const res = await axios.get(`${API_URL}/api/admin/reminder-preview?date=${previewDate}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setPreviewData(res.data);
    } catch (error) {
      console.error('Error loading reminder preview:', error);
      alert('Failed to load the reminder preview.');
    } finally {
      setLoadingPreview(false);
    }
  };

  // 💳 Step 17: PayPal cycles
  const ppAuth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });

  const fetchPaypalStatus = async (token) => {
    try {
      const res = await axios.get(`${API_URL}/api/admin/paypal-sync/status`, { headers: { Authorization: `Bearer ${token}` } });
      setPpStatus(res.data);
    } catch (error) {
      console.error('Could not load PayPal sync status:', error);
    }
  };

  const previewPaypal = async () => {
    setPpBusy(true);
    try {
      const res = await axios.get(`${API_URL}/api/admin/paypal-sync/preview`, ppAuth());
      setPpPreview(res.data);
    } catch (error) {
      alert(`❌ ${error.response?.data?.message || 'Could not read PayPal.'}`);
    } finally {
      setPpBusy(false);
    }
  };

  const applyPaypal = async () => {
    if (!ppPreview) return;
    if (!window.confirm(`Save PayPal's current cycle on ${ppPreview.counts.willUpdate} students?\n\nOld values are kept as a backup. PayPal itself is not changed.`)) return;
    setPpBusy(true);
    try {
      const res = await axios.post(`${API_URL}/api/admin/paypal-sync/apply`, {}, ppAuth());
      alert(`✅ ${res.data.message}`);
      setPpPreview(null);
      fetchPaypalStatus(localStorage.getItem('token'));
    } catch (error) {
      alert(`❌ ${error.response?.data?.message || 'Could not save.'}`);
    } finally {
      setPpBusy(false);
    }
  };

  const toggleDailyPaypal = async () => {
    const on = !ppStatus?.dailyOn;
    if (on && !window.confirm('Turn on the daily PayPal sync?\n\nEvery day at 9:00 AM Cairo the app reads PayPal and saves each student\'s current cycle (with a backup).')) return;
    try {
      const res = await axios.put(`${API_URL}/api/admin/paypal-sync/daily`, { on }, ppAuth());
      setPpStatus(res.data);
    } catch (error) {
      alert(`❌ ${error.response?.data?.message || 'Could not change the daily sync.'}`);
    }
  };

  // 📣 Step 9: students shown in the list (teacher filter); paused / away are listed but never sent
  const visibleStudents = () => (bcRecipients?.students || []).filter(s => !bcTeacherFilter || s.assignedTeacherIds.includes(bcTeacherFilter));

  // 📣 Step 9: who can receive updates
  const fetchBroadcastRecipients = async (token) => {
    try {
      const res = await axios.get(`${API_URL}/api/admin/broadcast/recipients`, { headers: { Authorization: `Bearer ${token}` } });
      setBcRecipients(res.data);
    } catch (error) {
      console.error('Could not load recipients:', error);
    }
  };

  const bcAuth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });

  const toggleTeacherActive = async (teacher) => {
    try {
      await axios.put(`${API_URL}/api/admin/broadcast/teacher/${teacher.id}`, { active: !teacher.active }, bcAuth());
      fetchBroadcastRecipients(localStorage.getItem('token'));
    } catch (error) {
      alert(`❌ ${error.response?.data?.message || 'Could not update this teacher.'}`);
    }
  };

  const sendToTeachers = async () => {
    if (!bcMessage.trim()) return alert('Please write the message first.');
    const activeCount = (bcRecipients?.teachers || []).filter(t => t.active).length;
    if (!window.confirm(`Send this update to ${activeCount} active teacher(s)?\n\nOne message every 20 seconds.`)) return;
    setBcBusy(true);
    try {
      const res = await axios.post(`${API_URL}/api/admin/broadcast/teachers`, { message: bcMessage }, bcAuth());
      alert(`✅ ${res.data.message}`);
    } catch (error) {
      alert(`❌ ${error.response?.data?.message || 'Could not send.'}`);
    } finally {
      setBcBusy(false);
    }
  };

  const sendToStudents = async () => {
    if (!bcMessage.trim()) return alert('Please write the message first.');
    const ids = Object.keys(bcSelected).filter(id => bcSelected[id]);
    if (!ids.length) return alert('Choose at least one student.');
    if (!window.confirm(`Send this update to ${ids.length} student(s)?${bcPaused ? ' Paused and away students get it too.' : ''}\n\nLogin details are added automatically. One message every 20 seconds.`)) return;
    setBcBusy(true);
    try {
      const res = await axios.post(`${API_URL}/api/admin/broadcast/students`, { message: bcMessage, studentIds: ids, includePaused: bcPaused }, bcAuth());
      setBcPaused(false);
      alert(`✅ ${res.data.message}`);
    } catch (error) {
      alert(`❌ ${error.response?.data?.message || 'Could not send.'}`);
    } finally {
      setBcBusy(false);
    }
  };

  // 🔄 Step 8: is anything still using old IDs? (warning at the top)
  const fetchIdCheck = async (token) => {
    try {
      const res = await axios.get(`${API_URL}/api/admin/group-ids/check`, { headers: { Authorization: `Bearer ${token}` } });
      setIdCheck(res.data);
    } catch (error) {
      console.error('Group ID check failed:', error);
    }
  };

  // 🔄 Step 8: preview (nothing is changed)
  const fetchIdPlan = async () => {
    setLoadingIds(true);
    try {
      const res = await axios.get(`${API_URL}/api/admin/group-ids/preview`, { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
      setIdPlan(res.data);
      setIdChoices({});
      setIdPeople({});
    } catch (error) {
      alert(`❌ ${error.response?.data?.message || 'Could not build the preview.'}`);
    } finally {
      setLoadingIds(false);
    }
  };

  // 🔄 Step 8: apply (backup → Google Calendar → LMS)
  const applyIdPlan = async () => {
    if (!idPlan) return;
    const unclearLeft = idPlan.classes.filter(c => c.status === 'unclear' && Object.entries(c.sides).some(([role, side]) => side.unclear && !idChoices[c.id]?.[role])).length;
    const msg = `Switch to new IDs now?\n\n• ${idPlan.counts.ready} classes are ready${unclearLeft ? `\n• ${unclearLeft} unclear classes have no choice and will be SKIPPED` : ''}\n• ${idPlan.lmsUpdates.length} saved groups in the LMS become links\n• ${idPlan.people.length} people without classes: pasted links are saved, empty ones are cleared\n\nA backup of every class description is kept.`;
    if (!window.confirm(msg)) return;
    setLoadingIds(true);
    try {
      const res = await axios.post(`${API_URL}/api/admin/group-ids/apply`, { choices: idChoices, people: idPeople }, { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
      const r = res.data;
      alert(`✅ Done!\n\nClasses changed: ${r.classesChanged}\nClasses skipped: ${r.classesSkipped.length}${r.classErrors.length ? `\nErrors: ${r.classErrors.length}` : ''}\nLMS groups updated: ${r.lmsChanged}\nPeople saved / cleared: ${r.peopleSaved} / ${r.peopleCleared}`);
      fetchIdCheck(localStorage.getItem('token'));
      fetchIdPlan();
    } catch (error) {
      alert(`❌ ${error.response?.data?.message || 'Could not apply the switch.'}`);
    } finally {
      setLoadingIds(false);
    }
  };

  const handleLegacySubmit = async (e) => {
    e.preventDefault();
    setIsSubmittingLegacy(true);
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`${API_URL}/api/admin/legacy-report`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}` 
        },
        body: JSON.stringify(legacyForm)
      });
      
      if (response.ok) {
        alert('✅ Legacy PDF linked successfully! The parent can now view it in their Progress Hub.');
        setLegacyForm({ studentId: '', monthYear: '', pdfLink: '' });
      } else {
        alert('❌ Failed to link legacy PDF. Ensure the backend route is active.');
      }
    } catch (error) {
      console.error(error);
    } finally {
      setIsSubmittingLegacy(false);
    }
  };

  const fetchPendingReports = async (token) => {
    try {
      const response = await fetch(`${API_URL}/api/admin/pending-reports`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (response.ok) {
        const data = await response.json();
        setPendingReports(data);
      }
    } catch (error) {
      console.error("Error fetching pending reports:", error);
    } finally {
      setLoadingReports(false);
    }
  };

  const handleApproveReport = async (studentId, monthYear, customNote = null, opts = {}) => {
    // ✏️ Row 63: opts.scores = the marks the admin typed (report only)
    const confirmText = opts.mode === 'wait'
      ? `Approve now, and send the student message after ${(opts.waitingFor || []).join(', ')} saves their part and you approve it?`
      : 'Approve this report exactly as the teacher wrote it?';
    if (!customNote && !window.confirm(confirmText)) return;
    
    setIsSubmittingReport(true);
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`${API_URL}/api/admin/approve-report`, {
        method: 'PUT',
        headers: { 
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}` 
        },
        body: JSON.stringify({ studentId, monthYear, editedNote: customNote, mode: opts.mode, waitingFor: opts.waitingFor, scores: opts.scores }) 
      });
      if (response.ok) {
        const result = await response.json().catch(() => ({}));
        alert(result.waiting || result.alreadySent ? `✅ ${result.message}` : '✅ Report Approved! It is now live on the Student Portal.');
        setIsEditApproveModalOpen(false);
        fetchPendingReports(token);
        // Refresh tracker if open
        if (trackData.summary) fetchTrackingData();
      } else {
        const why = await response.json().catch(() => ({})); // ✏️ Row 63: e.g. a mark above the maximum
        alert(`❌ Failed to approve report.${why.message ? `\n\n${why.message}` : ''}`);
      }
    } catch (error) {
      console.error('Error approving report:', error);
    } finally {
      setIsSubmittingReport(false);
    }
  };

  const handleRejectSubmit = async (e) => {
    e.preventDefault();
    setIsSubmittingReport(true);
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`${API_URL}/api/admin/reject-report`, {
        method: 'PUT',
        headers: { 
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}` 
        },
        body: JSON.stringify({
          studentId: selectedReport.studentId,
          monthYear: selectedReport.monthYear,
          adminNotes: adminNotes
        })
      });
      if (response.ok) {
        alert('🛑 Report Rejected. Sent back to the teacher with your notes.');
        setIsRejectModalOpen(false);
        setAdminNotes('');
        fetchPendingReports(token);
        if (trackData.summary) fetchTrackingData();
      } else {
        alert('❌ Failed to reject report.');
      }
    } catch (error) {
      console.error('Error rejecting report:', error);
    } finally {
      setIsSubmittingReport(false);
    }
  };

  const fetchPendingMakeups = async (token) => {
    try {
      const response = await fetch(`${API_URL}/api/schedule/admin/makeups`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (response.ok) {
        const data = await response.json();
        setPendingMakeups(data);
      }
    } catch (error) {
      console.error('Error fetching makeups:', error);
    } finally {
      setLoadingMakeups(false);
    }
  };

  const handleResolveMakeup = async (id) => {
    if (!window.confirm('Are you sure you want to mark this request as scheduled? This will clear it from your inbox.')) return;
    
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`${API_URL}/api/schedule/admin/makeups/${id}/resolve`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}` }
      });
      
      if (response.ok) {
        alert('✅ Request marked as scheduled!');
        fetchPendingMakeups(token); 
      } else {
        alert('❌ Failed to resolve request.');
      }
    } catch (error) {
      console.error(error);
    }
  };

  const fetchLiveClasses = async (token) => {
    try {
      const response = await fetch(`${API_URL}/api/schedule/admin-live-monitor`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (response.ok) {
        const data = await response.json();
        setLiveClasses(data);
      }
    } catch (error) {
      console.error('Error fetching live classes:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchMessageLogs = async (token) => {
    try {
      const response = await fetch(`${API_URL}/api/schedule/message-logs`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (response.ok) {
        const data = await response.json();
        setMessageLogs(data);
      }
    } catch (error) {
      console.error('Error fetching message logs:', error);
    } finally {
      setLoadingLogs(false);
    }
  };

  const fetchHonorList = async () => {
    if (!selectedHonorMonth) return alert('Please select a month and year');
    setLoadingHonorList(true);
    try {
      const token = localStorage.getItem('token');
      const config = { headers: { Authorization: `Bearer ${token}` } };
      const res = await axios.get(`${API_URL}/api/admin/honor-list/${selectedHonorMonth}`, config);
      
      setHonorList(res.data.students || []);
      if (res.data.students.length === 0) {
        alert(`ℹ️ No 10/10 students found for ${selectedHonorMonth}.`);
      }
    } catch (error) {
      console.error('Failed to fetch honor list:', error);
      alert('❌ Failed to fetch Honor List');
    } finally {
      setLoadingHonorList(false);
    }
  };

  const copyHonorNames = () => {
    const namesText = honorList.map(s => s.studentName).join('\n');
    navigator.clipboard.writeText(namesText);
    alert('📋 Honor List names copied to clipboard!');
  };

  const handleResendReminder = async (classData) => {
    if (!window.confirm(`Resend reminder for ${classData.title}?`)) return;
    
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`${API_URL}/api/schedule/resend-reminder`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}` 
        },
        body: JSON.stringify({ classData })
      });
      
      if (response.ok) {
        alert('✅ Reminder resent successfully!');
        fetchMessageLogs(token); 
      } else alert('❌ Failed to resend reminder.');
    } catch (error) {
      console.error(error);
    }
  };

  // 🛠️ Step 11: the Manage window (postpone / cancel / credits / book) lives in components/AdminManageWindow.js

  const handleResendNotes = async (classData) => {
    if (!window.confirm(`Resend completed notes for ${classData.title || classData.subject}?`)) return;

    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`${API_URL}/api/schedule/resend-notes`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}` 
        },
        body: JSON.stringify({ classId: classData._id || classData.id })
      });
      
      if (response.ok) {
        alert('✅ Notes resent successfully!');
        fetchMessageLogs(token); 
      } else alert('❌ Failed to resend notes.');
    } catch (error) {
      console.error(error);
    }
  };

  const handleForceEnd = async (classId, title) => {
    if (!window.confirm(`Are you sure you want to FORCE END "${title}"? This will mark it as completed and stop all 50-minute reminders.`)) return;

    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`${API_URL}/api/schedule/admin-force-end`, {
        method: 'PUT',
        headers: { 
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}` 
        },
        body: JSON.stringify({ classId })
      });
      
      if (response.ok) {
        alert('🛑 Class forcefully ended!');
        fetchLiveClasses(token); 
      } else {
        alert('❌ Failed to force end class.');
      }
    } catch (error) {
      console.error(error);
      alert('❌ Server error while force ending class.');
    }
  };

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text);
    alert('📋 Text copied to clipboard!');
  };

  // ✨ NEW: Send a test message to the Admin Alerts group
  const handleTestBot = async () => {
    if (!window.confirm('Send a test message to the Admin Alerts WhatsApp group?')) return;
    setIsTestingBot(true);
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`${API_URL}/api/users/test-group`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}` 
        }
      });
      const data = await response.json().catch(() => ({}));

      if (response.ok) {
        alert('✅ Test sent! Check the Admin Alerts group on WhatsApp.');
      } else {
        alert(`❌ ${data.message || 'Test failed. Check MacroDroid and the Message Logs.'}`);
      }
      fetchMessageLogs(token);
    } catch (error) {
      console.error(error);
      alert('❌ Server error while sending the test message.');
    } finally {
      setIsTestingBot(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    navigate('/');
  };

  return (
    <div className="dashboard-container">
      <style>
        {`
          @keyframes pulseRed {
            0% { opacity: 1; transform: scale(1); }
            50% { opacity: 0.5; transform: scale(1.05); }
            100% { opacity: 1; transform: scale(1); }
          }
          @keyframes pulseGreen {
            0% { transform: scale(1); opacity: 1; }
            50% { transform: scale(1.2); opacity: 0.8; }
            100% { transform: scale(1); opacity: 1; }
          }
          .live-badge {
            color: #e74c3c;
            font-weight: bold;
            animation: pulseRed 1.5s infinite;
          }
          .joined-pulse {
            display: inline-block;
            animation: pulseGreen 1.5s infinite;
          }
        `}
      </style>

      {/* 🔄 STEP 8: OLD-ID WARNING */}
      {idCheck && (idCheck.classes > 0 || idCheck.people > 0) && (
        <div style={{ backgroundColor: '#fff3cd', border: '2px solid #f39c12', color: '#856404', padding: '12px 18px', borderRadius: '10px', marginBottom: '15px', fontWeight: 'bold' }}>
          ⚠️ {idCheck.classes} upcoming class{idCheck.classes === 1 ? '' : 'es'} and {idCheck.people} saved group{idCheck.people === 1 ? '' : 's'} still use old IDs. Open "🔄 Switch to new IDs" below to fix them.
          {idCheck.classTitles?.length > 0 && <div style={{ fontWeight: 'normal', fontSize: '12px', marginTop: '4px' }}>{idCheck.classTitles.join(' · ')}</div>}
        </div>
      )}

      <div className="dashboard-header">
        <h1>🛡️ Admin Control Panel</h1>
        <button onClick={handleLogout} className="logout-btn">Logout</button>
      </div>

      <h2>👋 Welcome, {user.name}</h2>
      <p>Manage users, schedule classes, and organize the school.</p>
      
      <div style={{ marginTop: '20px', display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
        <button onClick={() => navigate('/users')} className="action-btn btn-grey" style={{width: 'auto', padding: '10px 20px'}}>
          👥 Manage Users
        </button>
        {/* 🎯 Item 37 (17 Dec): took the place of "🗓️ Manage Classes". Ayman: that page was built
            while we were testing and gives nothing now, because Google Calendar is the real schedule
            and "🛠️ Manage a student" makes the changes. The page file is still in the project. */}
        <button onClick={() => navigate('/quiz-leads')} className="action-btn btn-grey" style={{width: 'auto', padding: '10px 20px', backgroundColor: '#fdcb6e', color: '#333', fontWeight: 'bold', border: 'none'}}>
          🎯 Quiz leads
        </button>
        <button onClick={() => navigate('/admin-payroll')} className="action-btn btn-grey" style={{width: 'auto', padding: '10px 20px', backgroundColor: '#ffc107', color: '#333', fontWeight: 'bold', border: 'none'}}>
          💰 Manage Payroll
        </button>
        {/* 👥 STEP 13: group courses */}
        <button onClick={() => navigate('/admin-groups')} className="action-btn btn-grey" style={{width: 'auto', padding: '10px 20px', backgroundColor: '#00b894', color: 'white', fontWeight: 'bold', border: 'none'}}>
          👥 Group Courses
        </button>
        {/* 📝 3 Dec: every free-trial form submission from the website, with everything the family typed */}
        <button onClick={() => navigate('/enrollments')} className="action-btn btn-grey" style={{width: 'auto', padding: '10px 20px', backgroundColor: '#e17055', color: 'white', fontWeight: 'bold', border: 'none'}}>
          📝 Enrollments
        </button>
        {/* 📧 Item 38 (17 Dec): every real email we have (students, free-trial form, quizzes, PayPal), for the newsletter */}
        <button onClick={() => navigate('/newsletter')} className="action-btn btn-grey" style={{width: 'auto', padding: '10px 20px', backgroundColor: '#e84393', color: 'white', fontWeight: 'bold', border: 'none'}}>
          📧 Newsletter emails
        </button>
        {/* 🏅 Row 48 (24 Dec): certificates teachers issued → post to Facebook + Instagram */}
        <button onClick={() => navigate('/certificates')} className="action-btn btn-grey" style={{width: 'auto', padding: '10px 20px', backgroundColor: '#b0843a', color: 'white', fontWeight: 'bold', border: 'none'}}>
          🏅 Certificates
        </button>
        {/* 🔙 Item 39 (18 Dec): paused / away students with their return dates (a heads-up goes to the admin group 3 days before) */}
        <button onClick={() => navigate('/returning')} className="action-btn btn-grey" style={{width: 'auto', padding: '10px 20px', backgroundColor: '#8e44ad', color: 'white', fontWeight: 'bold', border: 'none'}}>
          🔙 Returning students
        </button>
        {/* 🗓️ Item 16 (10 Dec): every teacher's hours and classes, one week at a time (read only) */}
        <button onClick={() => navigate('/teacher-hours')} className="action-btn btn-grey" style={{width: 'auto', padding: '10px 20px', backgroundColor: '#6c5ce7', color: 'white', fontWeight: 'bold', border: 'none'}}>
          🗓️ Teacher hours
        </button>
        {/* 📚 Item 19 B (14 Dec): the lesson library; the admin marks lessons checked */}
        <button onClick={() => navigate('/lessons')} className="action-btn btn-grey" style={{width: 'auto', padding: '10px 20px', backgroundColor: '#1A4D2E', color: 'white', fontWeight: 'bold', border: 'none'}}>
          📚 Lessons
        </button>
        {/* 🔎 Item 47 step 1 (24 Dec): review the lessons + the reviewers' sessions and notes */}
        <button onClick={() => navigate('/review')} className="action-btn btn-grey" style={{width: 'auto', padding: '10px 20px', backgroundColor: '#16a085', color: 'white', fontWeight: 'bold', border: 'none'}}>
          🔎 Review materials
        </button>
        {/* 🏫 28 Dec: every LWA Classroom, only to look */}
        <button onClick={() => navigate('/classrooms')} className="action-btn btn-grey" style={{width: 'auto', padding: '10px 20px', backgroundColor: '#0984e3', color: 'white', fontWeight: 'bold', border: 'none'}}>
          🏫 LWA Classroom
        </button>
        {/* 🌱 Item 47 step 2 (24 Dec): the hidden part of the new materials + homework system */}
        <button onClick={() => navigate('/fresh-start')} className="action-btn btn-grey" style={{width: 'auto', padding: '10px 20px', backgroundColor: '#27ae60', color: 'white', fontWeight: 'bold', border: 'none'}}>
          🌱 Fresh start
        </button>
        {/* 🛠️ STEP 11b: open the Manage window for ANY student (not only those with a class today) */}
        <button onClick={() => { setManageSearch(''); setManagePickerOpen(true); }} className="action-btn btn-grey" style={{width: 'auto', padding: '10px 20px', backgroundColor: '#0984e3', color: 'white', fontWeight: 'bold', border: 'none'}}>
          🛠️ Manage a student
        </button>
        {/* ✨ NEW: WhatsApp Bot Test */}
        <button onClick={handleTestBot} disabled={isTestingBot} className="action-btn btn-grey" style={{width: 'auto', padding: '10px 20px', backgroundColor: isTestingBot ? '#95a5a6' : '#25D366', color: 'white', fontWeight: 'bold', border: 'none', cursor: isTestingBot ? 'not-allowed' : 'pointer'}}>
          {isTestingBot ? '⏳ Sending Test...' : '📲 Test WhatsApp Bot'}
        </button>
      </div>

      {/* ========================================== */}
      {/* 📂 LEGACY PDF VAULT UPLOAD */}
      {/* ========================================== */}
      <div style={{ marginTop: '40px', backgroundColor: '#f8f9fa', padding: '25px', borderRadius: '12px', border: '1px solid #dfe6e9', boxShadow: '0 4px 15px rgba(0,0,0,0.05)' }}>
        <h2 style={{ margin: '0 0 10px 0', color: '#2d3436', display: 'flex', alignItems: 'center', gap: '10px' }}>
          📂 Legacy PDF Vault Linker
        </h2>
        <p style={{ color: '#636e72', margin: '0 0 20px 0', fontSize: '14px' }}>Paste a Google Drive link from an old report to permanently attach it to a student's profile.</p>
        
        <form onSubmit={handleLegacySubmit} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '15px' }}>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={{ fontWeight: 'bold', fontSize: '14px', color: '#2d3436' }}>Select Student:</label>
            <select required value={legacyForm.studentId} onChange={(e) => setLegacyForm({...legacyForm, studentId: e.target.value})} style={{ width: '100%', padding: '10px', marginTop: '5px', borderRadius: '6px', border: '1px solid #dfe6e9' }}>
              <option value="">-- Choose a Student --</option>
              {studentsList.map(s => (
                <option key={s._id} value={s._id}>{s.name} ({s.email})</option>
              ))}
            </select>
          </div>
          
          <div>
            <label style={{ fontWeight: 'bold', fontSize: '14px', color: '#2d3436' }}>Month & Year:</label>
            <input required type="text" placeholder="e.g., August 2026" value={legacyForm.monthYear} onChange={(e) => setLegacyForm({...legacyForm, monthYear: e.target.value})} style={{ width: '100%', padding: '10px', marginTop: '5px', borderRadius: '6px', border: '1px solid #dfe6e9', boxSizing: 'border-box' }} />
          </div>

          <div>
            <label style={{ fontWeight: 'bold', fontSize: '14px', color: '#2d3436' }}>Google Drive Link:</label>
            <input required type="url" placeholder="https://drive.google.com/..." value={legacyForm.pdfLink} onChange={(e) => setLegacyForm({...legacyForm, pdfLink: e.target.value})} style={{ width: '100%', padding: '10px', marginTop: '5px', borderRadius: '6px', border: '1px solid #dfe6e9', boxSizing: 'border-box' }} />
          </div>

          <div style={{ gridColumn: '1 / -1', marginTop: '10px' }}>
            <button type="submit" disabled={isSubmittingLegacy} style={{ width: '100%', padding: '12px', backgroundColor: '#6c5ce7', color: 'white', border: 'none', borderRadius: '8px', fontWeight: 'bold', cursor: 'pointer', transition: 'all 0.2s' }}>
              {isSubmittingLegacy ? 'Linking PDF...' : '🔗 Attach PDF to Student Vault'}
            </button>
          </div>
        </form>
      </div>

      {/* ========================================== */}
      {/* 🏆 HONOR LIST GENERATOR CARD */}
      {/* ========================================== */}
      <div style={{ backgroundColor: '#fff', padding: '25px', borderRadius: '15px', boxShadow: '0 10px 25px rgba(0,0,0,0.04)', marginTop: '40px', borderTop: '5px solid #f3b431' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
          <div>
            <h2 style={{ margin: 0, color: '#2d3436', fontSize: '20px' }}>🏆 Honor List Generator</h2>
            <p style={{ margin: '5px 0 0 0', color: '#636e72', fontSize: '13px' }}>Automatically grab all students who achieved 10/10 perfect scores for any month.</p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '15px', alignItems: 'center', marginBottom: '20px' }}>
          <select 
            value={selectedHonorMonth} 
            onChange={(e) => setSelectedHonorMonth(e.target.value)} 
            style={{ padding: '10px 15px', borderRadius: '8px', border: '1px solid #dfe6e9', fontSize: '14px', width: '220px', backgroundColor: 'white', cursor: 'pointer', fontWeight: 'bold', color: '#2d3436' }}
          >
            {recentMonths.map(m => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
          <button 
            onClick={fetchHonorList} 
            disabled={loadingHonorList} 
            style={{ padding: '10px 20px', backgroundColor: '#f3b431', color: '#2d3436', border: 'none', borderRadius: '8px', fontWeight: 'bold', cursor: 'pointer' }}
          >
            {loadingHonorList ? 'Fetching...' : '🔍 Generate List'}
          </button>
        </div>

        {honorList.length > 0 && (
          <div style={{ backgroundColor: '#fdf9ec', padding: '20px', borderRadius: '10px', border: '1px solid #ffeaa7' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px', flexWrap: 'wrap', gap: '10px' }}>
              <h3 style={{ margin: 0, color: '#e67e22', fontSize: '16px' }}>🌟 {honorList.length} Students Qualified for {selectedHonorMonth}</h3>
              <div style={{ display: 'flex', gap: '10px' }}>
                <button 
                  onClick={copyHonorNames} 
                  style={{ backgroundColor: '#e67e22', color: 'white', border: 'none', padding: '8px 15px', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold', fontSize: '12px' }}
                >
                  📋 Copy All Names
                </button>
              </div>
            </div>
            
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '15px' }}>
              {honorList.map((st, i) => (
                <div key={i} style={{ backgroundColor: 'white', padding: '12px 15px', borderRadius: '8px', border: '1px solid #dfe6e9', fontWeight: 'bold', color: '#2d3436', display: 'flex', justifyContent: 'space-between', alignItems: 'center', boxShadow: '0 2px 5px rgba(0,0,0,0.02)' }}>
                  <span>{st.studentName}</span>
                  <span style={{ fontSize: '12px', backgroundColor: '#2ecc71', color: 'white', padding: '4px 10px', borderRadius: '12px', fontWeight: 'bold' }}>10/10</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* ========================================== */}
      {/* 📑 STUDY PLANS APPROVAL GATE */}
      {/* ========================================== */}
      <div style={{ marginTop: '40px', backgroundColor: '#e8f4fd', padding: '20px', borderRadius: '8px', border: '1px solid #b6d4fe', color: '#004085' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '10px' }}>
            📑 Study Plans Approval Gate
            {pendingReports.length > 0 && (
              <span style={{ backgroundColor: '#e74c3c', color: 'white', fontSize: '16px', padding: '4px 10px', borderRadius: '12px' }}>
                {pendingReports.length} Pending
              </span>
            )}
          </h2>
          <button onClick={() => fetchPendingReports(localStorage.getItem('token'))} style={{ padding: '8px 15px', backgroundColor: '#3498db', color: 'white', border: 'none', borderRadius: '5px', cursor: 'pointer', fontWeight: 'bold' }}>
            🔄 Refresh Inbox
          </button>
        </div>

        {loadingReports ? (
          <p>Loading pending reports...</p>
        ) : pendingReports.length === 0 ? (
          <div style={{ padding: '15px', backgroundColor: '#d4edda', color: '#155724', borderRadius: '5px', border: '1px solid #c3e6cb' }}>
            🎉 <strong>All caught up!</strong> There are no study plans or reports waiting for your approval.
          </div>
        ) : (
          <div style={{ display: 'grid', gap: '15px' }}>
            {pendingReports.map((report, idx) => (
              <div key={idx} style={{ backgroundColor: 'white', padding: '20px', borderRadius: '8px', borderLeft: report.isFinalized ? '5px solid #d63031' : '5px solid #0984e3', boxShadow: '0 2px 4px rgba(0,0,0,0.05)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '15px', flexWrap: 'wrap', gap: '10px' }}>
                  <div>
                    <h3 style={{ margin: '0 0 5px 0', color: '#2d3436' }}>👤 {report.studentName}</h3>
                    <p style={{ margin: 0, color: '#636e72', fontWeight: 'bold' }}>{report.monthYear} - {report.isFinalized ? 'Phase 2: Final Graded Report' : 'Phase 1: Draft Monthly Plan'}</p>
                    {report.lastSavedByName && (
                      <p style={{ margin: '5px 0 0 0', color: '#6c5ce7', fontSize: '13px', fontWeight: 'bold' }}>🆕 Last saved by {report.lastSavedByName}</p>
                    )}
                    {report.teacherCount > 1 && (
                      <p style={{ margin: '5px 0 0 0', color: report.waitingFor?.length ? '#d35400' : '#00b894', fontSize: '13px', fontWeight: 'bold' }}>
                        👥 {report.doneCount} of {report.teacherCount} teachers done{report.waitingFor?.length ? `, waiting for ${report.waitingFor.join(', ')}` : ''}
                      </p>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                    
                    <button 
                      onClick={() => { setSelectedReport(report); setIsRejectModalOpen(true); }}
                      style={{ backgroundColor: 'transparent', color: '#d63031', border: '1px solid #d63031', padding: '8px 15px', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold' }}>
                      Reject & Edit
                    </button>

                    <button 
                      onClick={() => { 
                        setSelectedReport(report); 
                        setEditedNote(report.teacherNote || ''); 
                        setEditedScores(Object.fromEntries(['quran', 'arabic', 'islamicStudies'].filter((k) => report[k]?.enrolled).map((k) => [k, report[k]?.score ?? '']))); // ✏️ Row 63
                        setIsEditApproveModalOpen(true); 
                      }}
                      style={{ backgroundColor: '#f39c12', color: 'white', border: 'none', padding: '8px 15px', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold' }}>
                      ✏️ Edit & Approve
                    </button>

                    <button 
                      onClick={() => handleApproveReport(report.studentId, report.monthYear)}
                      style={{ backgroundColor: '#2ecc71', color: 'white', border: 'none', padding: '8px 15px', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold' }}>
                      {report.waitingFor?.length && report.teacherCount > 1 ? '✅ Approve and send anyway' : '✅ Approve As-Is'}
                    </button>

                    {/* 👥 Step 5: two-teacher students — approve now, send after the other teacher's part */}
                    {report.teacherCount > 1 && report.waitingFor?.length > 0 && (
                      <button
                        onClick={() => handleApproveReport(report.studentId, report.monthYear, null, { mode: 'wait', waitingFor: report.waitingFor })}
                        style={{ backgroundColor: '#e67e22', color: 'white', border: 'none', padding: '8px 15px', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold' }}>
                        ⏳ Approve and wait for {report.waitingFor.join(', ')}
                      </button>
                    )}
                  </div>
                </div>

                <div style={{ backgroundColor: '#f8f9fa', padding: '15px', borderRadius: '8px', fontSize: '14px', color: '#333' }}>
                  {report.quran?.enrolled && <p style={{ margin: '5px 0', whiteSpace: 'pre-line' }}><strong>Quran:</strong> {report.quran.plan}{report.quran.comment ? `\n📝 ${report.quran.comment}` : ''} {report.isFinalized && <span style={{color: '#0984e3', fontWeight: 'bold'}}>{`(${report.quran.score}/${report.quran.maxPossible})`}</span>}</p>}
                  {report.arabic?.enrolled && <p style={{ margin: '5px 0', whiteSpace: 'pre-line' }}><strong>Arabic:</strong> {report.arabic.plan}{report.arabic.comment ? `\n📝 ${report.arabic.comment}` : ''} {report.isFinalized && <span style={{color: '#0984e3', fontWeight: 'bold'}}>{`(${report.arabic.score}/${report.arabic.maxPossible})`}</span>}</p>}
                  {report.islamicStudies?.enrolled && <p style={{ margin: '5px 0', whiteSpace: 'pre-line' }}><strong>Islamic Studies:</strong> {report.islamicStudies.plan}{report.islamicStudies.comment ? `\n📝 ${report.islamicStudies.comment}` : ''} {report.isFinalized && <span style={{color: '#0984e3', fontWeight: 'bold'}}>{`(${report.islamicStudies.score}/${report.islamicStudies.maxPossible})`}</span>}</p>}
                  {report.isFinalized && (
                    <div style={{ marginTop: '10px', paddingTop: '10px', borderTop: '1px solid #dfe6e9' }}>
                      <p style={{ margin: '0 0 5px 0', fontSize: '16px' }}><strong>Total Score: <span style={{color: '#0984e3'}}>{report.totalScore}/10</span></strong></p>
                      <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}><strong>Teacher Note:</strong><br/>{report.teacherNote}</p>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ========================================== */}
      {/* 🔄 STEP 8: SWITCH TO NEW IDS (old WhatsApp IDs → invite codes, Google Calendar + LMS) */}
      {/* ========================================== */}
      <div style={{ backgroundColor: '#fff', padding: '25px', borderRadius: '15px', boxShadow: '0 10px 25px rgba(0,0,0,0.04)', marginTop: '40px', borderTop: '5px solid #00b894' }}>
        <h2 style={{ margin: 0, color: '#2d3436', fontSize: '20px' }}>🔄 Switch to new IDs</h2>
        <p style={{ margin: '5px 0 15px 0', color: '#636e72', fontSize: '13px' }}>New ID = the last part of the group invite link. Changes the running weekly classes and upcoming classes in Google Calendar, and the saved groups in the LMS. Preview first: nothing changes until you press Apply. A backup of every class description is kept.</p>
        <button onClick={fetchIdPlan} disabled={loadingIds} style={{ padding: '10px 20px', backgroundColor: '#00b894', color: 'white', border: 'none', borderRadius: '8px', fontWeight: 'bold', cursor: 'pointer' }}>
          {loadingIds ? 'Working... (this can take a minute)' : '🔍 Preview'}
        </button>

        {idPlan && (() => {
          const unclear = idPlan.classes.filter(c => c.status === 'unclear');
          const manual = idPlan.classes.filter(c => c.status === 'manual');
          const ready = idPlan.classes.filter(c => c.status === 'ready');
          const fmt = (d) => d ? new Date(d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) : '';
          const kindLabel = (k) => k === 'series' ? 'weekly series' : k === 'exception' ? 'single changed class' : 'single class';
          const choose = (id, role, code) => setIdChoices(prev => ({ ...prev, [id]: { ...(prev[id] || {}), [role]: code } }));
          return (
            <div style={{ marginTop: '18px' }}>
              <p style={{ fontWeight: 'bold', margin: '0 0 10px 0' }}>✅ {idPlan.counts.ready} ready · ❓ {idPlan.counts.unclear} unclear · ✋ {idPlan.counts.manual} edit by hand · 👥 {idPlan.lmsUpdates.length} LMS groups · 📝 {idPlan.people.length} people without classes</p>

              {unclear.length > 0 && (
                <div style={{ marginBottom: '18px' }}>
                  <h3 style={{ fontSize: '16px', margin: '0 0 8px 0' }}>❓ Unclear classes: please choose (unanswered ones are skipped)</h3>
                  {unclear.map(c => (
                    <div key={c.id} style={{ border: '1px solid #ffe69c', backgroundColor: '#fffdf3', borderRadius: '8px', padding: '10px 12px', marginBottom: '8px', fontSize: '13px' }}>
                      <strong>{c.title}</strong> <span style={{ color: '#636e72' }}>({kindLabel(c.kind)}{c.start ? `, from ${fmt(c.start)}` : ''})</span>
                      {['teacher', 'student'].filter(role => c.sides[role]?.unclear).map(role => (
                        <div key={role} style={{ marginTop: '6px' }}>
                          <div style={{ color: '#d35400' }}>{role === 'teacher' ? '👨‍🏫 Teacher group' : '👤 Student group'}: {c.sides[role].reason}</div>
                          {c.sides[role].options.map(o => (
                            <label key={o.code} style={{ display: 'block', cursor: 'pointer', padding: '2px 0' }}>
                              <input type="radio" name={`${c.id}-${role}`} checked={idChoices[c.id]?.[role] === o.code} onChange={() => choose(c.id, role, o.code)} /> {o.label}{o.matchesTitle ? ' ✓ matches the class name' : ''}
                            </label>
                          ))}
                        </div>
                      ))}
                      {['teacher', 'student'].filter(role => c.sides[role] && !c.sides[role].unclear).map(role => (
                        <div key={role} style={{ color: '#636e72', marginTop: '4px' }}>{role === 'teacher' ? '👨‍🏫' : '👤'} {c.sides[role].label} (clear)</div>
                      ))}
                    </div>
                  ))}
                </div>
              )}

              {manual.length > 0 && (
                <div style={{ marginBottom: '18px', fontSize: '13px' }}>
                  <h3 style={{ fontSize: '16px', margin: '0 0 8px 0' }}>✋ Edit by hand in Google Calendar</h3>
                  {manual.map(c => <div key={c.id}>• <strong>{c.title}</strong>: {c.note}</div>)}
                </div>
              )}

              {ready.length > 0 && (
                <details style={{ marginBottom: '18px', fontSize: '13px' }}>
                  <summary style={{ cursor: 'pointer', fontWeight: 'bold' }}>✅ {ready.length} classes ready (click to see)</summary>
                  <div style={{ maxHeight: '260px', overflowY: 'auto', marginTop: '6px' }}>
                    {ready.map(c => (
                      <div key={c.id} style={{ padding: '4px 0', borderBottom: '1px solid #f1f2f6' }}>
                        <strong>{c.title}</strong> <span style={{ color: '#636e72' }}>({kindLabel(c.kind)})</span>
                        {['teacher', 'student'].filter(role => c.sides[role]).map(role => (
                          <span key={role} style={{ color: '#636e72' }}> · {role === 'teacher' ? '👨‍🏫' : '👤'} {c.sides[role].label}{c.sides[role].addLink ? ' (+ link line)' : ''}</span>
                        ))}
                      </div>
                    ))}
                  </div>
                </details>
              )}

              {idPlan.lmsUpdates.length > 0 && (
                <details style={{ marginBottom: '18px', fontSize: '13px' }}>
                  <summary style={{ cursor: 'pointer', fontWeight: 'bold' }}>👥 {idPlan.lmsUpdates.length} saved groups in the LMS become links (click to see)</summary>
                  <div style={{ maxHeight: '220px', overflowY: 'auto', marginTop: '6px' }}>
                    {idPlan.lmsUpdates.map(u => <div key={u.id}>• {u.name} ({u.role}): <span style={{ color: '#00b894' }}>{u.newLink}</span></div>)}
                  </div>
                </details>
              )}

              {idPlan.people.length > 0 && (
                <div style={{ marginBottom: '18px', fontSize: '13px' }}>
                  <h3 style={{ fontSize: '16px', margin: '0 0 8px 0' }}>📝 People without a link found: paste their group invite link, or leave empty to remove the old ID</h3>
                  {idPlan.people.map(p => (
                    <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '6px' }}>
                      <span style={{ minWidth: '170px' }}><strong>{p.name}</strong> <small style={{ color: '#636e72' }}>({p.role}{p.status ? `, ${p.status}` : ''})</small></span>
                      <input type="text" placeholder="https://chat.whatsapp.com/..." value={idPeople[p.id] || ''} onChange={(e) => setIdPeople(prev => ({ ...prev, [p.id]: e.target.value }))} style={{ flex: 1, minWidth: '220px', padding: '6px', borderRadius: '6px', border: '1px solid #dfe6e9' }} />
                      {p.suggestion && !idPeople[p.id] && (
                        <button type="button" onClick={() => setIdPeople(prev => ({ ...prev, [p.id]: p.suggestion }))} style={{ fontSize: '12px', padding: '5px 8px', cursor: 'pointer', borderRadius: '5px', border: '1px solid #00b894', backgroundColor: '#eafaf1' }}>Use link from their classes</button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <button onClick={applyIdPlan} disabled={loadingIds} style={{ padding: '12px 22px', backgroundColor: '#0984e3', color: 'white', border: 'none', borderRadius: '8px', fontWeight: 'bold', cursor: loadingIds ? 'not-allowed' : 'pointer' }}>
                {loadingIds ? 'Working...' : '✅ Apply the switch'}
              </button>
              {idPlan.switchedAt && <p style={{ fontSize: '12px', color: '#636e72', margin: '8px 0 0 0' }}>Last applied: {new Date(idPlan.switchedAt).toLocaleString()}</p>}
            </div>
          );
        })()}
      </div>

      {/* ========================================== */}
      {/* 📋 STEP 5: PREVIEW PLAN / REPORT REMINDERS (sends nothing) */}
      {/* ========================================== */}
      <div style={{ backgroundColor: '#fff', padding: '25px', borderRadius: '15px', boxShadow: '0 10px 25px rgba(0,0,0,0.04)', marginTop: '40px', borderTop: '5px solid #0984e3' }}>
        <h2 style={{ margin: 0, color: '#2d3436', fontSize: '20px' }}>📋 Plan & Report Reminders</h2>
        <p style={{ margin: '5px 0 15px 0', color: '#636e72', fontSize: '13px' }}>See exactly who would get a reminder on a day (10:00 AM Cairo). Nothing is sent from here.</p>
        <div style={{ display: 'flex', gap: '15px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '15px' }}>
          <input type="date" value={previewDate} onChange={(e) => setPreviewDate(e.target.value)} style={{ padding: '9px 12px', borderRadius: '8px', border: '1px solid #dfe6e9', fontSize: '14px' }} />
          <button onClick={fetchReminderPreview} disabled={loadingPreview} style={{ padding: '10px 20px', backgroundColor: '#0984e3', color: 'white', border: 'none', borderRadius: '8px', fontWeight: 'bold', cursor: 'pointer' }}>
            {loadingPreview ? 'Checking...' : (previewDate === new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' }) ? "👀 Preview today's reminders" : `👀 Preview reminders for ${previewDate}`)}
          </button>
        </div>
        {previewData && (
          <>
            {previewData.warnings?.length > 0 && (
              <div style={{ backgroundColor: '#fff3cd', border: '1px solid #ffe69c', color: '#856404', padding: '12px 15px', borderRadius: '8px', marginBottom: '15px', fontSize: '13px' }}>
                {previewData.warnings.map((w, i) => <p key={i} style={{ margin: i ? '6px 0 0 0' : 0 }}>⚠️ {w}</p>)}
              </div>
            )}
            {previewData.actions?.length === 0 ? (
              <p style={{ color: '#636e72', fontStyle: 'italic' }}>No reminders would be sent on {previewData.date}.</p>
            ) : (
              <div style={{ display: 'grid', gap: '12px' }}>
                <p style={{ margin: 0, fontWeight: 'bold', color: '#2d3436' }}>{previewData.actions.length} message(s) on {previewData.date}:</p>
                {previewData.actions.map((a, i) => (
                  <div key={i} style={{ backgroundColor: '#f8f9fa', borderLeft: '4px solid #0984e3', padding: '12px 15px', borderRadius: '8px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap', marginBottom: '8px' }}>
                      <strong style={{ color: '#2d3436' }}>📨 To: {a.toName}</strong>
                      {a.alreadySent && <span style={{ backgroundColor: '#55efc4', color: '#00684a', padding: '2px 8px', borderRadius: '10px', fontSize: '11px', fontWeight: 'bold' }}>✅ Already sent</span>}
                    </div>
                    <div style={{ whiteSpace: 'pre-wrap', fontSize: '13px', color: '#2d3436' }}>{a.text}</div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* ========================================== */}
      {/* 📊 NEW: SCHOOL-WIDE MONTHLY TRACKER */}
      {/* ========================================== */}
      <div style={{ backgroundColor: '#fff', padding: '25px', borderRadius: '15px', boxShadow: '0 10px 25px rgba(0,0,0,0.04)', marginTop: '40px', borderTop: '5px solid #9b59b6' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
          <div>
            <h2 style={{ margin: 0, color: '#2d3436', fontSize: '20px' }}>📊 School-Wide Monthly Tracker</h2>
            <p style={{ margin: '5px 0 0 0', color: '#636e72', fontSize: '13px' }}>Track exactly which teachers are missing reports and which are finalized.</p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '15px', alignItems: 'center', marginBottom: '25px' }}>
          <select 
            value={trackMonth} 
            onChange={(e) => setTrackMonth(e.target.value)} 
            style={{ padding: '10px 15px', borderRadius: '8px', border: '1px solid #dfe6e9', fontSize: '14px', width: '220px', backgroundColor: 'white', cursor: 'pointer', fontWeight: 'bold', color: '#2d3436' }}
          >
            {recentMonths.map(m => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
          <button 
            onClick={fetchTrackingData} 
            disabled={loadingTrack} 
            style={{ padding: '10px 20px', backgroundColor: '#9b59b6', color: 'white', border: 'none', borderRadius: '8px', fontWeight: 'bold', cursor: 'pointer' }}
          >
            {loadingTrack ? 'Scanning...' : '🔍 Fetch Tracking Data'}
          </button>
          {trackData.teacherStats?.length > 0 && (
            <select value={trackTeacher} onChange={(e) => setTrackTeacher(e.target.value)} style={{ padding: '10px 15px', borderRadius: '8px', border: '1px solid #dfe6e9', fontSize: '14px', backgroundColor: 'white', cursor: 'pointer', fontWeight: 'bold', color: '#2d3436' }}>
              <option value="">👨‍🏫 All teachers</option>
              {trackData.teacherStats.map(t => <option key={t.teacherId} value={t.teacherId}>{t.name}</option>)}
            </select>
          )}
        </div>

        {trackData.summary && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '15px', marginBottom: '20px' }}>
              <div style={{ backgroundColor: '#f1f2f6', padding: '15px', borderRadius: '8px', textAlign: 'center', borderLeft: '4px solid #b2bec3' }}>
                <h4 style={{ margin: '0 0 5px 0', color: '#636e72', fontSize: '12px', textTransform: 'uppercase' }}>Students With Classes</h4>
                <p style={{ margin: 0, fontSize: '24px', fontWeight: 'bold', color: '#2d3436' }}>{trackData.summary.total}</p>
              </div>
              <div style={{ backgroundColor: '#fff5f5', padding: '15px', borderRadius: '8px', textAlign: 'center', borderLeft: '4px solid #ff7675' }}>
                <h4 style={{ margin: '0 0 5px 0', color: '#636e72', fontSize: '12px', textTransform: 'uppercase' }}>Missing (No Action)</h4>
                <p style={{ margin: 0, fontSize: '24px', fontWeight: 'bold', color: '#d63031' }}>{trackData.summary.missing}</p>
              </div>
              <div style={{ backgroundColor: '#e8f4fd', padding: '15px', borderRadius: '8px', textAlign: 'center', borderLeft: '4px solid #74b9ff' }}>
                <h4 style={{ margin: '0 0 5px 0', color: '#636e72', fontSize: '12px', textTransform: 'uppercase' }}>Draft Plans</h4>
                <p style={{ margin: 0, fontSize: '24px', fontWeight: 'bold', color: '#0984e3' }}>{trackData.summary.draft}</p>
              </div>
              <div style={{ backgroundColor: '#f0fff4', padding: '15px', borderRadius: '8px', textAlign: 'center', borderLeft: '4px solid #55efc4' }}>
                <h4 style={{ margin: '0 0 5px 0', color: '#636e72', fontSize: '12px', textTransform: 'uppercase' }}>Final Reports</h4>
                <p style={{ margin: 0, fontSize: '24px', fontWeight: 'bold', color: '#00b894' }}>{trackData.summary.final}</p>
              </div>
            </div>

            <div style={{ overflowX: 'auto', border: '1px solid #dfe6e9', borderRadius: '8px' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '14px' }}>
                <thead>
                  <tr style={{ backgroundColor: '#f8f9fa', color: '#2d3436', borderBottom: '2px solid #dfe6e9' }}>
                    <th style={{ padding: '12px 15px' }}>Student Name</th>
                    <th style={{ padding: '12px 15px' }}>Teachers (📋 plan · 📝 report)</th>
                    <th style={{ padding: '12px 15px' }}>Plan Status</th>
                    <th style={{ padding: '12px 15px' }}>Approval Status</th>
                  </tr>
                </thead>
                <tbody>
                  {trackData.trackingData.filter(row => !trackTeacher || (row.teachers || []).some(t => t.teacherId === trackTeacher)).map((row, idx) => (
                    <tr key={idx} style={{ borderBottom: '1px solid #f1f2f6', backgroundColor: row.status === 'Missing' ? '#fff9f9' : 'white' }}>
                      <td style={{ padding: '12px 15px', fontWeight: 'bold', color: '#2d3436' }}>{row.studentName}</td>
                      <td style={{ padding: '12px 15px', fontSize: '13px' }}>
                        {(row.teachers || []).map(t => (
                          <div key={t.teacherId}>{t.name}: 📋{t.planDone ? '✅' : '❌'} 📝{t.reportDone ? '✅' : '❌'}</div>
                        ))}
                        {row.teacherCount > 1 && (
                          <div style={{ color: '#d35400', fontWeight: 'bold', marginTop: '3px' }}>👥 Plans {row.plansDone} of {row.teacherCount} done · Reports {row.reportsDone} of {row.teacherCount} done</div>
                        )}
                        {row.changes && (row.changes.postponed > 0 || row.changes.cancelled > 0) && (
                          <div style={{ color: '#6c5ce7', marginTop: '3px' }}>🔁 {row.changes.postponed} time changed · 🚫 {row.changes.cancelled} cancelled</div>
                        )}
                      </td>
                      <td style={{ padding: '12px 15px' }}>
                        {row.status === 'Missing' && <span style={{ color: '#d63031', fontWeight: 'bold' }}>❌ Missing</span>}
                        {row.status === 'Draft Plan' && <span style={{ color: '#0984e3', fontWeight: 'bold' }}>📝 Draft Plan</span>}
                        {row.status === 'Final Report' && <span style={{ color: '#00b894', fontWeight: 'bold' }}>🏁 Final Report</span>}
                      </td>
                      <td style={{ padding: '12px 15px' }}>
                        {row.approvalStatus === 'N/A' && <span style={{ color: '#b2bec3' }}>N/A</span>}
                        {row.approvalStatus === 'pending' && <span style={{ backgroundColor: '#fdcb6e', padding: '3px 8px', borderRadius: '10px', fontSize: '11px', fontWeight: 'bold' }}>Pending</span>}
                        {row.approvalStatus === 'approved' && <span style={{ backgroundColor: '#55efc4', color: '#00b894', padding: '3px 8px', borderRadius: '10px', fontSize: '11px', fontWeight: 'bold' }}>Approved</span>}
                        {row.approvalStatus === 'rejected' && <span style={{ backgroundColor: '#ff7675', color: 'white', padding: '3px 8px', borderRadius: '10px', fontSize: '11px', fontWeight: 'bold' }}>Rejected</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* ⏱️ Step 5: on time vs late, per teacher */}
            {trackData.teacherStats?.length > 0 && (
              <div style={{ marginTop: '20px', backgroundColor: '#f8f9fa', padding: '15px', borderRadius: '8px' }}>
                <h3 style={{ margin: '0 0 10px 0', fontSize: '16px', color: '#2d3436' }}>⏱️ On time this month</h3>
                {trackData.teacherStats.filter(t => !trackTeacher || t.teacherId === trackTeacher).map(t => (
                  <p key={t.teacherId} style={{ margin: '5px 0', fontSize: '14px', color: '#2d3436' }}>
                    <strong>{t.name}:</strong> Plans {t.plansOnTime}/{t.students} on time{t.plansLate ? `, ${t.plansLate} late` : ''} · Reports {t.reportsOnTime}/{t.students} on time{t.reportsLate ? `, ${t.reportsLate} late` : ''}{t.changes && (t.changes.postponed > 0 || t.changes.cancelled > 0) ? ` · 🔁 ${t.changes.postponed} postponed · 🚫 ${t.changes.cancelled} cancelled` : ''}
                  </p>
                ))}
                <p style={{ margin: '8px 0 0 0', fontSize: '12px', color: '#636e72' }}>On time = plan saved by the student's first class day, report saved by the student's last class day.</p>
              </div>
            )}
          </>
        )}
      </div>

      {/* PENDING MAKEUP REQUESTS INBOX */}
      <div style={{ marginTop: '40px', backgroundColor: '#fff3cd', padding: '20px', borderRadius: '8px', border: '1px solid #ffeeba', color: '#856404' }}>
        <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '10px' }}>
          📥 Pending Makeup Requests
          {pendingMakeups.length > 0 && (
            <span style={{ backgroundColor: '#e74c3c', color: 'white', fontSize: '16px', padding: '4px 10px', borderRadius: '12px' }}>
              {pendingMakeups.length} New
            </span>
          )}
        </h2>
        <p style={{ marginTop: '5px', marginBottom: '20px' }}>Students who have requested a makeup class. Once you book the new class on Google Calendar, click "Mark as Scheduled" to clear the request.</p>

        {loadingMakeups ? (
          <p>Loading inbox...</p>
        ) : pendingMakeups.length === 0 ? (
          <div style={{ padding: '15px', backgroundColor: '#d4edda', color: '#155724', borderRadius: '5px', border: '1px solid #c3e6cb' }}>
            🎉 <strong>Inbox Zero!</strong> There are no pending makeup requests.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
            {pendingMakeups.map((req) => (
              <div key={req._id} style={{ backgroundColor: '#fff', padding: '15px', borderRadius: '8px', borderLeft: '5px solid #ffc107', boxShadow: '0 2px 4px rgba(0,0,0,0.05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                <div>
                  <h4 style={{ margin: '0 0 8px 0', color: '#333', fontSize: '1.2em' }}>👤 {req.student?.name || 'Unknown Student'}</h4>
                  <p style={{ margin: 0, fontSize: '14px', color: '#555', lineHeight: '1.5' }}>
                    <strong>Original Missed Class:</strong> {new Date(req.originalDate).toLocaleDateString()}<br/>
                    <strong>Preferred Makeup Date:</strong> <span style={{ color: '#e67e22', fontWeight: 'bold' }}>{new Date(req.preferredDate).toLocaleDateString()}</span><br/>
                    <strong>Reason Provided:</strong> {req.reason || 'None provided'}
                  </p>
                </div>
                <button 
                  onClick={() => handleResolveMakeup(req._id)}
                  style={{ padding: '10px 20px', backgroundColor: '#2ecc71', color: 'white', border: 'none', borderRadius: '5px', cursor: 'pointer', fontWeight: 'bold', fontSize: '14px', alignSelf: 'flex-start' }}>
                  ✅ Mark as Scheduled
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="live-monitor-section" style={{ marginTop: '40px', backgroundColor: '#f9f9f9', padding: '20px', borderRadius: '8px', border: '1px solid #ddd' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <div>
            <h2 style={{ margin: 0 }}>📡 Live Class Monitor (24h)</h2>
            <p style={{ color: '#555', margin: '5px 0 0 0' }}>Real-time overview of all teacher schedules and communication triggers.</p>
          </div>
          <button onClick={() => fetchLiveClasses(localStorage.getItem('token'))} style={{ padding: '8px 15px', backgroundColor: '#3498db', color: 'white', border: 'none', borderRadius: '5px', cursor: 'pointer', fontWeight: 'bold' }}>
            🔄 Refresh Monitor
          </button>
        </div>
        
        {loading ? (
          <p>Loading live schedule...</p>
        ) : liveClasses.length === 0 ? (
          <p>No classes scheduled for the next 24 hours.</p>
        ) : (
          liveClasses.map((teacherGroup, index) => (
            <div key={index} className="teacher-group-card" style={{ backgroundColor: 'white', padding: '15px', borderRadius: '8px', marginBottom: '20px', boxShadow: '0 2px 4px rgba(0,0,0,0.05)' }}>
              <h3 style={{ borderBottom: '2px solid #3498db', paddingBottom: '10px', color: '#2c3e50' }}>
                👨‍🏫 Teacher: {teacherGroup.teacherName}
              </h3>

              {teacherGroup.live && teacherGroup.live.length > 0 && (
                <div style={{ marginTop: '15px', padding: '15px', backgroundColor: '#e8f8f5', borderRadius: '5px', borderLeft: '5px solid #2ecc71', boxShadow: '0 2px 5px rgba(0,0,0,0.1)' }}>
                  <h4 style={{ color: '#27ae60', fontWeight: 'bold', margin: '0 0 10px 0', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span className="joined-pulse">🟢</span> TEACHER HAS JOINED (LIVE NOW)
                  </h4>
                  <ul style={{ listStyleType: 'none', padding: 0, margin: 0 }}>
                    {teacherGroup.live.map((cls, i) => (
                      <li key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', borderBottom: i !== teacherGroup.live.length - 1 ? '1px solid #d1f2eb' : 'none' }}>
                        <span>
                          <strong style={{ color: '#2c3e50', fontSize: '1.1em' }}>{cls.subject || cls.title}</strong><br/>
                          <small style={{ color: '#16a085', fontWeight: 'bold' }}>🕒 Button Clicked at: {new Date(cls.createdAt || cls.startTime).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</small>
                        </span>
                        
                        <button 
                          onClick={() => handleForceEnd(cls._id, cls.subject || cls.title)}
                          style={{ padding: '6px 12px', backgroundColor: '#e74c3c', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '0.85em', fontWeight: 'bold' }}>
                          🛑 Force End
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              
              <div style={{ marginTop: '15px' }}>
                <h4 style={{ color: '#e67e22' }}>⏳ Upcoming Classes</h4>
                {teacherGroup.upcoming.length === 0 ? <p style={{ fontSize: '0.9em', color: '#7f8c8d' }}>No upcoming classes.</p> : (
                  <ul style={{ listStyleType: 'none', padding: 0 }}>
                    {teacherGroup.upcoming.map((cls, i) => (
                      <li key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', borderBottom: '1px solid #eee' }}>
                        <span>
                          <strong>{cls.title}</strong><br/>
                          <small>🕒 {new Date(cls.startTime).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</small>
                        </span>
                        
                        <div style={{ display: 'flex', gap: '8px' }}>
                          <button
                            onClick={() => setManageTarget({ cls })}
                            style={{ padding: '6px 12px', backgroundColor: '#0984e3', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '0.85em' }}>
                            🛠️ Manage
                          </button>
                          <button 
                            onClick={() => handleResendReminder(cls)} 
                            style={{ padding: '6px 12px', backgroundColor: '#e67e22', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '0.85em' }}>
                            🔄 Resend Reminder
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div style={{ marginTop: '20px' }}>
                <h4 style={{ color: '#2ecc71' }}>✅ Completed Classes</h4>
                {teacherGroup.completed.length === 0 ? <p style={{ fontSize: '0.9em', color: '#7f8c8d' }}>No completed classes yet.</p> : (
                  <ul style={{ listStyleType: 'none', padding: 0 }}>
                    {teacherGroup.completed.map((cls, i) => (
                      <li key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', borderBottom: '1px solid #eee' }}>
                        <span>
                          <strong>{cls.title || cls.subject}</strong><br/>
                          <small>🕒 {new Date(cls.startTime).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</small>
                        </span>
                        <div>
                          <button 
                            onClick={() => setViewNotesModal({ isOpen: true, text: cls.notes || 'No notes provided by teacher.', student: cls.title || cls.subject })} 
                            style={{ padding: '6px 12px', backgroundColor: '#3498db', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '0.85em', marginRight: '8px' }}>
                            👁️ View Notes
                          </button>
                          
                          <button 
                            onClick={() => handleResendNotes(cls)} 
                            style={{ padding: '6px 12px', backgroundColor: '#2ecc71', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '0.85em' }}>
                            🎓 Resend Notes
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      <div style={{ marginTop: '40px', backgroundColor: '#2c3e50', padding: '20px', borderRadius: '8px', color: 'white' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
          <h2 style={{ margin: 0, color: '#ecf0f1' }}>🤖 Bot Message Log (Last 24h)</h2>
          <button onClick={() => fetchMessageLogs(localStorage.getItem('token'))} style={{ padding: '8px 15px', backgroundColor: '#3498db', color: 'white', border: 'none', borderRadius: '5px', cursor: 'pointer' }}>
            🔄 Refresh Logs
          </button>
        </div>
        <p style={{ color: '#bdc3c7', marginBottom: '20px' }}>A complete paper trail of every WhatsApp message sent by your system.</p>
        
        {loadingLogs ? (
          <p>Loading messages...</p>
        ) : messageLogs.length === 0 ? (
          <p>No messages sent in the last 24 hours.</p>
        ) : (
          <div style={{ maxHeight: '400px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '15px', paddingRight: '10px' }}>
            {messageLogs.map((log) => (
              <div key={log._id} style={{ backgroundColor: '#34495e', padding: '15px', borderRadius: '8px', borderLeft: log.status === 'failed' ? '5px solid #e74c3c' : '5px solid #2ecc71' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px', color: '#ecf0f1' }}>
                  <strong>📞 To: {log.recipient}</strong>
                  <span style={{ fontSize: '13px', color: '#bdc3c7' }}>
                    {new Date(log.createdAt).toLocaleString()}
                  </span>
                </div>
                
                <div style={{ backgroundColor: '#1abc9c', color: 'white', padding: '12px', borderRadius: '5px', fontSize: '14px', whiteSpace: 'pre-wrap', fontFamily: 'monospace', marginBottom: '10px', border: '1px solid #16a085' }}>
                  {log.messageBody}
                </div>
                
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '13px', fontWeight: 'bold', color: log.status === 'failed' ? '#e74c3c' : '#2ecc71' }}>
                    {log.status === 'failed' ? `❌ FAILED: ${log.errorMessage}` : '✅ SUCCESS'}
                  </span>
                  <button 
                    onClick={() => copyToClipboard(log.messageBody)}
                    style={{ padding: '6px 12px', backgroundColor: '#ecf0f1', color: '#2c3e50', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '12px', fontWeight: 'bold' }}>
                    📋 Copy Draft
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 🛠️ STEP 11: MANAGE WINDOW (replaces the old 🔁 Postpone / 🚫 Cancel boxes) */}
      {/* 🛠️ STEP 11b: pick a student by name, then open the Manage window */}
      {managePickerOpen && (() => {
        const q = manageSearch.trim().toLowerCase();
        const matches = studentsList
          .filter(s => !q || (s.name || '').toLowerCase().includes(q) || (s.email || '').toLowerCase().includes(q))
          .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
        return (
          <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '16px' }}>
            <div style={{ backgroundColor: 'white', color: 'black', borderRadius: '8px', padding: '20px', width: '420px', maxWidth: '100%', maxHeight: '85vh', display: 'flex', flexDirection: 'column' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <h3 style={{ margin: 0, color: '#0984e3' }}>🛠️ Manage a student</h3>
                <button onClick={() => setManagePickerOpen(false)} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer' }}>✖</button>
              </div>
              <input
                autoFocus
                type="text"
                value={manageSearch}
                onChange={(e) => setManageSearch(e.target.value)}
                placeholder="Type a student's name..."
                style={{ padding: '10px', border: '1px solid #ccc', borderRadius: '5px', fontSize: '15px', marginBottom: '10px', boxSizing: 'border-box', width: '100%' }}
              />
              <div style={{ overflowY: 'auto', flex: 1 }}>
                {matches.length === 0 && <p style={{ color: '#636e72', fontSize: '14px' }}>No student found.</p>}
                {matches.map(s => (
                  <button
                    key={s._id}
                    onClick={() => { setManagePickerOpen(false); setManageTarget({ studentId: s._id }); }}
                    style={{ display: 'block', width: '100%', textAlign: 'left', padding: '10px 12px', marginBottom: '6px', backgroundColor: '#f5f9fd', border: '1px solid #cfe2f6', borderRadius: '5px', cursor: 'pointer', fontSize: '14px' }}
                  >
                    <b>{s.name}</b>{s.email && <span style={{ color: '#636e72', fontSize: '12px' }}> · {s.email}</span>}
                  </button>
                ))}
              </div>
            </div>
          </div>
        );
      })()}

      {manageTarget && (
        <AdminManageWindow
          apiUrl={API_URL}
          studentId={manageTarget.studentId}
          focusEvent={manageTarget.cls}
          onClose={() => setManageTarget(null)}
          onChanged={() => { const token = localStorage.getItem('token'); fetchLiveClasses(token); fetchMessageLogs(token); }}
        />
      )}

      {/* VIEW NOTES MODAL */}
      {viewNotesModal.isOpen && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: 'rgba(0,0,0,0.6)', display: 'flex',
          alignItems: 'center', justifyContent: 'center', zIndex: 1000
        }}>
          <div style={{ backgroundColor: 'white', padding: '30px', borderRadius: '8px', width: '450px', color: 'black' }}>
            <h3 style={{ marginTop: 0, color: '#2c3e50', borderBottom: '2px solid #3498db', paddingBottom: '10px' }}>
              📝 Notes: {viewNotesModal.student}
            </h3>
            
            <div style={{ padding: '15px', backgroundColor: '#f8f9fa', borderRadius: '5px', minHeight: '100px', whiteSpace: 'pre-wrap', fontFamily: 'monospace', fontSize: '14px', border: '1px solid #eee' }}>
              {viewNotesModal.text}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '20px' }}>
              <button 
                onClick={() => setViewNotesModal({ isOpen: false, text: '', student: '' })} 
                style={{ padding: '10px 20px', cursor: 'pointer', backgroundColor: '#34495e', color: 'white', border: 'none', borderRadius: '4px' }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EDIT & APPROVE MODAL */}
      {isEditApproveModalOpen && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
          <div style={{ backgroundColor: 'white', padding: '30px', borderRadius: '15px', width: '500px', color: '#2d3436' }}>
            <h2 style={{ margin: '0 0 10px 0', color: '#f39c12' }}>✏️ {selectedReport?.isFinalized ? 'Edit the marks and the feedback' : 'Edit General Feedback'}</h2>
            <p style={{ margin: '0 0 20px 0', color: '#636e72', fontSize: '14px' }}>Edit the teacher's {selectedReport?.isFinalized ? 'marks and note' : 'note'} before publishing {selectedReport?.isFinalized ? 'them' : 'it'} to {selectedReport?.studentName}'s parent.</p>
            {/* ✏️ Row 63 (2 Jan 2027): on a report, the admin can change each subject's mark; the total adds up by itself */}
            {selectedReport?.isFinalized && Object.keys(editedScores).length > 0 && (
              <div style={{ marginBottom: '15px', padding: '12px', backgroundColor: '#fff8e6', border: '1px solid #f6d58e', borderRadius: '8px' }}>
                {Object.keys(editedScores).map((k) => (
                  <label key={k} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', marginBottom: '8px', fontWeight: 'bold' }}>
                    {{ quran: '📖 Quran', arabic: '✍️ Arabic', islamicStudies: '🕌 Islamic Studies' }[k]}
                    <span><input type="number" step="0.5" min="0" max={selectedReport[k]?.maxPossible} value={editedScores[k]} onChange={(e) => setEditedScores((s) => ({ ...s, [k]: e.target.value }))} style={{ width: '80px', padding: '6px', borderRadius: '6px', border: '1px solid #b2bec3' }} /> / {selectedReport[k]?.maxPossible}</span>
                  </label>
                ))}
                <div style={{ textAlign: 'right', fontWeight: 'bold', color: '#2d3436' }}>Total: {Object.values(editedScores).reduce((a, v) => a + (Number(v) || 0), 0)} / 10</div>
              </div>
            )}
            
            <textarea 
              value={editedNote} 
              onChange={(e) => setEditedNote(e.target.value)} 
              style={{ width: '100%', height: '150px', padding: '10px', boxSizing: 'border-box', borderRadius: '8px', border: '1px solid #dfe6e9', fontFamily: 'inherit' }} 
            />
            
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '20px' }}>
              <button type="button" onClick={() => setIsEditApproveModalOpen(false)} disabled={isSubmittingReport} style={{ padding: '10px 15px', cursor: 'pointer', border: '1px solid #b2bec3', borderRadius: '6px', backgroundColor: 'transparent', fontWeight: 'bold', color: '#636e72' }}>Cancel</button>
              <button 
                onClick={() => handleApproveReport(selectedReport.studentId, selectedReport.monthYear, editedNote, selectedReport.isFinalized ? { scores: editedScores } : {})} 
                disabled={isSubmittingReport} 
                style={{ padding: '10px 15px', cursor: 'pointer', backgroundColor: '#2ecc71', color: 'white', border: 'none', borderRadius: '6px', fontWeight: 'bold' }}>
                {isSubmittingReport ? 'Saving...' : '💾 Save & Approve'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* REJECTION MODAL */}
      {isRejectModalOpen && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
          <div style={{ backgroundColor: 'white', padding: '30px', borderRadius: '15px', width: '450px', color: '#2d3436' }}>
            <h2 style={{ margin: '0 0 10px 0', color: '#d63031' }}>🛑 Reject & Request Edit</h2>
            <p style={{ margin: '0 0 20px 0', color: '#636e72', fontSize: '14px' }}>Send {selectedReport?.studentName}'s {selectedReport?.monthYear} report back to the teacher with required fixes.</p>
            
            <form onSubmit={handleRejectSubmit}>
              <label style={{ fontWeight: 'bold' }}>Admin Notes (Sent via WhatsApp):</label>
              <textarea 
                required
                value={adminNotes} 
                onChange={(e) => setAdminNotes(e.target.value)} 
                placeholder="e.g., Please add more detail to the Quran section. Specify which Ayahs." 
                style={{ width: '100%', height: '100px', margin: '10px 0', padding: '10px', boxSizing: 'border-box', borderRadius: '8px', border: '1px solid #dfe6e9' }} 
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '15px' }}>
                <button type="button" onClick={() => setIsRejectModalOpen(false)} disabled={isSubmittingReport} style={{ padding: '10px 15px', cursor: 'pointer', border: '1px solid #b2bec3', borderRadius: '6px', backgroundColor: 'transparent', fontWeight: 'bold', color: '#636e72' }}>Cancel</button>
                <button type="submit" disabled={isSubmittingReport} style={{ padding: '10px 15px', cursor: 'pointer', backgroundColor: '#d63031', color: 'white', border: 'none', borderRadius: '6px', fontWeight: 'bold' }}>
                  {isSubmittingReport ? 'Rejecting...' : 'Submit Rejection'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 💳 STEP 17: PAYPAL CYCLES */}
      <div style={{ backgroundColor: '#fff', padding: '25px', borderRadius: '15px', boxShadow: '0 10px 25px rgba(0,0,0,0.04)', marginTop: '40px', borderTop: '5px solid #0070ba' }}>
        <h2 style={{ margin: 0, color: '#2d3436', fontSize: '20px' }}>💳 PayPal cycles</h2>
        <p style={{ margin: '5px 0 15px 0', color: '#636e72', fontSize: '13px' }}>Reads each student's current cycle and paid / not paid from PayPal (any length: 28 days, quarter, year). Preview first; Apply saves it on the students with a backup. PayPal itself is never changed.</p>
        {ppStatus && !ppStatus.keys && <p style={{ color: '#d63031', fontWeight: 'bold' }}>⚠️ PayPal keys are missing on the server.</p>}
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '10px' }}>
          <button onClick={previewPaypal} disabled={ppBusy} style={{ padding: '10px 16px', backgroundColor: ppBusy ? '#b2bec3' : '#0070ba', color: 'white', border: 'none', borderRadius: '8px', fontWeight: 'bold', cursor: ppBusy ? 'not-allowed' : 'pointer' }}>
            {ppBusy ? '⏳ Reading PayPal…' : '🔍 Preview from PayPal'}
          </button>
          <button onClick={applyPaypal} disabled={ppBusy || !ppPreview} style={{ padding: '10px 16px', backgroundColor: ppBusy || !ppPreview ? '#b2bec3' : '#00b894', color: 'white', border: 'none', borderRadius: '8px', fontWeight: 'bold', cursor: ppBusy || !ppPreview ? 'not-allowed' : 'pointer' }}>
            ✅ Apply
          </button>
          <label style={{ fontSize: '14px', cursor: 'pointer', marginLeft: '10px' }}>
            <input type="checkbox" checked={!!ppStatus?.dailyOn} onChange={toggleDailyPaypal} /> Daily sync (9:00 AM Cairo)
          </label>
        </div>
        {ppStatus?.last && (
          <p style={{ fontSize: '12px', color: '#636e72', margin: '0 0 10px 0' }}>
            Last saved: {new Date(ppStatus.last.at).toLocaleString()} ({ppStatus.last.source}) · {ppStatus.last.updated} updated · {ppStatus.last.unpaid} not paid · {(ppStatus.last.problems || []).length} to check
          </p>
        )}
        {ppPreview && (
          <>
            <p style={{ fontSize: '14px', margin: '10px 0' }}>
              <b>{ppPreview.counts.willUpdate}</b> will be updated · <b style={{ color: '#d63031' }}>{ppPreview.counts.unpaid}</b> not paid yet · <b style={{ color: '#d35400' }}>{ppPreview.counts.problems}</b> to check · {ppPreview.counts.students - ppPreview.counts.linked} not linked to PayPal
            </p>
            {ppPreview.invoiceProblem && <p style={{ color: '#d35400' }}>⚠️ {ppPreview.invoiceProblem}</p>}
            <div style={{ maxHeight: '420px', overflow: 'auto', border: '1px solid #f1f2f6', borderRadius: '8px' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                <thead>
                  <tr style={{ backgroundColor: '#f8f9fa', textAlign: 'left' }}>
                    <th style={{ padding: '8px' }}>Student</th>
                    <th style={{ padding: '8px' }}>Every</th>
                    <th style={{ padding: '8px' }}>PayPal cycle</th>
                    <th style={{ padding: '8px' }}>Paid?</th>
                    <th style={{ padding: '8px' }}>LMS now</th>
                  </tr>
                </thead>
                <tbody>
                  {ppPreview.rows.map(r => (
                    <tr key={r.id} style={{ borderTop: '1px solid #f1f2f6', backgroundColor: r.problem ? '#fff4e5' : (r.linked ? 'white' : '#fafafa') }}>
                      <td style={{ padding: '6px 8px' }}>{r.name}<div style={{ fontSize: '11px', color: '#777' }}>{r.type === 'subscription' ? 'Subscription' : r.type === 'recurring_invoice' ? 'Invoice series' : 'No PayPal'}</div></td>
                      <td style={{ padding: '6px 8px' }}>{r.every || '-'}</td>
                      <td style={{ padding: '6px 8px' }}>{r.start ? `${r.start} → ${r.end}` : '-'}{r.problem && <div style={{ color: '#d35400' }}>⚠️ {r.problem}</div>}{r.note && <div style={{ color: '#777' }}>{r.note}</div>}</td>
                      <td style={{ padding: '6px 8px' }}>{r.paid === true ? '✅ Paid' : r.paid === false ? <span style={{ color: '#d63031', fontWeight: 'bold' }}>❌ Not paid{r.payLink ? ' (link)' : ''}</span> : (r.linked ? '❔' : '-')}{r.failedPayments > 0 && <div style={{ color: '#d63031' }}>{r.failedPayments} failed</div>}</td>
                      <td style={{ padding: '6px 8px', color: r.changes ? '#0984e3' : '#777' }}>{r.lms.start ? `${r.lms.start} → ${r.lms.end || '?'}` : 'Not set'}<div style={{ fontSize: '11px' }}>{r.lms.cycle || 'no cycle'}{r.changes ? ' → will change' : ''}</div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* 📣 STEP 9: SEND UPDATES */}
      <div style={{ backgroundColor: '#fff', padding: '25px', borderRadius: '15px', boxShadow: '0 10px 25px rgba(0,0,0,0.04)', marginTop: '40px', marginBottom: '40px', borderTop: '5px solid #6c5ce7' }}>
        <h2 style={{ margin: 0, color: '#2d3436', fontSize: '20px' }}>📣 Send updates</h2>
        <p style={{ margin: '5px 0 15px 0', color: '#636e72', fontSize: '13px' }}>Send a message to the teachers marked Active, or to chosen students (paused and away students only if you tick it). Messages go out one every 20 seconds, in order.</p>

        <textarea value={bcMessage} onChange={(e) => setBcMessage(e.target.value)} placeholder="Write the update here…" style={{ width: '100%', height: '120px', padding: '10px', boxSizing: 'border-box', borderRadius: '8px', border: '1px solid #dfe6e9', marginBottom: '15px' }} />

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '20px' }}>
          <div>
            <h3 style={{ fontSize: '16px', margin: '0 0 8px 0' }}>👨‍🏫 Teachers</h3>
            {(bcRecipients?.teachers || []).map(t => (
              <label key={t.id} style={{ display: 'block', padding: '4px 0', fontSize: '14px', cursor: 'pointer' }}>
                <input type="checkbox" checked={t.active} onChange={() => toggleTeacherActive(t)} /> {t.name}
                {!t.hasGroup && <span style={{ color: '#d35400', fontSize: '12px' }}> (no group link)</span>}
              </label>
            ))}
            <button onClick={sendToTeachers} disabled={bcBusy} style={{ marginTop: '10px', padding: '10px 16px', backgroundColor: bcBusy ? '#b2bec3' : '#6c5ce7', color: 'white', border: 'none', borderRadius: '8px', fontWeight: 'bold', cursor: bcBusy ? 'not-allowed' : 'pointer' }}>
              📣 Send to active teachers
            </button>
          </div>

          <div>
            <h3 style={{ fontSize: '16px', margin: '0 0 8px 0' }}>👩‍🎓 Students</h3>
            <select value={bcTeacherFilter} onChange={(e) => setBcTeacherFilter(e.target.value)} style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #dfe6e9', marginBottom: '8px' }}>
              <option value="">All teachers</option>
              {(bcRecipients?.teachers || []).map(t => <option key={t.id} value={t.id}>Assigned to {t.name}</option>)}
            </select>
            <div style={{ display: 'flex', gap: '8px', marginBottom: '8px', fontSize: '12px' }}>
              <button type="button" onClick={() => { const next = { ...bcSelected }; visibleStudents().forEach(s => { next[s.id] = true; }); setBcSelected(next); }} style={{ cursor: 'pointer', padding: '4px 8px' }}>Select all shown</button>
              <button type="button" onClick={() => { const next = { ...bcSelected }; visibleStudents().forEach(s => { next[s.id] = false; }); setBcSelected(next); }} style={{ cursor: 'pointer', padding: '4px 8px' }}>Clear shown</button>
            </div>
            <div style={{ maxHeight: '260px', overflowY: 'auto', border: '1px solid #f1f2f6', borderRadius: '8px', padding: '6px 10px' }}>
              {visibleStudents().map(s => (
                <label key={s.id} style={{ display: 'block', padding: '3px 0', fontSize: '14px', cursor: 'pointer' }}>
                  <input type="checkbox" checked={!!bcSelected[s.id]} onChange={() => setBcSelected(prev => ({ ...prev, [s.id]: !prev[s.id] }))} /> {s.name}
                  {!s.hasGroup && <span style={{ color: '#d35400', fontSize: '12px' }}> (no group link)</span>}
                </label>
              ))}
              {visibleStudents().length === 0 && <p style={{ fontSize: '13px', color: '#b2bec3' }}>No students to show.</p>}
            </div>
            <p style={{ fontSize: '12px', color: '#636e72', margin: '6px 0' }}>{Object.values(bcSelected).filter(Boolean).length} selected · login details added automatically</p>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '14px', margin: '6px 0 8px', cursor: 'pointer' }}>
              <input type="checkbox" checked={bcPaused} onChange={(e) => setBcPaused(e.target.checked)} style={{ width: 'auto', margin: 0, flexShrink: 0 }} /> Also send to paused and away students (this message only)
            </label>
            <button onClick={sendToStudents} disabled={bcBusy} style={{ marginTop: '4px', padding: '10px 16px', backgroundColor: bcBusy ? '#b2bec3' : '#6c5ce7', color: 'white', border: 'none', borderRadius: '8px', fontWeight: 'bold', cursor: bcBusy ? 'not-allowed' : 'pointer' }}>
              📣 Send to selected students
            </button>
          </div>
        </div>
      </div>

    </div>
  );
}

export default AdminDashboard;