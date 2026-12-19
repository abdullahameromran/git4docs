import { useRef, useState, useEffect } from 'react';
import { SuperDocEditor, type SuperDocRef } from '@superdoc-dev/react';
import 'superdoc/style.css';
import { Save, X } from 'lucide-react';
import { encode, type User, type Run } from './common';
export default function Editor({
  url,
  user,
  save,
  close,
  run,
}: {
  url: string;
  user: User;
  save: (file: string, reason: string) => Promise<void>;
  close: () => void;
  run: Run;
}) {
  const ref = useRef<SuperDocRef>(null);
  const [ready, setReady] = useState(false),
    [file, setFile] = useState<File>(),
    [msg, message] = useState('Loading Word document…'),
    [reason, why] = useState('');
  useEffect(() => {
    fetch(url)
      .then(async (r) => {
        if (!r.ok) throw Error();
        setFile(
          new File([await r.blob()], 'Document.docx', {
            type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          }),
        );
      })
      .catch(() => message('Unable to load this revision.'));
  }, [url]);
  return (
    <section className="edit">
      <div className="flex">
        <button
          className="btn"
          onClick={() => {
            if (confirm('Close the editor and discard unsaved changes?'))
              close();
          }}
        >
          <X />
          Close
        </button>
        <input
          placeholder="Reason for this revision"
          value={reason}
          onChange={(e) => why(e.target.value)}
        />
        <button
          disabled={!ready || reason.trim().length < 3}
          className="btn primary"
          onClick={() =>
            run(async () => {
              const blob = await ref.current
                ?.getInstance()
                ?.export({ triggerDownload: false });
              if (!(blob instanceof Blob))
                throw Error('Unable to export Word document.');
              await save(await encode(blob), reason);
            })
          }
        >
          <Save />
          Save version
        </button>
      </div>
      {!ready && <p>{msg}</p>}
      {file && (
        <SuperDocEditor
          ref={ref}
          document={file}
          user={user}
          telemetry={{ enabled: false }}
          contained
          onReady={() => setReady(true)}
          onContentError={() => message('Word content could not be loaded.')}
          style={{ height: 'calc(100dvh - 88px)' }}
        />
      )}
    </section>
  );
}
