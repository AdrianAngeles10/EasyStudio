/* loads one of the big files in vendor/ the first time it is needed */
export const loadScript = (url) =>
  new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = url;
    script.onload = resolve;
    script.onerror = () => {
      script.remove();
      reject(new Error('Could not load ' + url));
    };
    document.head.append(script);
  });
