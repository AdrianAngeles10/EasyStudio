const loading = new Map();

/* loads one of the big files in vendor/ the first time it is needed */
export function loadScript(url) {
  if (!loading.has(url)) loading.set(url, load(url));
  return loading.get(url);
}

/* a worker has no page to put a script in, so it brings its own way of loading them */
export const useScriptLoader = (loader) => (load = loader);

let load = (url) =>
  new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = url;
    script.onload = resolve;
    script.onerror = () => {
      script.remove();
      loading.delete(url);
      reject(new Error('Could not load ' + url));
    };
    document.head.append(script);
  });
