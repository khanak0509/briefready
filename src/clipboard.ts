// Copy and download helpers for the brief and the client message. Nothing here sends anything anywhere: the user
// always pastes or opens the result themselves (README: "Nothing is ever sent for you"). Called by App.tsx.

/** Resolves false when the copy failed, so the caller can tell the user to copy by hand instead of toasting success. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // navigator.clipboard needs a secure page and a permission, and is missing or refused in some embedded browsers.
    // The old execCommand route still works in many of those. The textarea has to be on the page and selected for
    // it to copy; it is invisible and removed straight after. If this fails too, the caller shows "Copy failed".
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }
}
// A client-side file: an object URL on a throwaway link, so the brief never touches our server. The URL is released
// after a second; revoking it at once can cancel the download in some browsers.
export function download(name: string, text: string, type = 'text/markdown') {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
