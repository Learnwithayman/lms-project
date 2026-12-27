import React from 'react';
import axios from 'axios';
import { useFreshStart } from '../utils/freshStart'; // 🌱 Item 47 step 12c

// 📅 STEP 33 (30 Nov): the student's weekly classes (teacher + day / time / length rows).
// Used when creating a student (Manage Users → ➕ Create) and in a student's profile.
// saveWeeklyClasses() creates them in Google Calendar (server fills all links) and sends the welcome message.
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const emptyWeekly = () => ({ teacherId: '', slots: [{ weekday: 6, time: '10:00', minutes: 60 }], sendWelcome: true });

const field = { padding: '7px', borderRadius: '4px', border: '1px solid #dfe6e9', boxSizing: 'border-box' };

export default function WeeklyClassesForm({ value, onChange, teachers, timeZone }) {
  const { launched } = useFreshStart();
  const v = value || emptyWeekly();
  const set = (patch) => onChange({ ...v, ...patch });
  const setSlot = (i, patch) => set({ slots: v.slots.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  return (
    <div style={{ background: '#eef6ff', border: '1px solid #cfe2f6', borderRadius: '6px', padding: '10px' }}>
      <div style={{ fontWeight: 'bold', fontSize: '13px', marginBottom: '6px' }}>📅 Weekly classes{timeZone ? ` (times in ${timeZone.replace(/_/g, ' ')})` : ''}</div>
      <select value={v.teacherId} onChange={(e) => set({ teacherId: e.target.value })} style={{ ...field, width: '100%', marginBottom: '6px' }}>
        <option value="">Choose the teacher... (leave empty to skip)</option>
        {(teachers || []).map((t) => <option key={t._id} value={t._id}>{t.name}{t.teacherGroupId ? '' : ' (no group link!)'}{t.zoomLink ? '' : ' (no Zoom saved)'}</option>)}
      </select>
      {v.teacherId && (
        <>
          {v.slots.map((s, i) => (
            <div key={i} style={{ display: 'flex', gap: '6px', marginBottom: '6px', flexWrap: 'wrap' }}>
              <select value={s.weekday} onChange={(e) => setSlot(i, { weekday: Number(e.target.value) })} style={{ ...field, flex: '1 1 110px' }}>
                {DAYS.map((d, k) => <option key={d} value={k}>{d}</option>)}
              </select>
              <input type="time" value={s.time} onChange={(e) => setSlot(i, { time: e.target.value })} style={{ ...field, flex: '1 1 100px' }} />
              <select value={s.minutes} onChange={(e) => setSlot(i, { minutes: Number(e.target.value) })} style={{ ...field, flex: '1 1 90px' }}>
                {[30, 45, 60, 90, 120].map((m) => <option key={m} value={m}>{m} min</option>)}
              </select>
              {v.slots.length > 1 && <button type="button" onClick={() => set({ slots: v.slots.filter((_, j) => j !== i) })} style={{ ...field, background: 'white', cursor: 'pointer' }}>✕</button>}
            </div>
          ))}
          {v.slots.length < 7 && <button type="button" onClick={() => set({ slots: [...v.slots, { weekday: 0, time: v.slots[v.slots.length - 1].time, minutes: v.slots[v.slots.length - 1].minutes }] })} style={{ ...field, background: 'white', cursor: 'pointer', fontSize: '12px' }}>+ Add another day</button>}
          <label style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '8px', fontSize: '13px', cursor: 'pointer' }}>
            <input type="checkbox" checked={v.sendWelcome !== false} onChange={(e) => set({ sendWelcome: e.target.checked })} />
            Send the welcome message to the student group (teacher, schedule, Zoom, {launched ? '' : 'Classroom, '}LMS login)
          </label>
          <div style={{ fontSize: '12px', color: '#636e72', marginTop: '4px' }}>The weekly classes go on Google Calendar with all links filled in; the teacher's group is told too. Messages go out in 1 minute and this can be undone for 10 minutes.</div>
        </>
      )}
    </div>
  );
}

// 🔁 14 Dec (Ayman): replace = CHANGE the weekly times: their current weekly classes with this teacher stop before the first new one
// 📅 Item 34 (19 Dec): an admin-typed time that clashes with a class the teacher or the student already has comes
// back as 409 + the clashes. The admin sees them and chooses: OK = "Book anyway" (sent again with allowClash),
// Cancel = nothing is booked. Used by Set up weekly classes, Enroll and Postpone.
export const postWithClashCheck = async (url, body, config) => {
  try {
    return await axios.post(url, body, config);
  } catch (e) {
    if (e.response?.status !== 409 || !e.response?.data?.clashes) throw e;
    if (window.confirm(`${e.response.data.message}\n\nPress OK to BOOK ANYWAY (both classes stay at the same time).\nPress Cancel to choose another time.`)) {
      return axios.post(url, { ...body, allowClash: true }, config);
    }
    const stop = new Error('Nothing was booked.');
    stop.response = { data: { message: 'Nothing was booked: the time clashes with another class. Choose another time.' } };
    throw stop;
  }
};

export const saveWeeklyClasses = async (apiUrl, studentId, value, timeZone, replace = false) => {
  const token = localStorage.getItem('token');
  const res = await postWithClashCheck(`${apiUrl}/api/schedule/admin/student/${studentId}/weekly-classes`, { teacherId: value.teacherId, slots: value.slots, sendWelcome: value.sendWelcome !== false, timeZone, replaceWithTeacher: replace || undefined }, { headers: { Authorization: `Bearer ${token}` } });
  return res.data;
};
