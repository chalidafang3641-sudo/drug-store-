let loaderPromise = null;

export function loadHtml5Qrcode() {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('ต้องเปิดใช้งานบนเบราว์เซอร์'));
  }
  if (window.Html5Qrcode) {
    return Promise.resolve(window.Html5Qrcode);
  }
  if (!loaderPromise) {
    loaderPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector('script[data-html5-qrcode]');
      const script = existing || document.createElement('script');
      const onLoad = () => {
        if (window.Html5Qrcode) {
          resolve(window.Html5Qrcode);
        } else {
          script.remove();
          loaderPromise = null;
          reject(new Error('ไม่พบไลบรารีกล้อง'));
        }
      };
      const onError = () => {
        script.remove();
        loaderPromise = null;
        reject(new Error('โหลดตัวสแกนกล้องไม่สำเร็จ'));
      };
      script.addEventListener('load', onLoad, { once: true });
      script.addEventListener('error', onError, { once: true });
      if (!existing) {
        script.src = 'https://cdn.jsdelivr.net/npm/html5-qrcode@2.3.8/html5-qrcode.min.js';
        script.async = true;
        script.dataset.html5Qrcode = 'true';
        document.head.appendChild(script);
      }
    });
  }
  return loaderPromise;
}
