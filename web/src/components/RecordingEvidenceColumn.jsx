import { useState } from "react";
import EvidenceColumn from "../agent-run/EvidenceColumn.jsx";
import RecordingBadge, { isRecorded } from "../recordings/RecordingBadge.jsx";
import { useEffect, useRef } from "react";

// A lab-owned adapter, not an edit to the pinned evidence kit. Only the existing slots are used.
function SaveRecording({ complete }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const save = async () => {
    if (!complete || saving) return;
    setSaving(true); setError("");
    try {
      const response = await fetch('/api/recordings/capture', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ useCase: 'standing-mint' }) });
      if (!response.ok) setError((await response.json().catch(() => ({}))).message || `The recording could not be saved (HTTP ${response.status}).`);
      else {
        const url = URL.createObjectURL(await response.blob());
        const link = document.createElement('a'); link.href = url; link.download = 'standing-mint.json';
        document.body.appendChild(link); link.click(); link.remove(); timer.current = setTimeout(() => URL.revokeObjectURL(url), 10000);
      }
    } catch { setError('The lab server did not answer; the recording was not saved.'); }
    finally { setSaving(false); }
  };
  return <><button type="button" className="evcol__act" data-testid="save-recording" aria-disabled={complete && !saving ? undefined : 'true'} onClick={save}>{saving ? 'Saving…' : 'Save as recording'}</button><span className="evcol__save-error" role="status" data-testid="recording-error">{error}</span></>;
}

export default function RecordingEvidenceColumn({ real = false, recordingEnabled = false, headerExtra, lead, children, ...props }) {
  const { hops = [], shown = [], started, working, selected } = props;
  const complete = Boolean(started) && !working && hops.length > 0 && shown.length >= hops.length;
  const recorded = isRecorded(hops[0]);
  const selectedHop = hops.find((hop) => hop.n === selected);
  const extras = <>{headerExtra}{recorded && <RecordingBadge recordedAt={hops[0].recordedAt} />}{real && recordingEnabled && started && <SaveRecording complete={complete} />}</>;
  const proof = <>{lead}{isRecorded(selectedHop) && <div className="recorded-step-proof" data-testid="step-recording-proof"><RecordingBadge recordedAt={selectedHop.recordedAt} /></div>}</>;
  return <EvidenceColumn {...props} headerExtra={extras} lead={proof}>{children}</EvidenceColumn>;
}
