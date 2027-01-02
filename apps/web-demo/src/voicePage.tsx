/**
 * /voice.html (R13 MS-12 d): every clip of the coach voice pack, to listen
 * to and check. Same-origin files only; nothing is sent anywhere.
 */
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { CUES, SESSION_CONTENT } from './lib/content';
// This tab may hold an unsaved workout: it hears here, too, that everything
// was deleted in another one (R23, ADR-0035).
import './lib/localData';
import { registerServiceWorker } from './lib/pwa';
import { applyTokens } from './lib/tokensCss';
import {
  flowToUtterance,
  numberClip,
  useVoice,
  voice,
  type Utterance,
} from './lib/voice';

applyTokens();
registerServiceWorker();
voice.setContent(SESSION_CONTENT, CUES);

const GROUPS: Array<[string, (id: string) => boolean]> = [
  ['Số đếm', (id) => id.startsWith('num.')],
  ['Câu nói kèm số', (id) => id.startsWith('sfx.')],
  ['Bài giữ', (id) => id.startsWith('line.')],
  ['Các bước của buổi tập', (id) => id.startsWith('flow.')],
  ['Lời an toàn', (id) => id.startsWith('safety.') || id.startsWith('cue.')],
];

const one = (clip: string, text: string): Utterance => ({
  key: `${clip}@${performance.now()}`,
  parts: [{ clip, text, role: 'number' }],
  priority: 'high',
  rep: null,
});

/** A set of four as the workout plays it. */
function sample(): void {
  const t = performance.now();
  for (const n of [3, 2, 1])
    voice.say(flowToUtterance({ kind: 'countdown', n }, t));
  voice.say(flowToUtterance({ kind: 'go' }, t));
  const sfx = [
    null,
    'sfx.session.count.plain.02',
    'sfx.session.count.half.01',
    'sfx.session.last.one.01',
  ];
  for (let n = 1; n <= 4; n++) {
    const parts: Utterance['parts'] = [
      { clip: numberClip(n), text: String(n), role: 'number' },
    ];
    const s = sfx[n - 1];
    if (s) parts.push({ clip: s, text: s, role: 'extra' });
    voice.say({ key: `s${n}@${t}`, parts, priority: 'normal', rep: n });
  }
  voice.say(one('sfx.session.done.01', 'Xong hiệp!'));
}

function VoicePage() {
  const v = useVoice();
  const [busy, setBusy] = useState(false);
  const m = voice.manifest;
  return (
    <main className="page voicePage" data-testid="voice-page">
      <h1>Giọng HLV ảo</h1>
      <p>
        Mọi câu HLV nói trong bản demo, sinh sẵn bằng VieNeu-TTS v3 Turbo
        (Apache-2.0), giọng có sẵn “Minh Quân” (nam, miền Bắc). File âm thanh
        nằm cùng trang này; trang không gửi gì đi đâu.
      </p>
      <p className="note">
        Clip mang watermark âm thanh mặc định của VieNeu (đánh dấu giọng do AI
        tạo). Số đọc theo cách miền Bắc: “mười lăm”, “hai mươi mốt”, “hai mươi
        tư”.
      </p>
      {v.engine !== 'pack' ? (
        <button
          type="button"
          className="primary big"
          disabled={busy}
          data-testid="voice-load"
          onClick={() => {
            setBusy(true);
            void voice.unlock().finally(() => setBusy(false));
          }}
        >
          {busy ? 'Đang tải…' : 'Tải giọng và nghe'}
        </button>
      ) : (
        <div className="row">
          <button
            type="button"
            className="primary"
            data-testid="voice-sample"
            onClick={sample}
          >
            Nghe một hiệp mẫu (4 rep)
          </button>
          <button type="button" onClick={() => voice.stopAll()}>
            Dừng
          </button>
        </div>
      )}
      <p data-testid="voice-engine" data-engine={v.engine}>
        {v.engine === 'pack'
          ? `Đã tải ${v.clips} câu, kiểm sha256 từng file. Phiên bản gói: ${m?.version ?? '?'}.`
          : v.engine === 'local'
            ? 'Không tải được gói VieNeu: dùng giọng tạm của máy.'
            : v.engine === 'text'
              ? 'Không tải được gói VieNeu và máy không có giọng tiếng Việt.'
              : ''}
      </p>
      {m &&
        GROUPS.map(([title, test]) => {
          const ids = Object.keys(m.clips)
            .filter(test)
            .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
          if (!ids.length) return null;
          return (
            <section key={title}>
              <h2>{title}</h2>
              <ul className="clipList">
                {ids.map((id) => (
                  <li key={id}>
                    <button
                      type="button"
                      aria-label={`Nghe: ${m.clips[id]!.text}`}
                      data-testid={`voice-clip-${id}`}
                      onClick={() => {
                        voice.stopAll();
                        voice.say(one(id, m.clips[id]!.text));
                      }}
                    >
                      ▶
                    </button>
                    <span className="clipText">{m.clips[id]!.text}</span>
                    <span className="muted small">
                      {id} · {(m.clips[id]!.ms / 1000).toFixed(1)} s
                    </span>
                    {m.clips[id]!.rev && (
                      <span className="badge" data-testid={`voice-new-${id}`}>
                        Mới ({m.clips[id]!.rev})
                      </span>
                    )}
                    {m.clips[id]!.asr && !m.clips[id]!.asr!.match && (
                      <span
                        className="badge attention"
                        data-testid={`voice-suspect-${id}`}
                        title={`Máy nghe: ${m.clips[id]!.asr!.heard || '(không ra chữ)'}`}
                      >
                        Còn nghi · máy nghe: {m.clips[id]!.asr!.heard || '—'}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      <p>
        <a href="./">← Về trang demo</a>
      </p>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <VoicePage />
  </StrictMode>
);
