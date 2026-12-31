// Offscreen documents never paint, so requestAnimationFrame would never fire.
globalThis.requestAnimationFrame = cb => setTimeout(() => cb(performance.now()), 0);
// Chrome on Windows ignores powerPreference and logs a warning that looks like an error, so leave it out.
if (navigator.gpu && /Windows/.test(navigator.userAgent)) {
  const request = navigator.gpu.requestAdapter.bind(navigator.gpu);
  navigator.gpu.requestAdapter = ({ powerPreference, ...rest } = {}) => request(rest);
}
