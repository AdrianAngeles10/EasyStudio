/* Gives the person a file to keep. */
import { zipFile } from '../audio/zip.js';

/* on claude.ai files are saved through the page's host, which doesn't take WAV; anywhere else it is a normal download */
const savesDirectly = !window.claude?.use;
const HOST_REFUSES = ['wav'];
let downloads = null;

export function initSaving() {
  if (!savesDirectly)
    window.claude.use('downloads').then((d) => {
      downloads = d;
    });
}

/* a name without characters Windows refuses, and without an ending, which is added later */
export const cleanName = (name) =>
  name
    .replace(/[\\/:*?"<>|]+/g, '-')
    .trim()
    .replace(/(\.(wav|zip|png|txt))+$/i, '') || 'song';

/* returns what to tell the person */
export async function saveFile(data, name, ending) {
  const full = `${name}.${ending}`;
  if (downloads) {
    const zipped = HOST_REFUSES.includes(ending);
    await downloads.save({ filename: zipped ? name + '.zip' : full, data: zipped ? await zipFile(full, data) : data });
    return zipped ? `Saved ${name}.zip. Open it to get ${full}.` : `Saved ${full}.`;
  }
  if (!savesDirectly)
    return "This view can't save files. Open the page in a normal browser tab while signed in and try again.";
  const link = document.createElement('a');
  link.href = URL.createObjectURL(data);
  link.download = full;
  link.click();
  return `Saved ${full}.`;
}

/* what to say when saving went wrong. otherwise is for problems that have nothing to do with the host */
export function savingProblem(error, otherwise) {
  if (error?.code === 'declined') return 'Not saved.';
  if (error?.code === 'rate_limited') return 'A save is already waiting. Answer that one, then try again.';
  return error?.code ? `The file couldn't be saved here (${error.code}).` : otherwise;
}
