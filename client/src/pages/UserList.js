import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import '../App.css';
import { useFreshStart } from '../utils/freshStart'; // 🌱 Item 47 step 12
import AdminManageWindow from '../components/AdminManageWindow'; // 🛠️ Step 11
import WeeklyClassesForm, { emptyWeekly, saveWeeklyClasses } from '../components/WeeklyClassesForm'; // 📅 Step 33
import ScheduleLinksPanel from '../components/ScheduleLinksPanel'; // 📅 Item 21
import { useStudyPartList, suggestFromReport, StudentPartsBox } from '../components/StudyParts'; // 📘 Item 19 A0
import { LessonPathBox } from '../components/LessonPath'; // 📖 Item 19 B3
import RecitationList from '../components/Recitations'; // 🎙️ Item 19 A2

const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';

function UserList() {
  const { launched, testStudents } = useFreshStart(); // 🌱 Item 47 step 12
  const [tempFor, setTempFor] = useState(null); // 🔐 step 12a: { id, password, text } shown once
  const [linkFor, setLinkFor] = useState(null); // 🔗 Row 60: { id, url, backupUrl, text } shown once
  const [users, setUsers] = useState([]);
  const navigate = useNavigate();

  // Search & Filter State
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  // Create User State
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isCreatingUser, setIsCreatingUser] = useState(false);
  const [newWeekly, setNewWeekly] = useState(emptyWeekly()); // 📅 Step 33: weekly classes for a new student
  const [profileWeekly, setProfileWeekly] = useState(emptyWeekly()); // 📅 Step 33: weekly classes from the profile
  // 📅 Item 21 (9 Dec): "choose your weekly times" link from the profile
  const [linkForm, setLinkForm] = useState({ teacherId: '', perWeek: 2, minutes: 60, startDate: '' });
  const [isSendingLink, setIsSendingLink] = useState(false);
  const [linksReload, setLinksReload] = useState(0);
  const [isSettingUp, setIsSettingUp] = useState(false);
  const [newUser, setNewUser] = useState({
    name: '',
    email: '',
    password: '',
    role: 'student',
    whatsappNumber: '',
    studentGroupId: '',
    timezone: 'America/New_York' // ✨ Default to Eastern Time
  });

  // Existing Modal States
  const [isWalletOpen, setIsWalletOpen] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [manageStudentId, setManageStudentId] = useState(null); // 🛠️ Step 11: Manage window for this student

  const [subStatus, setSubStatus] = useState('none');
  const [subTotal, setSubTotal] = useState(0);
  const [subUsed, setSubUsed] = useState(0); 
  const [subStart, setSubStart] = useState('');
  const [subEnd, setSubEnd] = useState('');
  
  // ✨ PAYPAL BILLING STATES
  const [billingType, setBillingType] = useState('none');
  const [subscriptionId, setSubscriptionId] = useState('');
  const [invoiceId, setInvoiceId] = useState('');
  const [recurringSeriesId, setRecurringSeriesId] = useState('');
  const [billingCycle, setBillingCycle] = useState('monthly'); // ⏳ 28 / 84 / 168 / 336 days
  const [packagesPaid, setPackagesPaid] = useState(1); // 📦 Step 18: "Package by classes"

  // ⏸️ STUDENT PAUSE STATES (Step 3)
  const [pauseKind, setPauseKind] = useState('full');
  const [pauseReturnDate, setPauseReturnDate] = useState('');
  const [pauseReturnMode, setPauseReturnMode] = useState('date'); // ⏸️ Step 30: 'date' | 'month' | 'none'
  const [pauseStartDate, setPauseStartDate] = useState(''); // 📅 Item 15: the day the pause starts ('' or today = now)
  const [pauseReturnMonth, setPauseReturnMonth] = useState(''); // 'YYYY-MM'
  const [pauseClasses, setPauseClasses] = useState(null); // future classes listed for the confirm button
  const [awayClasses, setAwayClasses] = useState(null); // 🎒 Item 12: an Away student's classes, to move to the makeup bank
  const [awayTicked, setAwayTicked] = useState([]);     // 🎒 the ids ticked in that list
  const [isPauseBusy, setIsPauseBusy] = useState(false);
  
  // ✨ RECURRING SLOTS STATES
  const [recurringSlots, setRecurringSlots] = useState([]);
  const [newSlotDay, setNewSlotDay] = useState('Sunday');
  const [newSlotStart, setNewSlotStart] = useState('');
  const [newSlotEnd, setNewSlotEnd] = useState('');

  const [isSubUpdating, setIsSubUpdating] = useState(false);
  const [isSyncingTZ, setIsSyncingTZ] = useState(false); // ✨ Timezone Sync State

  // 🧑‍🏫 Step 5: assignment review (unassigned students + who teaches them on Google Calendar)
  const [calendarTeachers, setCalendarTeachers] = useState(null);
  const [showUnassignedOnly, setShowUnassignedOnly] = useState(false);

  // 📜 Step 7: class changes history (student profile)
  const [classChanges, setClassChanges] = useState(null);
  // 🔄 Step 17: calculated cycle (student profile)
  const [cycleInfo, setCycleInfo] = useState(null);
  const [profileClasses, setProfileClasses] = useState(null); // 📅 the weekly classes this student already has

  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const [assignStudent, setAssignStudent] = useState(null);
  const [selectedTeachers, setSelectedTeachers] = useState([]); 
  const [isAssigning, setIsAssigning] = useState(false);
  // 📘 Item 19 A0: study parts (Hadith, Tajweed...) of the student, each with its teacher
  const [partList, setPartList] = useStudyPartList();
  const [selectedParts, setSelectedParts] = useState([]);
  const [partsSuggested, setPartsSuggested] = useState(false);
  const [newLessons, setNewLessons] = useState({}); // 📖 28 Dec: { [part]: lesson } chosen for a part that is not saved yet
  const [showNoPartsOnly, setShowNoPartsOnly] = useState(false);

  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editForm, setEditForm] = useState({});
  const [isEditing, setIsEditing] = useState(false);

  // ✨ Common Timezones List
  const commonTimezones = [
    { label: "US Eastern (New York)", value: "America/New_York" },
    { label: "US Central (Chicago)", value: "America/Chicago" },
    { label: "US Mountain (Denver)", value: "America/Denver" },
    { label: "US Pacific (Los Angeles)", value: "America/Los_Angeles" },
    { label: "Canada (Toronto)", value: "America/Toronto" },
    { label: "UK (London)", value: "Europe/London" },
    { label: "Egypt (Cairo)", value: "Africa/Cairo" },
    { label: "Saudi Arabia (Riyadh)", value: "Asia/Riyadh" },
    { label: "UAE (Dubai)", value: "Asia/Dubai" },
    { label: "Australia (Sydney)", value: "Australia/Sydney" }
  ];

  useEffect(() => {
    fetchUsers();
  }, []);

  // 🧑‍🏫 Step 5: which teachers actually teach each student this month (for the "Calendar:" warning)
  useEffect(() => {
    const loadAssignmentCheck = async () => {
      const token = localStorage.getItem('token');
      if (!token) return;
      try {
        const config = { headers: { Authorization: `Bearer ${token}` } };
        const res = await axios.get(`${API_URL}/api/users/assignment-check`, config);
        setCalendarTeachers(res.data?.calendarTeachers || {});
      } catch (error) {
        console.error('Failed to load the calendar teacher check:', error);
        setCalendarTeachers({});
      }
    };
    loadAssignmentCheck();
  }, []);

  const fetchUsers = async () => {
    const token = localStorage.getItem('token');
    if (!token) return navigate('/');
    try {
      const config = { headers: { Authorization: `Bearer ${token}` } };
      const res = await axios.get(`${API_URL}/api/users`, config);
      setUsers(res.data);
    } catch (error) {
      console.error(error);
    }
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setIsCreatingUser(true);
    try {
      const token = localStorage.getItem('token');
      const config = { headers: { Authorization: `Bearer ${token}` } };

      const isStudent = newUser.role === 'student';
      const created = await axios.post(`${API_URL}/api/users`, { ...newUser, useSharedPassword: isStudent && newUser.useSharedPassword !== false }, config);
      let note = `✅ ${newUser.role.toUpperCase()} "${newUser.name}" created successfully!`;
      // 📅 Step 33: set up the weekly classes + welcome right away
      if (isStudent && newWeekly.teacherId && created.data?._id) {
        try {
          const out = await saveWeeklyClasses(API_URL, created.data._id, newWeekly, newUser.timezone);
          note += `\n\n${out.message}`;
        } catch (err) {
          note += `\n\n⚠️ The account was created, but the weekly classes were NOT: ${err.response?.data?.message || 'error'}. Set them up from the student's 💳 profile.`;
        }
      }
      alert(note);

      setIsCreateModalOpen(false);
      setNewUser({ name: '', email: '', password: '', role: 'student', whatsappNumber: '', studentGroupId: '', timezone: 'America/New_York', classroomLink: '', useSharedPassword: true });
      setNewWeekly(emptyWeekly());
      fetchUsers();
    } catch (error) {
      console.error('Error creating user:', error);
      alert(error.response?.data?.message || '❌ Failed to create user.');
    } finally {
      setIsCreatingUser(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this user?')) return;
    try {
      const token = localStorage.getItem('token');
      const config = { headers: { Authorization: `Bearer ${token}` } };
      await axios.delete(`${API_URL}/api/users/${id}`, config);
      setUsers(users.filter((user) => user._id !== id));
      alert('User Deleted Successfully');
    } catch (error) {
      alert('Failed to delete user');
    }
  };

  const copyToClipboard = (id) => {
    navigator.clipboard.writeText(id);
    alert('ID Copied!');
  };

  const handleUpdateSubscription = async (e) => {
    e.preventDefault();
    setIsSubUpdating(true);
    try {
      const token = localStorage.getItem('token');
      const config = { headers: { Authorization: `Bearer ${token}` } };
      
      // Build unified payload with PayPal & Scheduling Info
      const payload = {
        status: subStatus,
        totalClassesBought: subTotal,
        classesUsed: subUsed,
        startDate: subStart,
        endDate: subEnd,
        paypal: {
          billingType,
          subscriptionId,
          invoiceId,
          recurringSeriesId,
          billingCycle,
          packagesPaid
        },
        recurringSlots
      };

      await axios.put(`${API_URL}/api/users/${selectedStudent._id}/subscription`, payload, config);
      alert('✅ Subscription, Billing & Schedule updated successfully!');
      setIsWalletOpen(false);
      fetchUsers(); 
    } catch (error) {
      console.error(error);
      alert('❌ Failed to update subscription.');
    } finally {
      setIsSubUpdating(false);
    }
  };

  // ✅ Manual-payment students: mark as paid & start a new 28-day cycle
  const handleManualRenew = async () => {
    const isPackage = billingType === 'class_package';
    if ((selectedStudent.paypal?.billingType || 'none') !== billingType) return alert('Please save the new Billing Type first (Update button), then press Mark as paid.');
    if (!window.confirm(isPackage
      ? `Mark ${selectedStudent.name}'s next package as paid? (Packages paid: ${packagesPaid} → ${packagesPaid + 1})`
      : `Mark ${selectedStudent.name} as paid and start a new cycle from today (length: saved Billing Cycle)? Classes used will reset to 0.`)) return;
    setIsSubUpdating(true);
    try {
      const token = localStorage.getItem('token');
      const config = { headers: { Authorization: `Bearer ${token}` } };
      const res = await axios.post(`${API_URL}/api/paypal/manual-renew/${selectedStudent._id}`, {}, config);
      const sub = res.data.subscription || {};
      if (res.data.packagesPaid) setPackagesPaid(res.data.packagesPaid); // 📦 Step 18
      setSubStatus(sub.status || subStatus);
      setSubUsed(sub.classesUsed || 0);
      setSubStart(sub.startDate ? sub.startDate.split('T')[0] : '');
      setSubEnd(sub.endDate ? sub.endDate.split('T')[0] : '');
      alert(`✅ ${res.data.message}`);
      fetchUsers();
    } catch (error) {
      console.error(error);
      alert('❌ Failed to mark as paid.');
    } finally {
      setIsSubUpdating(false);
    }
  };

  // ⚡ BUTTON 1: Auto-Count Past Classes
  const handleAutoSyncWallet = async () => {
    if (!subEnd) {
      alert('Please select an End Date first so the system knows which period to calculate!');
      return;
    }
    setIsSubUpdating(true);
    try {
      const token = localStorage.getItem('token');
      const config = { headers: { Authorization: `Bearer ${token}` } };
      
      const res = await axios.post(`${API_URL}/api/users/${selectedStudent._id}/sync-wallet`, {
        startDate: subStart || new Date().toISOString().split('T')[0],
        endDate: subEnd,
        totalClassesBought: subTotal,
        resetZero: false
      }, config);

      setSubTotal(res.data.subscription.totalClassesBought);
      setSubUsed(res.data.subscription.classesUsed);
      setSubStatus('active');

      alert(res.data.message);
      fetchUsers();
    } catch (error) {
      console.error(error);
      alert('❌ Failed to auto-sync wallet from calendar.');
    } finally {
      setIsSubUpdating(false);
    }
  };

  // 🔄 BUTTON 2: Reset Completed to 0 (All Upcoming)
  const handleResetCompletedToZero = async () => {
    setIsSubUpdating(true);
    try {
      const token = localStorage.getItem('token');
      const config = { headers: { Authorization: `Bearer ${token}` } };
      
      const res = await axios.post(`${API_URL}/api/users/${selectedStudent._id}/sync-wallet`, {
        startDate: subStart || new Date().toISOString().split('T')[0],
        endDate: subEnd,
        totalClassesBought: subTotal,
        resetZero: true
      }, config);

      setSubTotal(res.data.subscription.totalClassesBought);
      setSubUsed(0);
      setSubStatus('active');

      alert('✅ Reset Successful! Phase 1 (Classes Completed) is now set to 0.');
      fetchUsers();
    } catch (error) {
      console.error(error);
      alert('❌ Failed to reset completed classes.');
    } finally {
      setIsSubUpdating(false);
    }
  };

  // ✨ BUTTON 3: Sync Timezone to Google Calendar
  const handleSyncTimezone = async () => {
    if (!window.confirm(`Are you sure you want to sync all calendar events for this student to: ${selectedStudent.timezone || 'Africa/Cairo'}?`)) return;
    setIsSyncingTZ(true);
    try {
      const token = localStorage.getItem('token');
      const config = { headers: { Authorization: `Bearer ${token}` } };
      
      await axios.post(`${API_URL}/api/schedule/sync-timezone`, { 
        studentId: selectedStudent._id 
      }, config);
      
      alert('✅ All Google Calendar events successfully anchored to student timezone!');
    } catch (error) {
      console.error(error);
      alert('❌ Failed to sync timezone to Google Calendar.');
    } finally {
      setIsSyncingTZ(false);
    }
  };

  const handleSaveAssignments = async () => {
    setIsAssigning(true);
    try {
      const token = localStorage.getItem('token');
      const config = { headers: { Authorization: `Bearer ${token}` } };
      await axios.put(`${API_URL}/api/users/${assignStudent._id}/assign`, {
        assignedTeachers: selectedTeachers
      }, config);
      // 📘 Item 19 A0: the study parts (a part's teacher must still be ticked above, otherwise "any teacher")
      await axios.put(`${API_URL}/api/study-parts/student/${assignStudent._id}`, {
        studyParts: selectedParts.map(e => ({ part: e.part, teacher: e.teacher && selectedTeachers.map(String).includes(String(e.teacher)) ? e.teacher : null }))
      }, config);
      // 📖 Then the current lesson of the parts that were new (the server knows them only now)
      const before = (assignStudent.studyParts || []).map(e => e.part);
      for (const e of selectedParts.filter(p => newLessons[p.part] && !before.includes(p.part))) {
        await axios.put(`${API_URL}/api/lessons/path/student/${assignStudent._id}`, { part: e.part, lesson: newLessons[e.part] }, config);
      }
      alert(`✅ Teacher(s) linked successfully to ${assignStudent.name}!`);
      setIsAssignModalOpen(false);
      fetchUsers();
    } catch (error) {
      console.error(error);
      alert('❌ Failed to update assigned teachers.');
    } finally {
      setIsAssigning(false);
    }
  };

  const toggleTeacherSelection = (teacherId) => {
    if (selectedTeachers.includes(teacherId)) {
      setSelectedTeachers(selectedTeachers.filter(id => id !== teacherId));
    } else {
      setSelectedTeachers([...selectedTeachers, teacherId]);
    }
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    setIsEditing(true);
    try {
      const token = localStorage.getItem('token');
      const config = { headers: { Authorization: `Bearer ${token}` } };
      const saved = await axios.put(`${API_URL}/api/users/${editForm._id}`, editForm, config);
      const calNote = saved?.data?.calendarNote ? `\n\n${saved.data.calendarNote}` : ''; // ✏️ Row 56: classes renamed in Google Calendar
      alert((editForm.useSharedPassword || (editForm.password || '').trim() ? '✅ Profile updated and password changed!' : '✅ Profile updated successfully!') + calNote);
      setIsEditModalOpen(false);
      fetchUsers();
    } catch (error) {
      console.error(error);
      alert(`❌ Failed to update profile. ${error?.response?.data?.message || ''}`.trim());
    } finally {
      setIsEditing(false);
    }
  };

  const handleAddRecurringSlot = () => {
    if (!newSlotStart || !newSlotEnd) return alert("Please select start and end times");
    setRecurringSlots([...recurringSlots, { dayOfWeek: newSlotDay, startTime: newSlotStart, endTime: newSlotEnd }]);
    setNewSlotStart('');
    setNewSlotEnd('');
  };

  const handleRemoveRecurringSlot = (index) => {
    const updated = [...recurringSlots];
    updated.splice(index, 1);
    setRecurringSlots(updated);
  };

  // ==========================================
  // ⏸️ STUDENT PAUSE (Step 3)
  // ==========================================
  const pauseRequest = async (method, path, body) => {
    const token = localStorage.getItem('token');
    const config = { headers: { Authorization: `Bearer ${token}` } };
    const url = `${API_URL}/api/users/${selectedStudent._id}${path}`;
    const res = method === 'get' ? await axios.get(url, config) : await axios.post(url, body || {}, config);
    if (res.data.user) setSelectedStudent(res.data.user);
    return res.data;
  };

  // ⏸️ Step 30: return = exact date, month only (1st of that month) or not known
  const pauseUntilLabel = () => pauseReturnMode === 'none' ? 'return not known yet' : pauseReturnMode === 'month' ? `back in ${pauseReturnMonth}` : `until ${pauseReturnDate}`;
  const handleSavePause = async () => {
    if (pauseReturnMode === 'date' && !pauseReturnDate) return alert('Please choose a return date.');
    if (pauseReturnMode === 'month' && !pauseReturnMonth) return alert('Please choose the return month.');
    const label = pauseKind === 'full' ? 'FULL PAUSE (subscription stops, cycle saved)' : 'AWAY (subscription continues, all reminders muted)';
    const isUpdate = !!selectedStudent.pause?.kind;
    const startsLater = !selectedStudent.pause?.kind && pauseStartDate && pauseStartDate > todayLocal(); // 📅 Item 15
    // ⏸️ Item 24 (12 Dec): a Full pause removes the classes by itself, so the confirm box says so
    const fullWarn = pauseKind !== 'full' ? '' : startsLater
      ? ' On that day ALL their future classes come off Google Calendar (weekly series stopped, classes shared with another student kept), and the teacher(s) + the student group get a WhatsApp message.'
      : ' ALL their future classes come off Google Calendar now (weekly series stopped, classes shared with another student kept), and the teacher(s) + the student group get a WhatsApp message in 1 minute. ↩️ You can undo it for 10 minutes.';
    if (!window.confirm(`${isUpdate ? 'Update / extend' : 'Save'} ${label} for ${selectedStudent.name}, ${startsLater ? `from ${pauseStartDate} ` : ''}${pauseUntilLabel()}?${startsLater ? ' Nothing changes until that day; it starts by itself then.' : ''}${fullWarn}${pauseKind === 'away' ? ' The teachers of the upcoming classes will get a WhatsApp message.' : ''}`)) return;
    setIsPauseBusy(true);
    try {
      const data = await pauseRequest('post', '/pause', { kind: pauseKind, returnMode: pauseReturnMode, returnDate: pauseReturnDate, returnMonth: pauseReturnMonth, startDate: selectedStudent.pause?.kind ? '' : pauseStartDate });
      setPauseClasses(null);
      setAwayClasses(null); // 🎒 Item 12
      if (data.user?.subscription?.status) setSubStatus(data.user.subscription.status); // keep the form below in sync (Paused)
      alert(data.message);
      fetchUsers();
    } catch (error) {
      alert(error.response?.data?.message || '❌ Failed to save the pause.');
    } finally {
      setIsPauseBusy(false);
    }
  };

  const handleLoadPauseClasses = async () => {
    setIsPauseBusy(true);
    try {
      const data = await pauseRequest('get', '/pause/classes');
      setPauseClasses(data.classes || []);
    } catch (error) {
      alert(error.response?.data?.message || '❌ Failed to load the classes.');
    } finally {
      setIsPauseBusy(false);
    }
  };

  const handleRemovePauseClasses = async () => {
    if (!pauseClasses || !pauseClasses.length) return;
    const toRemove = pauseClasses.filter(c => !c.shared).length;
    if (!toRemove) return alert('These classes are shared with another student, so they are kept.');
    if (!window.confirm(`Remove ALL ${toRemove} future class(es) of ${selectedStudent.name} from Google Calendar? Weekly series are stopped; a new time is booked when they come back. This cannot be undone automatically.\n\nTheir teacher(s) and the student group will get a WhatsApp message that the classes are paused.`)) return;
    setIsPauseBusy(true);
    try {
      const data = await pauseRequest('post', '/pause/remove-classes', { eventIds: pauseClasses.map(c => c.id) });
      setPauseClasses(null);
      alert(data.message);
    } catch (error) {
      alert(error.response?.data?.message || '❌ Failed to remove the classes.');
    } finally {
      setIsPauseBusy(false);
    }
  };

  // 🎒 Item 12 (7 Dec): Away → the makeup bank. Every class is ticked; the admin unticks the ones to keep.
  const handleLoadAwayClasses = async () => {
    setIsPauseBusy(true);
    try {
      const data = await pauseRequest('get', '/pause/away-classes');
      const list = data.classes || [];
      setAwayClasses(list);
      setAwayTicked(list.filter(c => !c.shared).map(c => c.id));
    } catch (error) {
      alert(error.response?.data?.message || '❌ Failed to load the classes.');
    } finally {
      setIsPauseBusy(false);
    }
  };

  const toggleAwayTick = (id) => setAwayTicked(awayTicked.includes(id) ? awayTicked.filter(x => x !== id) : [...awayTicked, id]);

  const handleMoveAwayToBank = async () => {
    if (!awayTicked.length) return alert('Tick at least one class.');
    if (!window.confirm(`Move ${awayTicked.length} class(es) of ${selectedStudent.name} to the makeup bank?

Each class comes off Google Calendar (only that class: the weekly time goes on after the return) and becomes one makeup with the same teacher, lasting 90 days from the return date.

Their teacher(s) and the student group will get a WhatsApp message. You can undo this for 10 minutes.`)) return;
    setIsPauseBusy(true);
    try {
      const data = await pauseRequest('post', '/pause/away-to-bank', { eventIds: awayTicked });
      setAwayClasses(null);
      setAwayTicked([]);
      alert(data.message);
      fetchUsers();
    } catch (error) {
      alert(error.response?.data?.message || '❌ Failed to move the classes.');
    } finally {
      setIsPauseBusy(false);
    }
  };

  // 📅 Item 15 (7 Dec): today's date on this computer (YYYY-MM-DD), and cancelling a planned pause
  const todayLocal = () => new Date().toLocaleDateString('en-CA');
  const handleCancelPlanned = async () => {
    if (!window.confirm(`Cancel the planned pause of ${selectedStudent.name}? Classes already removed or moved to the makeup bank stay as they are.`)) return;
    setIsPauseBusy(true);
    try {
      const data = await pauseRequest('post', '/pause/cancel-planned');
      setPauseClasses(null);
      setAwayClasses(null);
      setPauseStartDate(todayLocal());
      alert(data.message);
      fetchUsers();
    } catch (error) {
      alert(error.response?.data?.message || '❌ Failed to cancel the planned pause.');
    } finally {
      setIsPauseBusy(false);
    }
  };

  const handleReactivate = async () => {
    if (!window.confirm(`Reactivate ${selectedStudent.name}? Reminders will start again${selectedStudent.pause?.kind === 'full' ? ' and the saved cycle resumes from today' : ''}.`)) return;
    setIsPauseBusy(true);
    try {
      const data = await pauseRequest('post', '/reactivate');
      setPauseClasses(null);
      setAwayClasses(null); // 🎒 Item 12
      if (data.user?.subscription) {
        const sub = data.user.subscription;
        setSubStatus(sub.status || subStatus);
        setSubUsed(sub.classesUsed || 0);
        setSubTotal(sub.totalClassesBought || 0);
        setSubStart(sub.startDate ? sub.startDate.split('T')[0] : '');
        setSubEnd(sub.endDate ? sub.endDate.split('T')[0] : '');
      }
      alert(data.message);
      fetchUsers();
    } catch (error) {
      alert(error.response?.data?.message || '❌ Failed to reactivate.');
    } finally {
      setIsPauseBusy(false);
    }
  };

  // ⏸️ Step 30: the return choice (exact date / month only / not known) and how a saved return is shown
  const pauseReturnPicker = () => (
    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
      <select value={pauseReturnMode} onChange={(e) => setPauseReturnMode(e.target.value)} style={{ flex: '1 1 130px', padding: '8px', borderRadius: '4px', border: '1px solid #ccc' }}>
        <option value="date">Exact date</option>
        <option value="month">Month only</option>
        <option value="none">Not known yet</option>
      </select>
      {pauseReturnMode === 'date' && <input type="date" value={pauseReturnDate} onChange={(e) => setPauseReturnDate(e.target.value)} style={{ flex: '1 1 140px', padding: '8px', borderRadius: '4px', border: '1px solid #ccc', boxSizing: 'border-box' }} />}
      {pauseReturnMode === 'month' && <input type="month" value={pauseReturnMonth} onChange={(e) => setPauseReturnMonth(e.target.value)} style={{ flex: '1 1 140px', padding: '8px', borderRadius: '4px', border: '1px solid #ccc', boxSizing: 'border-box' }} />}
    </div>
  );
  // 🎒 Item 12 / 📅 Item 15: the class lists (Full: remove; Away: makeup bank), for a running or a planned pause
  const pauseClassLists = (kind) => (
    <>
                  {kind === 'full' && (
                    <div style={{ marginBottom: '10px' }}>
                      {pauseClasses === null ? (
                        <button type="button" onClick={handleLoadPauseClasses} disabled={isPauseBusy} style={{ width: '100%', padding: '10px', backgroundColor: '#e67e22', color: 'white', border: 'none', borderRadius: '5px', cursor: isPauseBusy ? 'not-allowed' : 'pointer', fontWeight: 'bold' }}>
                          🔎 Show ALL future classes to remove (a new time is booked when they are back)
                        </button>
                      ) : pauseClasses.length === 0 ? (
                        <p style={{ fontSize: '13px', color: '#636e72', margin: 0 }}>✅ No future classes found in Google Calendar for this student.</p>
                      ) : (
                        <div>
                          <div style={{ maxHeight: '150px', overflowY: 'auto', backgroundColor: 'white', border: '1px solid #ddd', borderRadius: '5px', padding: '8px', marginBottom: '8px', fontSize: '13px' }}>
                            {pauseClasses.map(c => (
                              <div key={c.id} style={{ color: c.shared ? '#b2bec3' : 'inherit' }}>📅 {new Date(c.startTime).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}: {c.title}{c.shared ? ' (shared with another student: kept)' : ''}{c.seriesId && !c.shared ? ' 🔁' : ''}</div>
                            ))}
                          </div>
                          <button type="button" onClick={handleRemovePauseClasses} disabled={isPauseBusy} style={{ width: '100%', padding: '10px', backgroundColor: '#c0392b', color: 'white', border: 'none', borderRadius: '5px', cursor: isPauseBusy ? 'not-allowed' : 'pointer', fontWeight: 'bold' }}>
                            🗑️ Remove {pauseClasses.filter(c => !c.shared).length} future class(es){pauseClasses.some(c => c.seriesId && !c.shared) ? ' and stop the weekly series 🔁' : ''}
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* 🎒 Item 12 (7 Dec): Away → the makeup bank (every class ticked; untick the ones to keep) */}
                  {kind === 'away' && (
                    <div style={{ marginBottom: '10px' }}>
                      {awayClasses === null ? (
                        <button type="button" onClick={handleLoadAwayClasses} disabled={isPauseBusy} style={{ width: '100%', padding: '10px', backgroundColor: '#e67e22', color: 'white', border: 'none', borderRadius: '5px', cursor: isPauseBusy ? 'not-allowed' : 'pointer', fontWeight: 'bold' }}>
                          🎒 Move away classes to the makeup bank
                        </button>
                      ) : awayClasses.length === 0 ? (
                        <p style={{ fontSize: '13px', color: '#636e72', margin: 0 }}>✅ No classes found in Google Calendar for this student until the return date.</p>
                      ) : (
                        <div>
                          <div style={{ fontSize: '12px', color: '#636e72', marginBottom: '4px' }}>Untick any class to keep on the calendar. Each ticked class becomes one makeup (90 days from the return date).</div>
                          <div style={{ maxHeight: '170px', overflowY: 'auto', backgroundColor: 'white', border: '1px solid #ddd', borderRadius: '5px', padding: '8px', marginBottom: '8px', fontSize: '13px' }}>
                            {awayClasses.map(c => (
                              <label key={c.id} style={{ display: 'block', color: c.shared ? '#b2bec3' : 'inherit', cursor: c.shared ? 'default' : 'pointer' }}>
                                <input type="checkbox" checked={!c.shared && awayTicked.includes(c.id)} disabled={c.shared || isPauseBusy} onChange={() => toggleAwayTick(c.id)} style={{ marginRight: '6px' }} />
                                📅 {new Date(c.startTime).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}: {c.title}{c.shared ? ' (shared with another student: kept)' : ''}
                              </label>
                            ))}
                          </div>
                          <button type="button" onClick={handleMoveAwayToBank} disabled={isPauseBusy || !awayTicked.length} style={{ width: '100%', padding: '10px', backgroundColor: '#d35400', color: 'white', border: 'none', borderRadius: '5px', cursor: isPauseBusy || !awayTicked.length ? 'not-allowed' : 'pointer', fontWeight: 'bold' }}>
                            🎒 Move {awayTicked.length} class(es) to the makeup bank
                          </button>
                          <button type="button" onClick={() => { setAwayClasses(null); setAwayTicked([]); }} disabled={isPauseBusy} style={{ width: '100%', marginTop: '6px', padding: '8px', backgroundColor: '#b2bec3', color: '#2d3436', border: 'none', borderRadius: '5px', cursor: 'pointer', fontWeight: 'bold' }}>
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  )}
    </>
  );

  const pauseUntilShown = (p) => {
    if (!p || !p.returnDate || p.returnPrecision === 'none') return 'return not known yet';
    return p.returnPrecision === 'month'
      ? new Date(p.returnDate).toLocaleDateString(undefined, { timeZone: 'UTC', month: 'long', year: 'numeric' })
      : new Date(p.returnDate).toLocaleDateString(undefined, { timeZone: 'UTC', dateStyle: 'medium' });
  };

  const openWallet = (student) => {
    setSelectedStudent(student);
    const sp = student.pause?.kind ? student.pause : (student.plannedPause?.kind ? student.plannedPause : null); // 📅 Item 15: or the planned pause
    setPauseKind(sp?.kind || 'full');
    setPauseReturnDate(sp?.returnDate ? sp.returnDate.split('T')[0] : '');
    setPauseReturnMonth(sp?.returnDate ? sp.returnDate.slice(0, 7) : ''); // ⏸️ Step 30
    setPauseReturnMode(sp?.kind ? (sp.returnPrecision === 'month' ? 'month' : (!sp.returnDate || sp.returnPrecision === 'none') ? 'none' : 'date') : 'date');
    setPauseStartDate(!student.pause?.kind && student.plannedPause?.startDate ? student.plannedPause.startDate.split('T')[0] : new Date().toLocaleDateString('en-CA')); // 📅 Item 15
    setPauseClasses(null);
    setAwayClasses(null); // 🎒 Item 12
    
    // Legacy fields
    setSubStatus(student.subscription?.status || 'none');
    setSubTotal(student.subscription?.totalClassesBought || 0);
    setSubUsed(student.subscription?.classesUsed || 0);
    setSubStart(student.subscription?.startDate ? student.subscription.startDate.split('T')[0] : '');
    setSubEnd(student.subscription?.endDate ? student.subscription.endDate.split('T')[0] : '');
    
    // PayPal fields
    setBillingType(student.paypal?.billingType || 'none');
    setSubscriptionId(student.paypal?.subscriptionId || '');
    setInvoiceId(student.paypal?.invoiceId || '');
    setRecurringSeriesId(student.paypal?.recurringSeriesId || '');
    setBillingCycle(student.paypal?.billingCycle || 'monthly');
    setPackagesPaid(student.paypal?.packagesPaid || 1);

    // Scheduling Fields
    setRecurringSlots(student.recurringSlots || []);
    
    setIsWalletOpen(true);
    loadClassChanges(student._id);
    loadCycle(student._id);
    loadProfileClasses(student._id);
  };

  // 🔙 Item 39 (18 Dec): /users?open=<student id> (from the Returning students page) opens that student's profile once
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('open');
    if (!id || !users.length) return;
    const student = users.find((u) => String(u._id) === id);
    window.history.replaceState(null, '', window.location.pathname);
    if (student) openWallet(student);
  }, [users]); // eslint-disable-line react-hooks/exhaustive-deps

  // 📅 The classes this student already has (next 30 days, same source as the Manage window)
  const loadProfileClasses = async (studentId) => {
    setProfileClasses(null);
    try {
      const token = localStorage.getItem('token');
      const res = await axios.get(`${API_URL}/api/schedule/admin/student/${studentId}/manage`, { headers: { Authorization: `Bearer ${token}` } });
      setProfileClasses(res.data.classes || []);
    } catch (error) {
      console.error('Failed to load the student classes:', error);
      setProfileClasses([]);
    }
  };

  // 🔄 Step 17: classes done / remaining from the PayPal date + calendar pattern
  const loadCycle = async (studentId) => {
    setCycleInfo(null);
    try {
      const token = localStorage.getItem('token');
      const res = await axios.get(`${API_URL}/api/users/${studentId}/cycle`, { headers: { Authorization: `Bearer ${token}` } });
      setCycleInfo(res.data);
    } catch (error) {
      console.error('Failed to load cycle:', error);
      setCycleInfo({ mode: 'error', flags: ['Could not load the calculated cycle.'] });
    }
  };

  // 📜 Step 7: every postpone / move / cancel / makeup booking of this student
  const loadClassChanges = async (studentId) => {
    setClassChanges(null);
    try {
      const token = localStorage.getItem('token');
      const res = await axios.get(`${API_URL}/api/users/${studentId}/class-changes`, { headers: { Authorization: `Bearer ${token}` } });
      setClassChanges(res.data || []);
    } catch (error) {
      console.error('Failed to load class changes:', error);
      setClassChanges([]);
    }
  };

  const openAssignModal = (student) => {
    setAssignStudent(student);
    setSelectedTeachers(student.assignedTeachers || []);
    // 📘 Item 19 A0: saved parts, or a suggestion from the last monthly report (saved only when the admin presses Save)
    const saved = (student.studyParts || []).map(e => ({ part: e.part, teacher: e.teacher?._id || e.teacher || null }));
    const suggestion = saved.length ? [] : suggestFromReport(student, partList);
    setSelectedParts(saved.length ? saved : suggestion);
    setPartsSuggested(!saved.length && suggestion.length > 0);
    setNewLessons({});
    setIsAssignModalOpen(true);
  };

  // 🔐 Item 47 step 12a
  const makeTemp = async () => {
    if (!window.confirm(`Make a new temporary password for ${editForm.name}?\n\nThe old password stops working now. At the next login they choose their own.`)) return;
    const send = window.confirm('Send it to their WhatsApp group too?\n\nOK = send it · Cancel = only show it to me');
    try {
      const { data } = await axios.post(`${API_URL}/api/passwords/${editForm._id}/temporary`, { send }, { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
      setTempFor({ id: editForm._id, password: data.password, text: data.sent ? 'Sent to their WhatsApp group.' : `Shown only here, only now${send ? ` (NOT sent: ${data.why})` : ''}. Give it to ${data.name} yourself.` });
      setEditForm((x) => ({ ...x, passwordKind: 'temp' }));
    } catch (err) { setTempFor({ id: editForm._id, password: '', text: `❌ ${err.response?.data?.message || 'No answer. Please try again.'}` }); }
  };

  // 🔗 Row 60 (31 Dec): forgot password → a one-click login link (once, 48 hours); they choose a new password on it
  const makeLink = async () => {
    if (!window.confirm(`Make a login link for ${editForm.name}?\n\nThey tap it, choose a new password, and they are in. It works once, for 48 hours. An older link stops working.`)) return;
    const send = window.confirm('Send it to their WhatsApp group too?\n\nOK = send it · Cancel = only show it to me');
    try {
      const { data } = await axios.post(`${API_URL}/api/passwords/${editForm._id}/link`, { send }, { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
      setLinkFor({ id: editForm._id, url: data.url, backupUrl: data.backupUrl, text: data.sent ? 'Sent to their WhatsApp group.' : `Shown only here, only now${send ? ` (NOT sent: ${data.why})` : ''}. Copy it and send it to ${data.name} yourself.` });
    } catch (err) { setLinkFor({ id: editForm._id, url: '', text: `❌ ${err.response?.data?.message || 'No answer. Please try again.'}` }); }
  };

  const openEditModal = (user) => {
    setTempFor(null);
    setLinkFor(null);
    setEditForm({
      _id: user._id,
      name: user.name || '',
      email: user.email || '',
      role: user.role || 'student',
      studentGroupId: user.studentGroupId || '',
      teacherGroupId: user.teacherGroupId || '',
      hourlyRate: user.hourlyRate || 3.0,
      zoomLink: user.zoomLink || '', // 🆔 Step 21: the teacher's Zoom room
      zoomMeetingId: user.zoomMeetingId || '',
      zoomPasscode: user.zoomPasscode || '',
      classroomLink: user.classroomLink || '', // 📅 Step 33
      personalEmail: user.personalEmail || '', // 📧 Item 38: the family's real email (newsletter), not the login
      gender: user.gender || '', // 🎁 W2: female / male, and whether this teacher is offered for free trials
      trialsOpen: !!user.trialsOpen,
      isReviewer: !!user.isReviewer, // 🔎 Item 47 step 1
      passwordKind: user.passwordKind || '', // 🔐 Item 47 step 12a (only shown; the server decides)
      password: '', // 🔐 empty = keep the current password
      useSharedPassword: false,
      timezone: user.timezone || 'Africa/Cairo' // ✨ Added timezone to edit
    });
    setIsEditModalOpen(true);
  };

  const allTeachers = users.filter(u => u.role === 'teacher');

  // 🧑‍🏫 Step 5: assigned teachers vs. teachers on this month's calendar
  const assignedTeachersOf = (student) => (student.assignedTeachers || [])
    .map(id => allTeachers.find(t => t._id === (id?._id || id)))
    .filter(Boolean);
  const calendarOnlyTeachersOf = (student) => ((calendarTeachers || {})[student._id] || [])
    .filter(c => !assignedTeachersOf(student).some(a => a._id === c.id));
  // Studying students (active / paused subscription, or classes on the calendar this month) with no teacher assigned
  const unassignedStudents = users.filter(u => u.role === 'student' && assignedTeachersOf(u).length === 0 &&
    (['active', 'paused'].includes(u.subscription?.status) || ((calendarTeachers || {})[u._id] || []).length > 0));
  const unassignedIds = new Set(unassignedStudents.map(u => u._id));
  const mismatchCount = calendarTeachers ? users.filter(u => u.role === 'student' && assignedTeachersOf(u).length > 0 && calendarOnlyTeachersOf(u).length > 0).length : 0;

  // 📘 Item 19 A0: studying students with no study parts yet
  const noPartsStudents = users.filter(u => u.role === 'student' && !(u.studyParts || []).length &&
    (['active', 'paused'].includes(u.subscription?.status) || ((calendarTeachers || {})[u._id] || []).length > 0));
  const noPartsIds = new Set(noPartsStudents.map(u => u._id));

  const filteredUsers = users
    .filter((user) => {
      if (showUnassignedOnly) return unassignedIds.has(user._id);
      if (showNoPartsOnly) return noPartsIds.has(user._id);
      const matchesRole = roleFilter === 'ALL' || user.role?.toLowerCase() === roleFilter.toLowerCase();
      const matchesSearch = (user.name || '').toLowerCase().includes(searchTerm.toLowerCase()) || (user.email || '').toLowerCase().includes(searchTerm.toLowerCase());
      return matchesRole && matchesSearch;
    })
    .sort((a, b) => (a.name || '').localeCompare(b.name || ''));

  return (
    <div className="dashboard-container" style={{ maxWidth: '1100px', margin: '0 auto' }}>
      
      {/* HEADER & BACK BUTTON */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '25px' }}>
        <button 
          onClick={() => navigate('/admin')} 
          style={{ padding: '8px 16px', backgroundColor: '#636e72', color: 'white', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold' }}>
          ← Back to Dashboard
        </button>

        <button 
          onClick={() => setIsCreateModalOpen(true)}
          style={{ padding: '10px 20px', backgroundColor: '#00b894', color: 'white', border: 'none', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold', fontSize: '15px', boxShadow: '0 4px 12px rgba(0,184,148,0.3)' }}>
          ➕ Create New User
        </button>
      </div>

      <h1 style={{ margin: '0 0 20px 0', color: '#2d3436' }}>📋 User Management Database</h1>

      {/* 🔍 SEARCH AND ROLE FILTER BAR */}
      <div style={{ backgroundColor: '#fff', padding: '20px', borderRadius: '12px', boxShadow: '0 4px 15px rgba(0,0,0,0.04)', marginBottom: '25px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '15px' }}>
        
        {/* ROLE TABS */}
        <div style={{ display: 'flex', gap: '10px' }}>
          {['ALL', 'STUDENT', 'TEACHER', 'ADMIN'].map((role) => (
            <button
              key={role}
              onClick={() => setRoleFilter(role)}
              style={{
                padding: '8px 16px',
                borderRadius: '20px',
                border: 'none',
                fontWeight: 'bold',
                cursor: 'pointer',
                backgroundColor: roleFilter === role ? '#0984e3' : '#f1f2f6',
                color: roleFilter === role ? 'white' : '#636e72',
                transition: 'all 0.2s'
              }}>
              {role} {role !== 'ALL' && `(${users.filter(u => u.role?.toLowerCase() === role.toLowerCase()).length})`}
            </button>
          ))}
        </div>

        {/* SEARCH INPUT */}
        <input 
          type="text" 
          placeholder="🔍 Search name or email..." 
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          style={{ padding: '8px 15px', borderRadius: '6px', border: '1px solid #dfe6e9', width: '250px' }}
        />
      </div>

      {/* 🧑‍🏫 STEP 5: ASSIGNMENT SUMMARY BAR (click = show only unassigned students) */}
      <div
        onClick={() => { if (unassignedStudents.length > 0) { setShowNoPartsOnly(false); setShowUnassignedOnly(!showUnassignedOnly); } }}
        style={{ backgroundColor: unassignedStudents.length > 0 ? '#fdecea' : '#eafaf1', border: unassignedStudents.length > 0 ? '1px solid #ff7675' : '1px solid #2ecc71', color: unassignedStudents.length > 0 ? '#c0392b' : '#1e8449', padding: '12px 18px', borderRadius: '10px', marginBottom: '20px', fontWeight: 'bold', cursor: unassignedStudents.length > 0 ? 'pointer' : 'default', display: 'flex', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
        <span>
          {unassignedStudents.length > 0 ? `⚠️ ${unassignedStudents.length} student${unassignedStudents.length === 1 ? '' : 's'} not assigned` : '✅ All students assigned'}
          {mismatchCount > 0 && <span style={{ color: '#d35400' }}> · ⚠️ {mismatchCount} with a different teacher on the calendar</span>}
        </span>
        <span style={{ fontSize: '12px', fontWeight: 'normal' }}>
          {calendarTeachers === null ? 'Checking the calendar...' : (unassignedStudents.length > 0 ? (showUnassignedOnly ? 'Showing only unassigned · click to show everyone' : 'Click to show them') : '')}
        </span>
      </div>

      {/* 📘 ITEM 19 A0: STUDY PARTS SUMMARY BAR (click = show only students with no parts) */}
      {noPartsStudents.length > 0 && (
        <div
          onClick={() => { setShowUnassignedOnly(false); setShowNoPartsOnly(!showNoPartsOnly); }}
          style={{ backgroundColor: '#fff8e1', border: '1px solid #f6c344', color: '#9a6b00', padding: '12px 18px', borderRadius: '10px', marginBottom: '20px', fontWeight: 'bold', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
          <span>📘 {noPartsStudents.length} student{noPartsStudents.length === 1 ? '' : 's'} with no study parts yet</span>
          <span style={{ fontSize: '12px', fontWeight: 'normal' }}>{showNoPartsOnly ? 'Showing only them · click to show everyone' : 'Click to show them, then use 🧑‍🏫 Assign'}</span>
        </div>
      )}

      {/* 📊 USERS TABLE */}
      <div style={{ backgroundColor: 'white', borderRadius: '12px', boxShadow: '0 5px 15px rgba(0,0,0,0.04)', overflow: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
          <thead>
            <tr style={{ backgroundColor: '#2d3436', color: 'white' }}>
              <th style={{ padding: '14px', fontSize: '14px' }}>Name (A-Z)</th>
              <th style={{ padding: '14px', fontSize: '14px' }}>Role</th>
              <th style={{ padding: '14px', fontSize: '14px' }}>Email</th>
              <th style={{ padding: '14px', fontSize: '14px' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredUsers.length === 0 ? (
              <tr>
                <td colSpan="4" style={{ padding: '20px', textAlign: 'center', color: '#b2bec3', fontStyle: 'italic' }}>No users found.</td>
              </tr>
            ) : (
              filteredUsers.map((user) => {
                const activeMakeups = user.makeupBank ? user.makeupBank.filter(m => !m.isUsed && new Date(m.expirationDate) > new Date()).length : 0;
                return (
                <tr key={user._id} style={{ borderBottom: '1px solid #f1f2f6' }}>
                  <td style={{ padding: '14px' }}>
                    <strong>{user.name}</strong>
                    {user.role === 'student' && activeMakeups > 0 && (
                      <span style={{ marginLeft: '10px', backgroundColor: '#2ecc71', color: 'white', padding: '2px 6px', borderRadius: '10px', fontSize: '11px' }}>
                        {activeMakeups} Makeups
                      </span>
                    )}
                    {/* 🧑‍🏫 Step 5: who teaches this student */}
                    {user.role === 'student' && (() => {
                      const assigned = assignedTeachersOf(user);
                      const calendarOnly = calendarOnlyTeachersOf(user);
                      return (
                        <div style={{ fontSize: '12px', marginTop: '4px' }}>
                          {assigned.length > 0
                            ? <span style={{ color: '#636e72' }}>👨‍🏫 {assigned.map(t => t.name).join(', ')}</span>
                            : <span style={{ color: '#d63031', fontWeight: 'bold' }}>⚠️ No teacher</span>}
                          {calendarOnly.length > 0 && (
                            <span style={{ color: '#d35400', fontWeight: 'bold' }}> · ⚠️ Calendar: {calendarOnly.map(c => c.name).join(', ')}</span>
                          )}
                        </div>
                      );
                    })()}
                  </td>
                  <td style={{ padding: '14px' }}>
                    <span style={{
                      padding: '4px 12px',
                      borderRadius: '12px',
                      fontSize: '11px',
                      fontWeight: 'bold',
                      color: 'white',
                      backgroundColor: user.role === 'admin' ? '#d63031' : user.role === 'teacher' ? '#0984e3' : '#00b894'
                    }}>
                      {user.role ? user.role.toUpperCase() : 'STUDENT'}
                    </span>
                  </td>
                  <td style={{ padding: '14px', color: '#636e72' }}>{user.email}</td>
                  <td style={{ padding: '14px', display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <button onClick={() => copyToClipboard(user._id)} className="btn-grey" style={{ fontSize: '12px', padding: '5px 10px' }}>Copy ID</button>
                    <button onClick={() => openEditModal(user)} style={{ fontSize: '12px', padding: '5px 10px', backgroundColor: '#3498db', color: 'white', border: 'none', borderRadius: '5px', cursor: 'pointer' }}>✏️ Edit</button>
                    {user.role === 'student' && (
                      <>
                        <button onClick={() => openAssignModal(user)} style={{ fontSize: '12px', padding: '5px 10px', backgroundColor: '#9b59b6', color: 'white', border: 'none', borderRadius: '5px', cursor: 'pointer' }}>🧑‍🏫 Assign</button>
                        <button onClick={() => openWallet(user)} style={{ fontSize: '12px', padding: '5px 10px', backgroundColor: '#f39c12', color: 'white', border: 'none', borderRadius: '5px', cursor: 'pointer' }}>💳 Wallet & Sync</button>
                        <button onClick={() => setManageStudentId(user._id)} title="Change a class time, cancel, add credits, book makeups / extra classes" style={{ fontSize: '12px', padding: '5px 10px', backgroundColor: '#0984e3', color: 'white', border: 'none', borderRadius: '5px', cursor: 'pointer' }}>🛠️ Manage</button>
                      </>
                    )}
                    <button onClick={() => handleDelete(user._id)} className="role-admin" style={{ fontSize: '12px', padding: '5px 10px', border: 'none', cursor: 'pointer', color: 'white', borderRadius: '5px' }}>Delete</button>
                  </td>
                </tr>
              )})
            )}
          </tbody>
        </table>
      </div>

      {/* ➕ CREATE USER MODAL */}
      {isCreateModalOpen && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '20px' }}>
          <div style={{ backgroundColor: 'white', padding: '30px', borderRadius: '15px', width: '450px', color: '#2d3436' }}>
            <h2 style={{ margin: '0 0 20px 0' }}>➕ Create New User Account</h2>

            <form onSubmit={handleCreateUser} style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
              <div>
                <label style={{ fontWeight: 'bold', fontSize: '13px' }}>Full Name:</label>
                <input type="text" required value={newUser.name} onChange={(e) => setNewUser({ ...newUser, name: e.target.value })} style={{ width: '100%', padding: '8px', borderRadius: '4px', border: '1px solid #dfe6e9', marginTop: '4px', boxSizing: 'border-box' }} />
              </div>

              <div>
                <label style={{ fontWeight: 'bold', fontSize: '13px' }}>Email Address:</label>
                <input type="email" required value={newUser.email} onChange={(e) => setNewUser({ ...newUser, email: e.target.value })} style={{ width: '100%', padding: '8px', borderRadius: '4px', border: '1px solid #dfe6e9', marginTop: '4px', boxSizing: 'border-box' }} />
              </div>

              <div>
                <label style={{ fontWeight: 'bold', fontSize: '13px' }}>Password:</label>
                {newUser.role === 'student' && (
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', margin: '4px 0', cursor: 'pointer' }}>
                    <input type="checkbox" checked={newUser.useSharedPassword !== false} onChange={(e) => setNewUser({ ...newUser, useSharedPassword: e.target.checked })} /> Use the shared student password (sent in the welcome message)
                  </label>
                )}
                {!(newUser.role === 'student' && newUser.useSharedPassword !== false) && (
                  <input type="password" required value={newUser.password} onChange={(e) => setNewUser({ ...newUser, password: e.target.value })} style={{ width: '100%', padding: '8px', borderRadius: '4px', border: '1px solid #dfe6e9', marginTop: '4px', boxSizing: 'border-box' }} />
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ fontWeight: 'bold', fontSize: '13px' }}>User Role:</label>
                  <select value={newUser.role} onChange={(e) => setNewUser({ ...newUser, role: e.target.value })} style={{ width: '100%', padding: '8px', borderRadius: '4px', border: '1px solid #dfe6e9', marginTop: '4px', boxSizing: 'border-box' }}>
                    <option value="student">Student</option>
                    <option value="teacher">Teacher</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
                
                {/* ✨ NEW: Timezone Dropdown on Create */}
                <div>
                  <label style={{ fontWeight: 'bold', fontSize: '13px' }}>Timezone:</label>
                  <select value={newUser.timezone} onChange={(e) => setNewUser({ ...newUser, timezone: e.target.value })} style={{ width: '100%', padding: '8px', borderRadius: '4px', border: '1px solid #dfe6e9', marginTop: '4px', boxSizing: 'border-box' }}>
                    {commonTimezones.map(tz => (
                      <option key={tz.value} value={tz.value}>{tz.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label style={{ fontWeight: 'bold', fontSize: '13px' }}>WhatsApp Number / JID (Optional):</label>
                <input type="text" placeholder="e.g. 201012345678" value={newUser.whatsappNumber} onChange={(e) => setNewUser({ ...newUser, whatsappNumber: e.target.value })} style={{ width: '100%', padding: '8px', borderRadius: '4px', border: '1px solid #dfe6e9', marginTop: '4px', boxSizing: 'border-box' }} />
              </div>

              {newUser.role === 'student' && (
                <div>
                  <label style={{ fontWeight: 'bold', fontSize: '13px' }}>Student WhatsApp group link:</label>
                  <input type="text" placeholder="https://chat.whatsapp.com/..." value={newUser.studentGroupId} onChange={(e) => setNewUser({ ...newUser, studentGroupId: e.target.value })} style={{ width: '100%', padding: '8px', borderRadius: '4px', border: '1px solid #dfe6e9', marginTop: '4px', boxSizing: 'border-box' }} />
                  {/* 📅 Step 33 */}
                  {!launched && <>
                  <label style={{ fontWeight: 'bold', fontSize: '13px', display: 'block', marginTop: '10px' }}>Google Classroom link:</label>
                  <input type="text" placeholder="https://classroom.google.com/c/..." value={newUser.classroomLink || ''} onChange={(e) => setNewUser({ ...newUser, classroomLink: e.target.value })} style={{ width: '100%', padding: '8px', borderRadius: '4px', border: '1px solid #dfe6e9', marginTop: '4px', boxSizing: 'border-box' }} />
                  </>}
                  <div style={{ marginTop: '10px' }}>
                    <WeeklyClassesForm value={newWeekly} onChange={setNewWeekly} teachers={allTeachers} timeZone={newUser.timezone} />
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '15px' }}>
                <button type="button" onClick={() => setIsCreateModalOpen(false)} style={{ padding: '10px 15px', border: '1px solid #b2bec3', borderRadius: '6px', backgroundColor: 'transparent', cursor: 'pointer' }}>Cancel</button>
                <button type="submit" disabled={isCreatingUser} style={{ padding: '10px 15px', backgroundColor: '#00b894', color: 'white', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold' }}>
                  {isCreatingUser ? 'Creating...' : (newUser.role === 'student' && newWeekly.teacherId ? '✅ Create & schedule' : 'Create Account')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT MODAL */}
      {isEditModalOpen && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '20px' }}>
          <div style={{ backgroundColor: 'white', padding: '30px', borderRadius: '8px', width: '450px', color: 'black', maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '2px solid #eee', paddingBottom: '10px', marginBottom: '20px' }}>
              <h2 style={{ margin: 0 }}>✏️ Edit Profile</h2>
              <button onClick={() => setIsEditModalOpen(false)} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer' }}>✖</button>
            </div>
            <form onSubmit={handleEditSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
              <div><label style={{ fontWeight: 'bold', fontSize: '14px' }}>Full Name:</label><input type="text" required value={editForm.name} onChange={(e) => setEditForm({...editForm, name: e.target.value})} style={{ width: '100%', padding: '10px', borderRadius: '5px', border: '1px solid #ccc', boxSizing: 'border-box' }} /></div>
              <div><label style={{ fontWeight: 'bold', fontSize: '14px' }}>Email Address:</label><input type="email" required value={editForm.email} onChange={(e) => setEditForm({...editForm, email: e.target.value})} style={{ width: '100%', padding: '10px', borderRadius: '5px', border: '1px solid #ccc', boxSizing: 'border-box' }} /></div>
              
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ fontWeight: 'bold', fontSize: '14px' }}>System Role:</label>
                  <select value={editForm.role} onChange={(e) => setEditForm({...editForm, role: e.target.value})} style={{ width: '100%', padding: '10px', borderRadius: '5px', border: '1px solid #ccc', boxSizing: 'border-box' }}>
                    <option value="student">Student</option>
                    <option value="teacher">Teacher</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
                
                {/* ✨ NEW: Timezone Dropdown on Edit */}
                <div>
                  <label style={{ fontWeight: 'bold', fontSize: '14px' }}>Timezone:</label>
                  <select value={editForm.timezone} onChange={(e) => setEditForm({...editForm, timezone: e.target.value})} style={{ width: '100%', padding: '10px', borderRadius: '5px', border: '1px solid #ccc', boxSizing: 'border-box' }}>
                    {commonTimezones.map(tz => (
                      <option key={tz.value} value={tz.value}>{tz.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* 🔐 26 Nov: change the password (scrambled on the server); empty = keep the current one */}
              <div style={{ backgroundColor: '#fff8e6', border: '1px solid #f6d58e', borderRadius: '6px', padding: '10px' }}>
                <label style={{ fontWeight: 'bold', fontSize: '14px' }}>🔐 New password:</label>
                <input type="password" autoComplete="new-password" placeholder="Leave empty to keep the current password" value={editForm.password || ''} disabled={!!editForm.useSharedPassword} onChange={(e) => setEditForm({...editForm, password: e.target.value})} style={{ width: '100%', padding: '10px', borderRadius: '5px', border: '1px solid #ccc', boxSizing: 'border-box', marginTop: '4px' }} />
                {editForm.role === 'student' && (
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '8px', fontSize: '13px', cursor: 'pointer' }}>
                    <input type="checkbox" checked={!!editForm.useSharedPassword} onChange={(e) => setEditForm({...editForm, useSharedPassword: e.target.checked, password: ''})} />
                    Use the shared student password
                  </label>
                )}
                {/* 🔐 Item 47 step 12a: forgotten → a temporary password; they choose their own again at the next login */}
                {['student', 'teacher'].includes(editForm.role) && (launched || testStudents.includes(String(editForm._id))) && (
                  <div style={{ marginTop: '10px', borderTop: '1px solid #f6d58e', paddingTop: '10px', fontSize: '13px' }}>
                    <div style={{ marginBottom: '6px' }}>{editForm.passwordKind === 'own' ? '✅ They chose their own password (nobody can see it).' : editForm.passwordKind === 'temp' ? '🕒 They have a temporary password.' : '🕒 They have not chosen their own password yet.'}</div>
                    <button type="button" onClick={makeTemp} style={{ padding: '7px 12px', backgroundColor: '#e17055', color: 'white', border: 'none', borderRadius: '5px', cursor: 'pointer', fontWeight: 'bold', fontSize: '13px' }}>New temporary password</button>
                    {tempFor?.id === editForm._id && <p role="status" style={{ margin: '8px 0 0' }}>{tempFor.password && <>Temporary password: <b style={{ fontSize: '17px', letterSpacing: '1px', userSelect: 'all' }}>{tempFor.password}</b><br /></>}{tempFor.text}</p>}
                  </div>
                )}
                {/* 🔗 Row 60: forgot password → a one-click login link (any student or teacher, before or after the launch) */}
                {['student', 'teacher'].includes(editForm.role) && (
                  <div style={{ marginTop: '10px', borderTop: '1px solid #f6d58e', paddingTop: '10px', fontSize: '13px' }}>
                    <button type="button" onClick={makeLink} style={{ padding: '7px 12px', backgroundColor: '#0984e3', color: 'white', border: 'none', borderRadius: '5px', cursor: 'pointer', fontWeight: 'bold', fontSize: '13px' }}>🔗 Make a login link (forgot password)</button>
                    {linkFor?.id === editForm._id && (
                      <div role="status" style={{ margin: '8px 0 0' }}>
                        {linkFor.url && <>
                          <div>Login link (once, 48 hours):</div>
                          <div style={{ wordBreak: 'break-all', userSelect: 'all', fontWeight: 'bold', background: '#f1f2f6', padding: '6px', borderRadius: '4px', margin: '3px 0' }}>{linkFor.url}</div>
                          <div style={{ marginTop: '4px' }}>If the normal LMS does not open (Egypt): the backup link</div>
                          <div style={{ wordBreak: 'break-all', userSelect: 'all', background: '#f1f2f6', padding: '6px', borderRadius: '4px', margin: '3px 0' }}>{linkFor.backupUrl}</div>
                          <button type="button" onClick={() => navigator.clipboard && navigator.clipboard.writeText(linkFor.url)} style={{ padding: '5px 10px', fontSize: '12px', cursor: 'pointer', marginRight: '6px' }}>📋 Copy link</button>
                          <button type="button" onClick={() => navigator.clipboard && navigator.clipboard.writeText(linkFor.backupUrl)} style={{ padding: '5px 10px', fontSize: '12px', cursor: 'pointer' }}>📋 Copy backup link</button>
                        </>}
                        <div style={{ marginTop: '4px' }}>{linkFor.text}</div>
                      </div>
                    )}
                  </div>
                )}
              </div>
              {!launched && editForm.role === 'student' && (
                <div><label style={{ fontWeight: 'bold', fontSize: '14px' }}>📚 Google Classroom link:</label><input type="text" placeholder="https://classroom.google.com/c/..." value={editForm.classroomLink || ''} onChange={(e) => setEditForm({...editForm, classroomLink: e.target.value})} style={{ width: '100%', padding: '10px', borderRadius: '5px', border: '1px solid #ccc', boxSizing: 'border-box' }} /></div>
              )}
              {/* 📧 Item 38 (17 Dec): the family's real email (parent, or the student if an adult), for the newsletter */}
              {editForm.role === 'student' && (
                <div><label style={{ fontWeight: 'bold', fontSize: '14px' }}>📧 Personal email (parent, or the student if an adult):</label><input type="email" placeholder="e.g. family@gmail.com (not the login email)" value={editForm.personalEmail || ''} onChange={(e) => setEditForm({...editForm, personalEmail: e.target.value})} style={{ width: '100%', padding: '10px', borderRadius: '5px', border: '1px solid #ccc', boxSizing: 'border-box' }} /><div style={{ fontSize: '12px', color: '#636e72', marginTop: '3px' }}>Goes on the 📧 Newsletter emails list. Filled by itself from the free-trial form (Enroll) or a linked PayPal payment.</div></div>
              )}
              <div><label style={{ fontWeight: 'bold', fontSize: '14px' }}>WhatsApp / Student Group ID:</label><input type="text" placeholder="e.g. 120363305478886477@g.us" value={editForm.studentGroupId} onChange={(e) => setEditForm({...editForm, studentGroupId: e.target.value})} style={{ width: '100%', padding: '10px', borderRadius: '5px', border: '1px solid #ccc', boxSizing: 'border-box' }} /></div>
              {editForm.role === 'teacher' && (
                <>
                  <div><label style={{ fontWeight: 'bold', fontSize: '14px' }}>Teacher Group ID:</label><input type="text" placeholder="e.g. 120363305478886477@g.us" value={editForm.teacherGroupId} onChange={(e) => setEditForm({...editForm, teacherGroupId: e.target.value})} style={{ width: '100%', padding: '10px', borderRadius: '5px', border: '1px solid #ccc', boxSizing: 'border-box' }} /></div>
                  <div><label style={{ fontWeight: 'bold', fontSize: '14px' }}>Hourly Pay Rate ($):</label><input type="number" step="0.5" value={editForm.hourlyRate} onChange={(e) => setEditForm({...editForm, hourlyRate: e.target.value})} style={{ width: '100%', padding: '10px', borderRadius: '5px', border: '1px solid #ccc', boxSizing: 'border-box' }} /></div>
                  {/* 🎁 W2 Phase A: free trials booked from the website. The visitor chooses a female or a
                      male teacher, then sees the free times of the ticked teachers of that gender only. */}
                  <div style={{ backgroundColor: '#eefaf0', border: '1px solid #c9e9d3', borderRadius: '6px', padding: '10px' }}>
                    <div style={{ fontWeight: 'bold', fontSize: '14px', marginBottom: '6px' }}>🎁 Free trials from the website</div>
                    <label style={{ fontSize: '13px' }}>Teacher is:</label>
                    <select value={editForm.gender || ''} onChange={(e) => setEditForm({...editForm, gender: e.target.value})} style={{ width: '100%', padding: '8px', borderRadius: '5px', border: '1px solid #ccc', boxSizing: 'border-box', marginBottom: '8px' }}>
                      <option value="">Not set</option>
                      <option value="female">Female teacher</option>
                      <option value="male">Male teacher</option>
                    </select>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', cursor: 'pointer' }}>
                      <input type="checkbox" checked={!!editForm.trialsOpen} onChange={(e) => setEditForm({...editForm, trialsOpen: e.target.checked})} />
                      Offer this teacher for free trial classes
                    </label>
                    <div style={{ fontSize: '12px', color: '#636e72', marginTop: '6px' }}>
                      A teacher is only offered when both are set: the gender, and this tick. Their confirmed hours
                      (My Schedule) are what the website shows, minus the classes already on the calendar.
                    </div>
                  </div>
                  {/* 🔎 ITEM 47 step 1: the lesson reviewer (paid by the minute at the hourly rate above) */}
                  <div style={{ backgroundColor: '#eaf7f4', border: '1px solid #bfe3da', borderRadius: '6px', padding: '10px' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '14px', fontWeight: 'bold', cursor: 'pointer' }}>
                      <input type="checkbox" checked={!!editForm.isReviewer} onChange={(e) => setEditForm({...editForm, isReviewer: e.target.checked})} />
                      🔎 Lesson reviewer
                    </label>
                    <div style={{ fontSize: '12px', color: '#636e72', marginTop: '6px' }}>
                      Sees all lessons, drafts too, on the page "Review materials", only while the timer runs. The time is paid by itself at the hourly rate.
                    </div>
                  </div>
                  {/* 🆔 STEP 21: the teacher's Zoom room → Meeting ID + passcode in the student reminders */}
                  <div style={{ backgroundColor: '#eef6ff', border: '1px solid #cfe2f6', borderRadius: '6px', padding: '10px' }}>
                    <div style={{ fontWeight: 'bold', fontSize: '14px', marginBottom: '6px' }}>🎥 Zoom room (shown in the student reminders)</div>
                    <label style={{ fontSize: '13px' }}>Zoom link:</label>
                    <input type="text" placeholder="https://us05web.zoom.us/j/..." value={editForm.zoomLink || ''} onChange={(e) => setEditForm({...editForm, zoomLink: e.target.value})} style={{ width: '100%', padding: '8px', borderRadius: '5px', border: '1px solid #ccc', boxSizing: 'border-box', marginBottom: '6px' }} />
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      <div style={{ flex: '1 1 160px' }}><label style={{ fontSize: '13px' }}>Meeting ID:</label><input type="text" placeholder="726 384 0792" value={editForm.zoomMeetingId || ''} onChange={(e) => setEditForm({...editForm, zoomMeetingId: e.target.value})} style={{ width: '100%', padding: '8px', borderRadius: '5px', border: '1px solid #ccc', boxSizing: 'border-box' }} /></div>
                      <div style={{ flex: '1 1 160px' }}><label style={{ fontSize: '13px' }}>Passcode:</label><input type="text" placeholder="The passcode students type" value={editForm.zoomPasscode || ''} onChange={(e) => setEditForm({...editForm, zoomPasscode: e.target.value})} style={{ width: '100%', padding: '8px', borderRadius: '5px', border: '1px solid #ccc', boxSizing: 'border-box' }} /></div>
                    </div>
                    <div style={{ fontSize: '12px', color: '#636e72', marginTop: '6px' }}>The Meeting ID is also read from each class's Zoom link. The passcode is added to the reminder of every class that uses this Meeting ID.</div>
                  </div>
                </>
              )}
              <button type="submit" disabled={isEditing} style={{ width: '100%', padding: '12px', backgroundColor: isEditing ? '#95a5a6' : '#3498db', color: 'white', border: 'none', borderRadius: '5px', cursor: isEditing ? 'not-allowed' : 'pointer', fontWeight: 'bold', marginTop: '10px' }}>
                {isEditing ? 'Saving...' : 'Save Profile Changes'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ASSIGN MODAL (CHECKBOXES) */}
      {isAssignModalOpen && assignStudent && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '20px' }}>
          <div style={{ backgroundColor: 'white', padding: '30px', borderRadius: '8px', width: '480px', color: 'black', maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '2px solid #eee', paddingBottom: '10px', marginBottom: '20px' }}>
              <h2 style={{ margin: 0 }}>🧑‍🏫 Assign Teachers</h2>
              <button onClick={() => setIsAssignModalOpen(false)} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer' }}>✖</button>
            </div>
            <p style={{ color: '#555', marginBottom: '15px', fontSize: '14px' }}>Select all teachers who instruct <strong>{assignStudent.name}</strong>.</p>
            
            <div style={{ marginBottom: '25px', maxHeight: '250px', overflowY: 'auto', border: '1px solid #dfe6e9', borderRadius: '6px', padding: '10px' }}>
              {allTeachers.map(teacher => (
                <label key={teacher._id} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '8px 5px', cursor: 'pointer', borderBottom: '1px solid #f1f2f6' }}>
                  <input 
                    type="checkbox" 
                    checked={selectedTeachers.includes(teacher._id)}
                    onChange={() => toggleTeacherSelection(teacher._id)}
                    style={{ transform: 'scale(1.2)' }}
                  />
                  <span style={{ fontSize: '15px', color: '#2d3436' }}>{teacher.name}</span>
                </label>
              ))}
            </div>

            {/* 📘 ITEM 19 A0: what the student studies, each part with its teacher */}
            <StudentPartsBox
              partList={partList}
              setPartList={setPartList}
              value={selectedParts}
              onChange={(v) => { setSelectedParts(v); setPartsSuggested(false); }}
              teachers={allTeachers.filter(t => selectedTeachers.map(String).includes(String(t._id)))}
              suggested={partsSuggested}
            />

            {/* 📖 ITEM 19 B3: the current lesson for each part with a course (28 Dec: follows the ticks at once) */}
            <LessonPathBox
              kind="student"
              id={assignStudent._id}
              ticked={selectedParts.map(e => e.part)}
              path={assignStudent.lessonPath}
              newLessons={newLessons}
              onNewLesson={(part, lesson) => setNewLessons({ ...newLessons, [part]: lesson })}
            />

            <button onClick={handleSaveAssignments} disabled={isAssigning} style={{ width: '100%', padding: '12px', backgroundColor: isAssigning ? '#95a5a6' : '#9b59b6', color: 'white', border: 'none', borderRadius: '5px', cursor: isAssigning ? 'not-allowed' : 'pointer', fontWeight: 'bold' }}>
              {isAssigning ? 'Saving...' : 'Save Assignments'}
            </button>
          </div>
        </div>
      )}

      {/* ✨ UPDATED WALLET & PAYPAL MODAL */}
      {isWalletOpen && selectedStudent && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, overflowY: 'auto', padding: '20px' }}>
          <div style={{ backgroundColor: 'white', padding: '30px', borderRadius: '8px', width: '650px', color: 'black', maxHeight: '90vh', overflowY: 'auto' }}>
            
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '2px solid #eee', paddingBottom: '10px', marginBottom: '20px' }}>
              <h2 style={{ margin: 0 }}>💳 {selectedStudent.name}'s Profile</h2>
              <button onClick={() => setIsWalletOpen(false)} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer' }}>✖</button>
            </div>

            {/* 🛠️ STEP 11: classes, credits and booking for this student (replaces the silent "Grant Makeup Credit" form); 11b: moved to the top */}
            <div style={{ backgroundColor: '#eaf2fb', padding: '14px 16px', borderRadius: '8px', border: '1px solid #cfe2f6', marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <p style={{ margin: 0, flex: '1 1 260px', fontSize: '13px', color: '#636e72' }}><b style={{ color: '#0984e3' }}>🛠️ Classes, credits & booking:</b> change a class time or cancel a class, add a makeup credit, or book a makeup / extra class. Every change goes to Google Calendar and to the student's and teacher's WhatsApp groups.</p>
              <button type="button" onClick={() => setManageStudentId(selectedStudent._id)} style={{ padding: '10px 16px', backgroundColor: '#0984e3', color: 'white', border: 'none', borderRadius: '5px', cursor: 'pointer', fontWeight: 'bold' }}>
                🛠️ Open Manage window
              </button>
            </div>

            {/* Quick Stats */}
            <div style={{ display: 'flex', gap: '15px', marginBottom: '25px' }}>
              <div style={{ flex: 1, backgroundColor: '#f8f9fa', padding: '15px', borderRadius: '8px', textAlign: 'center', border: '1px solid #ddd' }}>
                <h4 style={{ margin: '0 0 10px 0', color: '#555' }}>Classes Used</h4>
                <div style={{ fontSize: '24px', fontWeight: 'bold', color: selectedStudent.subscription?.status === 'active' ? '#2ecc71' : '#e74c3c' }}>
                  {selectedStudent.subscription?.classesUsed || 0} / {selectedStudent.subscription?.totalClassesBought || 0}
                </div>
                <p style={{ margin: '5px 0 0 0', fontSize: '14px', color: '#777' }}>
                  Status: {selectedStudent.subscription?.status ? selectedStudent.subscription.status.toUpperCase() : 'NONE'}
                </p>
              </div>
              <div style={{ flex: 1, backgroundColor: '#f8f9fa', padding: '15px', borderRadius: '8px', textAlign: 'center', border: '1px solid #ddd' }}>
                <h4 style={{ margin: '0 0 10px 0', color: '#555' }}>Makeup Bank</h4>
                <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#f39c12' }}>
                  {selectedStudent.makeupBank ? selectedStudent.makeupBank.filter(m => !m.isUsed && new Date(m.expirationDate) > new Date()).length : 0}
                </div>
                <p style={{ margin: '5px 0 0 0', fontSize: '14px', color: '#777' }}>Available (90-Day)</p>
              </div>
            </div>

            {/* 🔄 STEP 17: CALCULATED CYCLE (what the student sees) */}
            <div style={{ backgroundColor: '#eaf2fb', padding: '15px 20px', borderRadius: '8px', marginBottom: '20px', borderLeft: '4px solid #0984e3', fontSize: '14px' }}>
              <h4 style={{ margin: '0 0 8px 0' }}>🔄 Calculated cycle (what the student sees)</h4>
              {!cycleInfo && <p style={{ margin: 0, color: '#777' }}>Loading…</p>}
              {cycleInfo && cycleInfo.mode === 'calculated' && (
                <>
                  <p style={{ margin: '0 0 4px 0' }}><b>{cycleInfo.done} done / {cycleInfo.total}</b> · {cycleInfo.remaining} left · cycle {new Date(cycleInfo.cycleStart).toLocaleDateString()} → {new Date(cycleInfo.cycleEnd).toLocaleDateString()}</p>
                  <p style={{ margin: '0 0 4px 0', color: '#555' }}>Weekly pattern (class time zone; New York unless shown): {(cycleInfo.pattern || []).join(', ')} · {cycleInfo.patternCount} classes this cycle</p>
                  {cycleInfo.billing === 'class_package' && (
                    <p style={{ margin: '0 0 4px 0', color: '#555' }}>📦 Packages paid: {cycleInfo.packagesPaid} · classes since the start: {cycleInfo.classesSinceStart}{cycleInfo.owed ? ` · ${cycleInfo.owed} taken after the paid packages` : ''}</p>
                  )}
                  {cycleInfo.billing === 'after_pay_monthly' && (
                    <p style={{ margin: '0 0 4px 0', color: '#555' }}>🧾 After-pay month (26th → 25th): invoice reminder to the admin group on the 26th.</p>
                  )}
                </>
              )}
              {cycleInfo && cycleInfo.mode === 'paused' && <p style={{ margin: 0 }}>⏸️ Fully paused: nothing is counted.</p>}
              {cycleInfo && cycleInfo.paymentDue && (
                <p style={{ margin: '4px 0', color: '#d63031', fontWeight: 'bold' }}>💳 Payment due for this cycle{cycleInfo.payLink ? ' (student sees a "Pay here" button)' : ''}</p>
              )}
              {cycleInfo && (cycleInfo.flags || []).map((f, i) => (
                <p key={i} style={{ margin: '4px 0', color: '#d35400' }}>⚠️ {f}</p>
              ))}
              {cycleInfo && (
                <p style={{ margin: '6px 0 0 0', fontSize: '12px', color: '#777' }}>Saved counter (old way): {cycleInfo.savedUsed} / {cycleInfo.savedTotal}, status {String(cycleInfo.savedStatus || 'none').toUpperCase()}</p>
              )}
            </div>

            {/* 📅 STEP 33: set up weekly classes from the LMS (+ welcome message) */}
            <div style={{ backgroundColor: '#eef6ff', padding: '16px', borderRadius: '8px', marginBottom: '20px', borderLeft: '4px solid #0984e3' }}>
              <h3 style={{ margin: '0 0 8px 0', color: '#0984e3', fontSize: '16px' }}>📅 Set up weekly classes</h3>
              {!launched && !selectedStudent.classroomLink && <p style={{ margin: '0 0 8px 0', fontSize: '12px', color: '#d35400' }}>⚠️ No Google Classroom link saved yet (✏️ Edit to add it, so it goes in the classes and the welcome).</p>}
              {/* 📅 What this student already has, so the empty form below is never mistaken for "nothing saved" */}
              {(() => {
                const tz = selectedStudent.timezone || 'America/New_York';
                if (profileClasses === null) return <p style={{ margin: '0 0 10px 0', fontSize: '13px', color: '#777' }}>Reading the calendar...</p>;
                if (!profileClasses.length) return <p style={{ margin: '0 0 10px 0', fontSize: '13px', color: '#777' }}>No classes on the calendar for the next 30 days.</p>;
                const seen = new Map();
                profileClasses.slice().sort((a, b) => new Date(a.startTime) - new Date(b.startTime)).forEach((c) => {
                  const d = new Date(c.startTime);
                  const day = d.toLocaleDateString('en-US', { timeZone: tz, weekday: 'long' });
                  const time = d.toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' });
                  const key = `${day} ${time} ${c.teacherName || ''} ${c.durationMinutes}`;
                  if (seen.has(key)) seen.get(key).count += 1;
                  else seen.set(key, { day, time, teacherName: c.teacherName, minutes: c.durationMinutes, first: d, count: 1 });
                });
                const rows = [...seen.values()];
                return (
                  <div style={{ backgroundColor: '#fff', border: '1px solid #d6e4f7', borderRadius: '6px', padding: '10px 12px', marginBottom: '10px' }}>
                    <p style={{ margin: '0 0 6px 0', fontSize: '12px', fontWeight: 'bold', color: '#0984e3', textTransform: 'uppercase' }}>Already set up ({tz.replace(/_/g, ' ')})</p>
                    {rows.map((r, i) => (
                      <p key={i} style={{ margin: '0 0 4px 0', fontSize: '14px', color: '#2d3436' }}>
                        • <strong>{r.day} {r.time}</strong>{r.teacherName ? ` · ${r.teacherName}` : ''} · {r.minutes} min
                        <span style={{ color: '#777' }}> · next {r.first.toLocaleDateString('en-US', { timeZone: tz, month: 'short', day: 'numeric' })}</span>
                      </p>
                    ))}
                    <p style={{ margin: '6px 0 0 0', fontSize: '12px', color: '#777' }}>{profileClasses.length} class(es) in the next 30 days. The form below <strong>adds more</strong>; it never shows what is already there.</p>
                    {/* 💌 13 Dec: send the full welcome again (from these weekly classes) */}
                    <button type="button" disabled={isSettingUp} onClick={async () => {
                      if (!window.confirm(`Send the full welcome message again to ${selectedStudent.name}'s WhatsApp group?\n\nTeacher, weekly times (their time), Zoom, ${launched ? '' : 'Classroom, '}quick rules, student policy and LMS login, built from the weekly classes on Google Calendar. It goes now.`)) return;
                      setIsSettingUp(true);
                      try {
                        const res = await axios.post(`${API_URL}/api/schedule/admin/student/${selectedStudent._id}/welcome`, {}, { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
                        alert(res.data.message);
                      } catch (err) { alert(`❌ ${err.response?.data?.message || 'Could not send the welcome.'}`); }
                      finally { setIsSettingUp(false); }
                    }} style={{ marginTop: '8px', padding: '7px 12px', backgroundColor: isSettingUp ? '#95a5a6' : '#00b894', color: 'white', border: 'none', borderRadius: '5px', cursor: isSettingUp ? 'not-allowed' : 'pointer', fontWeight: 'bold', fontSize: '13px' }}>
                      💌 Send the welcome again
                    </button>
                  </div>
                );
              })()}
              <WeeklyClassesForm value={profileWeekly} onChange={setProfileWeekly} teachers={allTeachers} timeZone={selectedStudent.timezone || 'America/New_York'} />
              {/* 🔁 14 Dec (Ayman): two buttons: ✅ ADD weekly classes, or 🔁 CHANGE the weekly times (the current ones with this teacher stop) */}
              {profileWeekly.teacherId && [false, true].map((replace) => (
                <button key={String(replace)} type="button" disabled={isSettingUp} onClick={async () => {
                  const t = allTeachers.find((x) => x._id === profileWeekly.teacherId);
                  const tName = t ? t.name : 'the teacher';
                  if (replace && !window.confirm(`CHANGE the weekly times of ${selectedStudent.name} with ${tName}?\n\n• Their current weekly classes with ${tName} stop just before the first new class (classes before it stay)\n• The ${profileWeekly.slots.length} new weekly class(es) go on Google Calendar\n• The family gets "Before / From now on", and the teacher is told (in 1 minute)\n• Classes with other teachers are not touched\n↩️ Undo for 10 minutes in the Manage window.`)) return;
                  if (!replace && !window.confirm(`Create ${profileWeekly.slots.length} weekly class(es) for ${selectedStudent.name} with ${tName} in Google Calendar?${profileWeekly.sendWelcome !== false ? '\n\nThe welcome message goes to the student group' : ''}, and the teacher's group is told (in 1 minute). ↩️ Undo for 10 minutes in the Manage window.\n\n⚠️ This ADDS classes: the ones already set up stay. To change the times, use 🔁 Change the weekly times.`)) return;
                  setIsSettingUp(true);
                  try {
                    const out = await saveWeeklyClasses(API_URL, selectedStudent._id, profileWeekly, selectedStudent.timezone || 'America/New_York', replace);
                    alert(out.message);
                    setProfileWeekly(emptyWeekly());
                    loadProfileClasses(selectedStudent._id);
                    fetchUsers();
                  } catch (err) { alert(`❌ ${err.response?.data?.message || 'Could not create the classes.'}`); }
                  finally { setIsSettingUp(false); }
                }} style={{ width: '100%', marginTop: '10px', padding: '10px', backgroundColor: isSettingUp ? '#95a5a6' : (replace ? '#e17055' : '#0984e3'), color: 'white', border: 'none', borderRadius: '5px', cursor: isSettingUp ? 'not-allowed' : 'pointer', fontWeight: 'bold' }}>
                  {isSettingUp ? 'Working...' : replace ? '🔁 Change the weekly times (replace the current ones)' : '✅ Add these weekly classes (the current ones stay)'}
                </button>
              ))}

              {/* 📅 Item 21 (9 Dec): or let the family choose the times themselves (a new schedule, or a CHANGE) */}
              <div style={{ background: '#f5f3ff', border: '1px solid #d6cffd', borderRadius: '6px', padding: '10px', marginTop: '12px' }}>
                <div style={{ fontWeight: 'bold', fontSize: '13px', marginBottom: '6px' }}>📅 Or send a link: the family chooses the times</div>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  <select value={linkForm.teacherId} onChange={(e) => setLinkForm({ ...linkForm, teacherId: e.target.value })} style={{ padding: '7px', borderRadius: '4px', border: '1px solid #dfe6e9', flex: '2 1 180px' }}>
                    <option value="">Choose the teacher...</option>
                    {allTeachers.map((t) => <option key={t._id} value={t._id} disabled={!t.teacherGroupId}>{t.name}{t.teacherGroupId ? '' : ' (no group link!)'}</option>)}
                  </select>
                  <select value={linkForm.perWeek} onChange={(e) => setLinkForm({ ...linkForm, perWeek: Number(e.target.value) })} style={{ padding: '7px', borderRadius: '4px', border: '1px solid #dfe6e9', flex: '1 1 90px' }}>
                    {[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{n} a week</option>)}
                  </select>
                  <select value={linkForm.minutes} onChange={(e) => setLinkForm({ ...linkForm, minutes: Number(e.target.value) })} style={{ padding: '7px', borderRadius: '4px', border: '1px solid #dfe6e9', flex: '1 1 90px' }}>
                    {[30, 45, 60, 90, 120].map((m) => <option key={m} value={m}>{m} min</option>)}
                  </select>
                  <input type="date" title="First week from (optional)" value={linkForm.startDate} onChange={(e) => setLinkForm({ ...linkForm, startDate: e.target.value })} style={{ padding: '7px', borderRadius: '4px', border: '1px solid #dfe6e9', flex: '1 1 130px' }} />
                </div>
                <div style={{ fontSize: '12px', color: '#636e72', marginTop: '6px' }}>
                  The student group gets a personal link (it signs them in, 7 days) with the teacher's free weekly times. When they choose, you get a WhatsApp alert; press ✅ Confirm below.
                  If they already have weekly classes with this teacher, those stop just before the first new class (a change).
                </div>
                <button type="button" disabled={isSendingLink || !linkForm.teacherId} onClick={async () => {
                  const t = allTeachers.find((x) => x._id === linkForm.teacherId);
                  if (!window.confirm(`Send ${selectedStudent.name} the "choose your weekly times" link?\n\n${t ? t.name : 'Teacher'} · ${linkForm.perWeek} class(es) a week · ${linkForm.minutes} min${linkForm.startDate ? ` · from ${linkForm.startDate}` : ''}\n\nIt goes to the student group now.`)) return;
                  setIsSendingLink(true);
                  try {
                    const res = await axios.post(`${API_URL}/api/schedule-links`, { studentId: selectedStudent._id, teacherId: linkForm.teacherId, perWeek: linkForm.perWeek, minutes: linkForm.minutes, startDate: linkForm.startDate || undefined, timeZone: selectedStudent.timezone || 'America/New_York' }, { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
                    alert(`✅ ${res.data.message}\n\nThe link (to copy if needed):\n${res.data.url}`);
                    setLinksReload((n) => n + 1);
                  } catch (err) { alert(`❌ ${err.response?.data?.message || 'Could not send the link.'}`); }
                  finally { setIsSendingLink(false); }
                }} style={{ width: '100%', marginTop: '8px', padding: '9px', backgroundColor: isSendingLink || !linkForm.teacherId ? '#b2bec3' : '#6c5ce7', color: 'white', border: 'none', borderRadius: '5px', cursor: isSendingLink || !linkForm.teacherId ? 'not-allowed' : 'pointer', fontWeight: 'bold' }}>
                  {isSendingLink ? 'Sending...' : '📅 Send the link'}
                </button>
              </div>
              <div style={{ marginTop: '10px' }}>
                <ScheduleLinksPanel studentId={selectedStudent._id} reloadKey={linksReload} onChanged={() => loadProfileClasses(selectedStudent._id)} />
              </div>
            </div>

            {/* ⏸️ STUDENT PAUSE (Step 3) */}
            <div style={{ backgroundColor: '#f4ecf7', padding: '20px', borderRadius: '8px', marginBottom: '20px', borderLeft: '4px solid #8e44ad' }}>
              <h3 style={{ margin: '0 0 10px 0', color: '#6c3483', fontSize: '16px' }}>⏸️ Pause</h3>

              {selectedStudent.pause?.kind ? (
                <div>
                  <p style={{ margin: '0 0 10px 0', fontSize: '14px', color: '#2d3436' }}>
                    {selectedStudent.pause.kind === 'full'
                      ? <><strong>⏸️ Full pause</strong> until <strong>{pauseUntilShown(selectedStudent.pause)}</strong>.Saved cycle: {selectedStudent.pause.savedClassesUsed}/{selectedStudent.pause.savedTotalClasses} classes used, {selectedStudent.pause.savedDaysLeft} days left.</>
                      : <><strong>🧳 Away</strong> until <strong>{pauseUntilShown(selectedStudent.pause)}</strong>.Subscription continues; all reminders are muted.</>}
                    {selectedStudent.pause.classesRemovedCount ? <><br/>🗑️ {selectedStudent.pause.classesRemovedCount} class(es) already removed from Google Calendar.</> : null}
                    {(selectedStudent.pause.teachersToldAt || selectedStudent.pause.studentToldAt) ? <><br/>💬 Told on WhatsApp: {[selectedStudent.pause.teachersToldAt ? 'teacher(s)' : null, selectedStudent.pause.studentToldAt ? 'student group' : null].filter(Boolean).join(' + ')}.</> : null}
                  </p>

                  <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-end', marginBottom: '10px' }}>
                    <div style={{ flex: 1 }}>
                      <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold' }}>Change / extend the return</label>
                      {pauseReturnPicker()}
                    </div>
                    <button type="button" onClick={handleSavePause} disabled={isPauseBusy} style={{ padding: '9px 15px', backgroundColor: '#8e44ad', color: 'white', border: 'none', borderRadius: '4px', cursor: isPauseBusy ? 'not-allowed' : 'pointer', fontWeight: 'bold' }}>Save / Extend</button>
                  </div>

                  {pauseClassLists(selectedStudent.pause.kind)}

                  <button type="button" onClick={handleReactivate} disabled={isPauseBusy} style={{ width: '100%', padding: '10px', backgroundColor: '#27ae60', color: 'white', border: 'none', borderRadius: '5px', cursor: isPauseBusy ? 'not-allowed' : 'pointer', fontWeight: 'bold' }}>
                    ▶️ Reactivate {selectedStudent.name}
                  </button>
                </div>
              ) : selectedStudent.plannedPause?.kind ? (
                <div>
                  {/* 📅 Item 15 (7 Dec): a pause planned ahead; nothing changes until its start day */}
                  <p style={{ margin: '0 0 10px 0', fontSize: '14px', color: '#2d3436' }}>
                    📅 <strong>Planned: {selectedStudent.plannedPause.kind === 'full' ? '⏸️ Full pause' : '🧳 Away'}</strong> from <strong>{new Date(selectedStudent.plannedPause.startDate).toLocaleDateString(undefined, { timeZone: 'UTC', dateStyle: 'medium' })}</strong> until <strong>{pauseUntilShown(selectedStudent.plannedPause)}</strong>.
                    <br/>Nothing changes until then: classes, reminders and the subscription go on. It starts by itself that day.
                    {selectedStudent.plannedPause.classesRemovedCount ? <><br/>🗑️ {selectedStudent.plannedPause.classesRemovedCount} class(es) already removed from Google Calendar.</> : null}
                    {selectedStudent.plannedPause.teachersToldAt ? <><br/>💬 Teacher(s) told on WhatsApp.</> : null}
                  </p>
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-end', marginBottom: '10px', flexWrap: 'wrap' }}>
                    <div style={{ flex: '0 0 150px' }}>
                      <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold' }}>From</label>
                      <input type="date" value={pauseStartDate} onChange={(e) => setPauseStartDate(e.target.value)} style={{ width: '100%', padding: '8px', borderRadius: '4px', border: '1px solid #ccc', boxSizing: 'border-box' }} />
                    </div>
                    <div style={{ flex: 1 }}>
                      <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold' }}>Return</label>
                      {pauseReturnPicker()}
                    </div>
                    <button type="button" onClick={handleSavePause} disabled={isPauseBusy} style={{ padding: '9px 15px', backgroundColor: '#8e44ad', color: 'white', border: 'none', borderRadius: '4px', cursor: isPauseBusy ? 'not-allowed' : 'pointer', fontWeight: 'bold' }}>Save changes</button>
                  </div>
                  {pauseClassLists(selectedStudent.plannedPause.kind)}
                  <button type="button" onClick={handleCancelPlanned} disabled={isPauseBusy} style={{ width: '100%', padding: '10px', backgroundColor: '#636e72', color: 'white', border: 'none', borderRadius: '5px', cursor: isPauseBusy ? 'not-allowed' : 'pointer', fontWeight: 'bold' }}>
                    ✖️ Cancel the planned pause
                  </button>
                </div>
              ) : (
                <div>
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
                    <div style={{ flex: 1 }}>
                      <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold' }}>Kind</label>
                      <select value={pauseKind} onChange={(e) => setPauseKind(e.target.value)} style={{ width: '100%', padding: '8px', borderRadius: '4px', border: '1px solid #ccc' }}>
                        <option value="full">⏸️ Full pause (subscription stops, cycle saved)</option>
                        <option value="away">🧳 Away (subscription continues, reminders muted)</option>
                      </select>
                    </div>
                    <div style={{ flex: '0 0 150px' }}>
                      <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold' }}>From (📅 Item 15)</label>
                      <input type="date" value={pauseStartDate} onChange={(e) => setPauseStartDate(e.target.value)} style={{ width: '100%', padding: '8px', borderRadius: '4px', border: '1px solid #ccc', boxSizing: 'border-box' }} />
                    </div>
                    <div style={{ flex: 1 }}>
                      <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold' }}>Return</label>
                      {pauseReturnPicker()}
                    </div>
                  </div>
                  <button type="button" onClick={handleSavePause} disabled={isPauseBusy} style={{ width: '100%', marginTop: '10px', padding: '10px', backgroundColor: isPauseBusy ? '#95a5a6' : '#8e44ad', color: 'white', border: 'none', borderRadius: '5px', cursor: isPauseBusy ? 'not-allowed' : 'pointer', fontWeight: 'bold' }}>
                    ⏸️ Save Pause
                  </button>
                </div>
              )}
            </div>

            {/* 🎙️ ITEM 19 A2: QUR'AN RECITATIONS (both marks when the teacher changed one) */}
            <RecitationList studentId={selectedStudent._id} admin boxStyle={{ backgroundColor: '#f8f9fa', padding: '20px', borderRadius: '8px', marginBottom: '20px', borderLeft: '4px solid #00b894' }} />

            {/* 📜 STEP 7: CLASS CHANGES HISTORY */}
            <div style={{ backgroundColor: '#f8f9fa', padding: '20px', borderRadius: '8px', marginBottom: '20px', borderLeft: '4px solid #636e72' }}>
              {(launched || testStudents.includes(String(selectedStudent._id))) && <button type="button" onClick={() => navigate(`/class-history?student=${selectedStudent._id}`)} style={{ float: 'right', padding: '7px 12px', backgroundColor: '#0984e3', color: 'white', border: 'none', borderRadius: '5px', cursor: 'pointer', fontWeight: 'bold', fontSize: '13px' }}>🕰 Class history</button>}
              <h3 style={{ margin: '0 0 10px 0', color: '#2d3436', fontSize: '16px' }}>📜 Class changes</h3>
              {classChanges === null ? <p style={{ margin: 0, fontSize: '13px' }}>Loading...</p> : classChanges.length === 0 ? (
                <p style={{ margin: 0, fontSize: '13px', color: '#636e72' }}>No changed or cancelled classes yet.</p>
              ) : (
                <div style={{ maxHeight: '220px', overflowY: 'auto' }}>
                  {classChanges.map((c) => {
                    const fmt = (d) => d ? new Date(d).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
                    const label = {
                      postpone: '🔁 Time changed (new time later)',
                      move: '🔁 Time changed',
                      'teacher-change': '👨‍🏫 Moved to another teacher',
                      cancel: '🚫 Cancelled',
                      book: '📅 Makeup booked'
                    }[c.action] || c.action;
                    return (
                      <div key={c._id} style={{ padding: '8px 0', borderBottom: '1px solid #e9ecef', fontSize: '13px' }}>
                        <div><strong>{label}</strong>{c.action === 'cancel' && c.cancelledBy ? ` (by ${c.cancelledBy})` : ''} · by {c.by} · {fmt(c.createdAt)}</div>
                        <div style={{ color: '#636e72' }}>
                          {c.oldStart && <>Class: {fmt(c.oldStart)}</>}
                          {c.newStart && <> → {fmt(c.newStart)}</>}
                          {c.teacherName && <> · {c.teacherName}</>}
                          {c.newTeacherName && <> → {c.newTeacherName}</>}
                        </div>
                        <div style={{ color: '#636e72' }}>
                          {c.credit ? '🎒 Credit given' : (c.action === 'cancel' ? 'No credit' : '')}
                          {c.countedUsed ? ' · Counted from package' : ''}
                          {c.action === 'cancel' ? (c.teacherPaid ? ' · Teacher paid' : ' · Teacher not paid') : ''}
                          {c.reason ? ` · "${c.reason}"` : ''}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* ✨ SECTION 4: TIMEZONE SYNC */}
            <div style={{ backgroundColor: '#eafaf1', padding: '20px', borderRadius: '8px', marginBottom: '20px', borderLeft: '4px solid #27ae60' }}>
              <h3 style={{ margin: '0 0 10px 0', color: '#1e8449', fontSize: '16px' }}>🌍 DST & Timezone Sync</h3>
              <p style={{ margin: '0 0 15px 0', fontSize: '13px', color: '#2d3436' }}>
                Current Saved Timezone: <strong>{selectedStudent.timezone || 'Africa/Cairo'}</strong>
              </p>
              <button 
                type="button" 
                onClick={handleSyncTimezone}
                disabled={isSyncingTZ}
                style={{ width: '100%', padding: '10px', backgroundColor: isSyncingTZ ? '#95a5a6' : '#27ae60', color: 'white', border: 'none', borderRadius: '5px', cursor: isSyncingTZ ? 'not-allowed' : 'pointer', fontWeight: 'bold' }}>
                {isSyncingTZ ? 'Syncing...' : '🌍 Sync Calendar to Student Timezone'}
              </button>
            </div>

            <form onSubmit={handleUpdateSubscription}>
              
              {/* SECTION 1: PAYPAL BILLING */}
              <div style={{ backgroundColor: '#f0f4f8', padding: '20px', borderRadius: '8px', marginBottom: '20px', borderLeft: '4px solid #3498db' }}>
                <h3 style={{ margin: '0 0 15px 0', color: '#2c3e50', fontSize: '16px' }}>💳 Payment & Billing Setup (PayPal)</h3>
                
                <div style={{ marginBottom: '15px' }}>
                  <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold', fontSize: '14px' }}>Billing Type:</label>
                  <select value={billingType} onChange={(e) => setBillingType(e.target.value)} style={{ width: '100%', padding: '10px', borderRadius: '5px', border: '1px solid #ccc' }}>
                    <option value="none">None / Manual Payment</option>
                    <option value="subscription">Auto-Subscription (I-...)</option>
                    <option value="recurring_invoice">Recurring Invoice Series (INV2-...)</option>
                    <option value="class_package">📦 Package by classes (renews after every N classes, paid outside PayPal)</option>
                    <option value="after_pay_monthly">🧾 Monthly after-pay (26th → 25th, invoice sent by hand)</option>
                  </select>
                </div>

                {/* 📦 Step 18: package by classes */}
                {billingType === 'class_package' && (
                  <div style={{ backgroundColor: '#fff', padding: '12px', borderRadius: '6px', border: '1px solid #dfe6e9', fontSize: '13px' }}>
                    <p style={{ margin: '0 0 8px 0' }}>Package size = <b>Total classes</b> below (e.g. 4). <b>Start date</b> below = the date of the first class of the current package. Classes are counted from the calendar; when the package is used up the student sees "Payment due" and the admin group gets one alert.</p>
                    <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold' }}>Packages paid since the start date:</label>
                    <input type="number" min="1" value={packagesPaid} onChange={(e) => setPackagesPaid(Math.max(1, Number(e.target.value) || 1))} style={{ width: '120px', padding: '8px', borderRadius: '5px', border: '1px solid #ccc' }} />
                    <button type="button" onClick={handleManualRenew} disabled={isSubUpdating} style={{ display: 'block', width: '100%', marginTop: '10px', padding: '10px', backgroundColor: isSubUpdating ? '#95a5a6' : '#16a085', color: 'white', border: 'none', borderRadius: '5px', cursor: isSubUpdating ? 'not-allowed' : 'pointer', fontWeight: 'bold' }}>
                      ✅ Mark next package as paid
                    </button>
                  </div>
                )}

                {/* 🧾 Step 18: monthly after-pay */}
                {billingType === 'after_pay_monthly' && (
                  <div style={{ backgroundColor: '#fff', padding: '12px', borderRadius: '6px', border: '1px solid #dfe6e9', fontSize: '13px' }}>
                    The month runs from the 26th to the 25th. Classes are counted from the calendar; the student never sees "Payment due". On the 26th the admin group gets the number of classes done, to send the invoice.
                  </div>
                )}

                {billingType === 'subscription' && (
                  <div>
                    <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold', fontSize: '14px' }}>PayPal Subscription ID (I-xxx):</label>
                    <input type="text" placeholder="e.g. I-BW452GL1KMUW" value={subscriptionId} onChange={(e) => setSubscriptionId(e.target.value)} style={{ width: '100%', padding: '10px', borderRadius: '5px', border: '1px solid #ccc', boxSizing: 'border-box' }} />
                  </div>
                )}

                {billingType === 'recurring_invoice' && (
                  <div style={{ display: 'flex', gap: '10px' }}>
                    <div style={{ flex: 1 }}>
                      <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold', fontSize: '14px' }}>Invoice ID (INV2-xxx):</label>
                      <input type="text" placeholder="e.g. INV2-9842-8821" value={invoiceId} onChange={(e) => setInvoiceId(e.target.value)} style={{ width: '100%', padding: '10px', borderRadius: '5px', border: '1px solid #ccc', boxSizing: 'border-box' }} />
                    </div>
                    <div style={{ flex: 1 }}>
                      <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold', fontSize: '14px' }}>Recurring Series ID (RI-xxx):</label>
                      <input type="text" placeholder="e.g. RI-4PM28422F5491245W" value={recurringSeriesId} onChange={(e) => setRecurringSeriesId(e.target.value)} style={{ width: '100%', padding: '10px', borderRadius: '5px', border: '1px solid #ccc', boxSizing: 'border-box' }} />
                    </div>
                  </div>
                )}

                <div style={{ marginTop: '15px', display: ['class_package', 'after_pay_monthly'].includes(billingType) ? 'none' : 'block' }}>
                  <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold', fontSize: '14px' }}>⏳ Billing Cycle (length of each new cycle):</label>
                  <select value={billingCycle} onChange={(e) => setBillingCycle(e.target.value)} style={{ width: '100%', padding: '10px', borderRadius: '5px', border: '1px solid #ccc' }}>
                    <option value="monthly">Monthly (28 days)</option>
                    <option value="quarterly">Quarterly (84 days)</option>
                    <option value="semiannual">Half-year (168 days)</option>
                    <option value="yearly">Yearly (336 days)</option>
                    <option value="calendar_year">Calendar year (same date next year)</option>
                  </select>
                </div>

                {billingType === 'none' && (
                  <div style={{ marginTop: '10px' }}>
                    <button type="button" onClick={handleManualRenew} disabled={isSubUpdating} style={{ width: '100%', padding: '10px', backgroundColor: isSubUpdating ? '#95a5a6' : '#16a085', color: 'white', border: 'none', borderRadius: '5px', cursor: isSubUpdating ? 'not-allowed' : 'pointer', fontWeight: 'bold' }}>
                      ✅ Mark as Paid & Start New Cycle
                    </button>
                    <p style={{ margin: '5px 0 0 0', fontSize: '12px', color: '#777' }}>For manual-payment students: starts a new cycle from today and resets classes used to 0.</p>
                  </div>
                )}
              </div>

              {/* SECTION 2: WEEKLY SCHEDULE */}
              <div style={{ backgroundColor: '#fcf3cf', padding: '20px', borderRadius: '8px', marginBottom: '20px', borderLeft: '4px solid #f1c40f' }}>
                <h3 style={{ margin: '0 0 15px 0', color: '#7d6608', fontSize: '16px' }}>🗓️ Weekly Recurring Schedule</h3>
                
                {recurringSlots.length > 0 && (
                  <div style={{ marginBottom: '15px' }}>
                    {recurringSlots.map((slot, index) => (
                      <div key={index} style={{ display: 'flex', justifyContent: 'space-between', backgroundColor: '#fff', padding: '10px', borderRadius: '5px', marginBottom: '5px', border: '1px solid #f1c40f' }}>
                        <span><strong>{slot.dayOfWeek}s</strong>: {slot.startTime} - {slot.endTime}</span>
                        <button type="button" onClick={() => handleRemoveRecurringSlot(index)} style={{ background: 'none', border: 'none', color: '#e74c3c', cursor: 'pointer', fontWeight: 'bold' }}>✖ Remove</button>
                      </div>
                    ))}
                  </div>
                )}

                <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-end' }}>
                  <div style={{ flex: 1 }}>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold' }}>Day</label>
                    <select value={newSlotDay} onChange={(e) => setNewSlotDay(e.target.value)} style={{ width: '100%', padding: '8px', borderRadius: '4px', border: '1px solid #ccc' }}>
                      {['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map(d => <option key={d} value={d}>{d}</option>)}
                    </select>
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold' }}>Start Time</label>
                    <input type="time" value={newSlotStart} onChange={(e) => setNewSlotStart(e.target.value)} style={{ width: '100%', padding: '8px', borderRadius: '4px', border: '1px solid #ccc' }} />
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold' }}>End Time</label>
                    <input type="time" value={newSlotEnd} onChange={(e) => setNewSlotEnd(e.target.value)} style={{ width: '100%', padding: '8px', borderRadius: '4px', border: '1px solid #ccc' }} />
                  </div>
                  <button type="button" onClick={handleAddRecurringSlot} style={{ padding: '9px 15px', backgroundColor: '#f39c12', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}>Add Slot</button>
                </div>
              </div>

              {/* SECTION 3: CALENDAR CYCLE CONTROLS */}
              <div style={{ backgroundColor: '#eef2f5', padding: '20px', borderRadius: '8px', marginBottom: '20px' }}>
                <h3 style={{ margin: '0 0 15px 0', color: '#2c3e50', borderBottom: '1px solid #ccc', paddingBottom: '10px', fontSize: '16px' }}>⚙ Manual Cycle Overrides</h3>
                
                <div style={{ display: 'flex', gap: '10px', marginBottom: '15px' }}>
                  <button type="button" onClick={handleAutoSyncWallet} disabled={isSubUpdating} style={{ flex: 1, padding: '10px', backgroundColor: '#8e44ad', color: 'white', border: 'none', borderRadius: '5px', cursor: 'pointer', fontWeight: 'bold', fontSize: '12px' }}>
                    {isSubUpdating ? 'Syncing...' : '⚡ Auto-Count Past Classes'}
                  </button>
                  <button type="button" onClick={handleResetCompletedToZero} disabled={isSubUpdating} style={{ flex: 1, padding: '10px', backgroundColor: '#e67e22', color: 'white', border: 'none', borderRadius: '5px', cursor: 'pointer', fontWeight: 'bold', fontSize: '12px' }}>
                    🔄 Reset Completed to 0
                  </button>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '15px' }}>
                  <div style={{ gridColumn: '1 / -1', backgroundColor: '#fff', padding: '12px', borderRadius: '6px', border: '1px solid #3498db' }}>
                    <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold', fontSize: '14px', color: '#2980b9' }}>⚡ Quick Auto-Calculate End Date:</label>
                    <select 
                      onChange={(e) => {
                        const days = Number(e.target.value);
                        if (!days) return;
                        const start = subStart ? new Date(subStart) : new Date();
                        const end = new Date(start.getTime() + days * 24 * 60 * 60 * 1000);
                        setSubStart(start.toISOString().split('T')[0]);
                        setSubEnd(end.toISOString().split('T')[0]);
                      }} 
                      style={{ width: '100%', padding: '8px', borderRadius: '5px', border: '1px solid #ccc', fontWeight: 'bold' }}>
                      <option value="">-- Choose Duration Preset --</option>
                      <option value="28">Monthly Cycle (28 Days)</option>
                      <option value="84">Quarterly Cycle (84 Days / 3 Months)</option>
                      <option value="336">Yearly Cycle (336 Days / 12 Months)</option>
                    </select>
                  </div>

                  <div>
                    <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold', fontSize: '14px' }}>Status:</label>
                    <select value={subStatus} onChange={(e) => setSubStatus(e.target.value)} style={{ width: '100%', padding: '10px', borderRadius: '5px', border: '1px solid #ccc' }}>
                      <option value="none">None</option>
                      <option value="active">Active</option>
                      <option value="paused">Paused</option>
                      <option value="expired">Expired</option>
                    </select>
                  </div>

                  <div>
                    <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold', fontSize: '14px' }}>Total Classes Bought:</label>
                    <input type="number" min="0" value={subTotal} onChange={(e) => setSubTotal(e.target.value)} style={{ width: '100%', padding: '10px', borderRadius: '5px', border: '1px solid #ccc', boxSizing: 'border-box' }} />
                  </div>

                  <div>
                    <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold', fontSize: '14px' }}>Start Date:</label>
                    <input type="date" value={subStart} onChange={(e) => setSubStart(e.target.value)} style={{ width: '100%', padding: '10px', borderRadius: '5px', border: '1px solid #ccc', boxSizing: 'border-box' }} />
                  </div>

                  <div>
                    <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold', fontSize: '14px' }}>End Date:</label>
                    <input type="date" value={subEnd} onChange={(e) => setSubEnd(e.target.value)} style={{ width: '100%', padding: '10px', borderRadius: '5px', border: '1px solid #ccc', boxSizing: 'border-box' }} />
                  </div>
                </div>
              </div>

              <button type="submit" disabled={isSubUpdating} style={{ width: '100%', padding: '14px', backgroundColor: isSubUpdating ? '#95a5a6' : '#2ecc71', color: 'white', border: 'none', borderRadius: '8px', cursor: isSubUpdating ? 'not-allowed' : 'pointer', fontWeight: 'bold', fontSize: '16px', boxShadow: '0 4px 15px rgba(46,204,113,0.3)' }}>
                {isSubUpdating ? 'Saving...' : '💾 Save All Profile Changes'}
              </button>

            </form>

          </div>
        </div>
      )}

      {/* 🛠️ STEP 11: MANAGE WINDOW (on top of the student profile) */}
      {manageStudentId && (
        <AdminManageWindow
          apiUrl={API_URL}
          studentId={manageStudentId}
          onClose={() => setManageStudentId(null)}
          onChanged={() => { fetchUsers(); if (isWalletOpen && selectedStudent && selectedStudent._id === manageStudentId) { loadClassChanges(manageStudentId); loadCycle(manageStudentId); loadProfileClasses(manageStudentId); } }}
        />
      )}

    </div>
  );
}

export default UserList;