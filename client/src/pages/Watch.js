import React from 'react';
import { useParams } from 'react-router-dom';

// 🎬 ITEM 47, the launch (28 Dec 2026, Ayman): lms.learnwithayman.com/watch/students and /watch/teachers.
// The link in the launch message: the "how it works" video + a big button to log in. Open to everyone who has the link
// (no login): the video shows only made-up students.
const VIDEOS = {
  students: {
    files: [['en-0-lwa-classroom', 'Your new LWA Classroom']], dir: 'ltr', title: 'Your new LWA Classroom', sub: 'Watch how it works (1.5 minutes)',
    todo: ['Log in to your account.', 'Choose your own password.', 'Log in before every class: announcements and answers from your teacher are only in your account.'], button: '🔑 Log in to my account'
  },
  teachers: {
    files: [['ar-0-lwa-classroom', '١. الفصل الجديد: ابدأ من هنا'], ['ar-0-lessons-and-materials', '٢. الدروس والمواد: من الحصة إلى الطالب']], dir: 'rtl', title: 'الفصل الجديد: LWA Classroom', sub: 'فيديوهان قصيران: كيف يعمل النظام (نحو 6 دقائق)',
    todo: ['ادخل إلى حسابك.', 'اختر كلمة المرور الخاصة بك.', 'ادخل إلى حسابك قبل كل حصة: أسئلة الطلاب تظهر هناك فقط، ولا تصل على واتساب.'], button: '🔑 الدخول إلى حسابي'
  }
};

export default function Watch() {
  const { who } = useParams();
  const v = VIDEOS[who] || VIDEOS.students;
  return (
    <div dir={v.dir} style={{ minHeight: '100vh', background: '#f5f6fa', color: '#2d3436', padding: '16px', boxSizing: 'border-box' }}>
      <div style={{ maxWidth: '860px', margin: '0 auto' }}>
        <div style={{ background: 'linear-gradient(135deg, #1A4D2E, #2e7d4f)', color: 'white', borderRadius: '12px', padding: '16px 20px' }}>
          <h1 style={{ margin: 0, fontSize: '24px', color: 'white' }}>{v.title}</h1>
          <div style={{ marginTop: '4px', fontSize: '15px' }}>{v.sub}</div>
        </div>
        {v.files.map(([file, name]) => (
          <div key={file} style={{ margin: '14px 0' }}>
            {v.files.length > 1 && <h2 style={{ margin: '0 0 8px', fontSize: '18px' }}>{name}</h2>}
            <video src={`/training/${file}.mp4`} poster={`/training/${file}.jpg`} controls playsInline preload="metadata" aria-label={name} style={{ display: 'block', width: '100%', aspectRatio: '16 / 9', borderRadius: '12px', background: 'black' }} />
          </div>
        ))}
        <a href={localStorage.getItem('token') ? '/dashboard' : '/'} style={{ display: 'block', textAlign: 'center', background: '#1A4D2E', color: 'white', textDecoration: 'none', borderRadius: '10px', padding: '16px', fontSize: '18px', fontWeight: 'bold' }}>{v.button}</a>
        <ol style={{ background: 'white', border: '1px solid #dfe6e9', borderRadius: '12px', padding: '14px 36px', lineHeight: 1.8, fontSize: '16px' }}>
          {v.todo.map((t) => <li key={t}>{t}</li>)}
        </ol>
      </div>
    </div>
  );
}
