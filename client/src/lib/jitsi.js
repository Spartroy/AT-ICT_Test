// Loads Jitsi's embed script once per address and hands back its JitsiMeetExternalAPI class.
const loaded = {};

export function loadJitsi(src) {
  if (!loaded[src]) {
    loaded[src] = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = () => (window.JitsiMeetExternalAPI ? resolve(window.JitsiMeetExternalAPI) : reject(new Error('The meeting tool did not start')));
      s.onerror = () => { delete loaded[src]; reject(new Error('Could not reach the meeting server. Check your connection and try again.')); };
      document.head.appendChild(s);
    });
  }
  return loaded[src];
}
