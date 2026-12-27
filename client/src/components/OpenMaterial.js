import React, { useState } from 'react';

// 📎 ITEM 47 step 7 (27 Dec 2026): the button that opens a material: a photo or PDF in a new tab (a short link from the
// server), a website in a new tab (its name is on the button), a YouTube video inside the LMS page.
const API_URL = process.env.REACT_APP_API_URL || 'https://lms-backend-02zs.onrender.com';
const btn = (bg, color = 'white') => ({ display: 'inline-block', backgroundColor: bg, color, border: 'none', borderRadius: '6px', padding: '7px 12px', fontSize: '13px', fontWeight: 'bold', cursor: 'pointer', textDecoration: 'none' });

export const kindText = (m) => (m.youtube ? '🎬 Video' : m.type === 'link' ? `🔗 ${m.site}` : m.type === 'application/pdf' ? '📄 PDF' : m.type === 'missing' ? '⚠️ The file is gone' : '🖼️ Picture');

export default function OpenMaterial({ m, label }) {
  const [playing, setPlaying] = useState(false);
  if (m.type === 'missing') return null;
  if (!m.youtube) {
    return <a href={m.type === 'link' ? m.url : `${API_URL}${m.open}`} target="_blank" rel="noopener noreferrer" style={btn('#0984e3')}>{label || (m.type === 'link' ? `Open ${m.site}` : 'Open')}</a>;
  }
  return (
    <>
      <button type="button" onClick={() => setPlaying(true)} style={btn('#0984e3')}>{label || '▶ Play'}</button>
      {playing && (
        <div onClick={() => setPlaying(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.75)', zIndex: 3500, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '12px' }}>
          <div role="dialog" aria-label={m.title} onClick={(e) => e.stopPropagation()} style={{ background: '#fff', borderRadius: '12px', width: '100%', maxWidth: '900px', padding: '12px', boxSizing: 'border-box', color: '#2d3436' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
              <b dir="auto">{m.title}</b>
              <button type="button" onClick={() => setPlaying(false)} style={btn('#dfe6e9', '#2d3436')}>Close</button>
            </div>
            {/* sandbox without popups: the child stays in the LMS and cannot walk on to YouTube */}
            <iframe title={m.title} src={`https://www.youtube-nocookie.com/embed/${m.youtube}?rel=0&playsinline=1`} sandbox="allow-scripts allow-same-origin allow-presentation" allow="autoplay; encrypted-media; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" style={{ width: '100%', aspectRatio: '16 / 9', border: 0, borderRadius: '8px', background: '#000', display: 'block' }} />
          </div>
        </div>
      )}
    </>
  );
}
