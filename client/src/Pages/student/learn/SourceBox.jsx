import React, { useState } from 'react';
import { useLearnEndpoints } from '../../../lib/learnPreview';
import { downloadFile } from '../../../lib/api';
import { usePortalUI } from '../../../components/portal/PortalUI';
import { directDownload, startDownload, openInNewTab, isDriveFolder } from '../../../lib/directDownload';
import logoCircle from '../../../assets/brand/logo-circle.png';

/** Downloads a source-file material: uploaded file, direct-download link, or a link opened in a new tab. */
export function useSourceDownload(m) {
  const { toast } = usePortalUI();
  const materialsUrl = useLearnEndpoints().materials;
  const [busy, setBusy] = useState(false);

  const go = async () => {
    if (m.fileName) {
      setBusy(true);
      try {
        await downloadFile(`${materialsUrl}/${m._id}/download`, m.fileName);
      } catch {
        toast("Couldn't download these files. Please try again.");
      } finally {
        setBusy(false);
      }
    } else if (m.externalUrl) {
      const { url, isDirect } = directDownload(m.externalUrl);
      if (isDirect) {
        startDownload(url);
        toast('Your download is starting…');
      } else {
        openInNewTab(url);
        toast(isDriveFolder(url) ? 'Opening the source files folder. Download the files you need from there.' : 'Opening the files in a new tab…');
      }
    } else {
      toast('The download link for these files is coming soon.');
    }
  };
  return { go, busy };
}

/**
 * A cardboard box of practical source files. Hover or focus lifts the lid and files pop up;
 * clicking downloads the files straight away (Drive / Docs / Dropbox links are converted to direct downloads,
 * other links open in a new tab). `compact` is the small box used on the past-paper shelves.
 */
export default function SourceBox({ m, compact = false }) {
  const { go, busy } = useSourceDownload(m);

  return (
    <div className={`sbox-wrap${compact ? ' compact' : ''}`}>
      <button type="button" className="sbox" onClick={go} disabled={busy} aria-label={`${m.title}, practical source files, download`}>
        <span className="sb-shadow" aria-hidden="true" />
        <span className="sb-in" aria-hidden="true" />
        <span className="sb-files" aria-hidden="true">
          <i className="sb-f f-xl" style={{ '--i': 0, '--r': '-7deg', '--x': '58px' }}><u /></i>
          <i className="sb-f f-wd" style={{ '--i': 1, '--r': '2deg', '--x': '96px' }}><u /></i>
          <i className="sb-f f-pp" style={{ '--i': 2, '--r': '9deg', '--x': '134px' }}><u /></i>
        </span>
        <span className="sb-front">
          <img className="sb-logo" src={logoCircle} alt="" />
          <span className="sb-handle" />
          <span className="sb-label"><em>AT-ICT</em><b>{m.title}</b></span>
          <s className="rv r1" /><s className="rv r2" /><s className="rv r3" /><s className="rv r4" />
        </span>
        <span className="sb-side" aria-hidden="true" />
        <span className="sb-lid" aria-hidden="true">
          <span className="sb-top" />
          <span className="sb-lip" />
          <span className="sb-lipside" />
        </span>
      </button>
    </div>
  );
}
